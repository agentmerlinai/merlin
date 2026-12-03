/* Page contracts for both routes. Drives Chrome over CDP and reads public DOM
   state only. The hero scroll contract lives in hero-snap.test.mjs. */
import test, { before, after } from 'node:test';
import { TYPE_PRESETS } from '../../packages/theme/fonts.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { chromium } from 'playwright';
import { ICON_KITS, RADIUS_STYLES } from '../../packages/theme/kits.js';
import { BRAND_VERSION, DEFAULT_BRAND, writeBrand, toThemeConfig } from '../../packages/theme/brand.js';
import { computeTheme, generateCSS, DEFAULT_THEME } from '../../packages/theme/tokens.js';
import { PACK_KEYS } from '../../packages/theme/packs/index.js';
import { DESIGN_RULES } from '../../packages/theme/rules.js';
import { architectureData } from '../support/architecture.mjs';
import { DETAILS } from '../../apps/web/src/pages/design-system/catalog-data.mjs';
import { TIERS } from '../../apps/web/src/docs/tiers.mjs';
import { startServer, DIST } from '../../scripts/serve-dist.mjs';
import { routes } from '../../apps/web/routes.mjs';

/* The spec text is the single source of the evidence. The page test compares
   what a reader sees with what the spec states. */
const SPEC_BY_ID = new Map(
  architectureData().milestones.flatMap((milestone) => milestone.specs).map((spec) => [spec.id, spec])
);

/* The catalog registry is the one source for counts, tier ids, and labels. */
const TIER_COUNT = (id) => Object.values(DETAILS).filter((entry) => entry.tier === id).length;
const CATALOG_COUNT = Object.keys(DETAILS).length;

const ROOT = path.resolve(import.meta.dirname, '../..');
/* The audit engine ships as one browser bundle. Read once, inject on demand:
   the static suites never pay its parse cost. */
const AXE_SOURCE = fs.readFileSync(path.join(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');
/* One engine value drives the page contract. The test never restates the
   floor that the design rules publish. */
const PROXIMITY_FLOOR = DESIGN_RULES['spacing.proximity'].floor;
/* Same contracts, two targets: the CI artifact (default) and the dev server.
   Running both is what keeps `npm run dev` honest. */
const TARGET = process.env.MERLIN_PAGES_TARGET === 'dev' ? 'dev' : 'dist';
const DIST_ONLY = TARGET === 'dev' ? 'artifact-only assertion' : false;

let vite;
/* Playwright owns the cache path. A missing browser must not crash the module
   before the skip check can report it. */
const playwrightChrome = (() => {
  try {
    return chromium.executablePath();
  } catch {
    return undefined;
  }
})();
const CHROME_BIN = [
  process.env.CHROME_BIN,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  playwrightChrome,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && fs.existsSync(p));

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(fn, ms, label) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await delay(25);
  }
  throw new Error(`timeout waiting for ${label}; last=${JSON.stringify(last)}`);
}

/* Dev serves SSR-only components on demand; their CSS Modules arrive after the
   document. A measured box must never read an unstyled frame. */
async function waitForStyles() {
  if (TARGET !== 'dev') return;
  await waitFor(
    /* A reload can evaluate against the outgoing document before its root
       exists; a missing root is simply "not ready yet". Faces move line boxes,
       so a measured box also waits for the face set to settle. */
    () => evaluate(
      'document.documentElement?.dataset.devStyles === "ready" && document.fonts?.status === "loaded"'
    ),
    10000,
    'dev styles'
  );
}

const luminance = (value) => {
  const channels = value.match(/\d+/g).slice(0, 3).map(Number)
    .map((channel) => channel / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(message.error.message));
        else pending.resolve(message.result);
      } else {
        (this.handlers.get(message.method) || []).forEach((fn) => fn(message.params));
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
}

let server;
let baseUrl;
let chrome;
let profileDir;
let cdp;
let errors = [];

async function evaluate(expression) {
  const out = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (out.exceptionDetails) {
    throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
  }
  return out.result.value;
}

/* The spine states two things: the panel order (one slot per panel) and the step
   the deck rests on (one painted mark). Read the mark as a step index and as a
   share of the rail, so the assertions survive any rewrite of the shape. */
const readSpine = () => evaluate(`(() => {
  const s = document.querySelector('.pager-spine');
  const f = s?.querySelector('.pager-spine-fill');
  if (!s || !f) return null;
  const rule = s.getBoundingClientRect(), mark = f.getBoundingClientRect();
  const slot = s.querySelector('.pager-spine-slot');
  const gap = parseFloat(getComputedStyle(s).columnGap) || 0;
  return {
    marks: s.querySelectorAll('.pager-spine-fill').length,
    slots: s.querySelectorAll('.pager-spine-slot').length,
    width: mark.width,
    slotWidth: slot?.getBoundingClientRect().width ?? 0,
    track: rule.width,
    left: mark.left - rule.left,
    step: (mark.left - rule.left) / (mark.width + gap),
    markColour: getComputedStyle(f).backgroundColor,
    trackColour: slot ? getComputedStyle(slot).backgroundColor : ''
  };
})()`);

async function navigate(pathName, { storedTheme, scripts = true } = {}) {
  errors = [];
  await cdp.send('Storage.clearDataForOrigin', {
    origin: baseUrl,
    storageTypes: 'local_storage',
  });
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: !scripts });
  let scriptId;
  if (storedTheme) {
    scriptId = (await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `try { localStorage.setItem('merlin-theme', ${JSON.stringify(storedTheme)}); } catch (e) {}`,
    })).identifier;
  }
  const loaded = new Promise((resolve) => cdp.on('Page.loadEventFired', resolve));
  await cdp.send('Page.navigate', { url: baseUrl + pathName });
  await loaded;
  await waitFor(() => evaluate('document.readyState === "complete"'), 10000, 'document ready');
  if (scripts) await waitForStyles();
  if (scriptId) await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId });
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: false });
}

/* Pin the viewport and stop motion, so the measured boxes are the worked
   frame at every size. The scheme is pinned too: the OS choice must not
   repaint the tokens these assertions read. `theme` is the system choice a
   route sees when its stored preference is `auto`. */
async function setViewport(width, height, theme = 'light') {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false,
  });
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-reduced-motion', value: 'reduce' },
      { name: 'prefers-color-scheme', value: theme },
    ],
  });
}

async function launch() {
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'merlin-pages-'));
  chrome = spawn(
    CHROME_BIN,
    [
      '--headless',
      '--no-sandbox',
      '--hide-scrollbars',
      '--window-size=1280,900',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      '--remote-allow-origins=*',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  chrome.stderr.on('data', () => {});
  let port;
  await waitFor(() => {
    try {
      port = Number(fs.readFileSync(path.join(profileDir, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
      return Number.isInteger(port) && port > 0;
    } catch {
      return false;
    }
  }, 15000, 'DevToolsActivePort');
  let target;
  await waitFor(async () => {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((item) => item.type === 'page');
      return Boolean(target?.webSocketDebuggerUrl);
    } catch {
      return false;
    }
  }, 15000, 'page target');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  cdp = new CDP(ws);
  cdp.on('Runtime.exceptionThrown', (params) => errors.push(params.exceptionDetails.text));
  cdp.on('Runtime.consoleAPICalled', (params) => {
    if (params.type === 'error') {
      errors.push(params.args.map((arg) => arg.value ?? arg.description).join(' '));
    }
  });
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  /* Pin the motion and colour preferences: headless Chrome follows the host,
     and a dark host would silence transitions and repaint the light tokens. */
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-reduced-motion', value: 'no-preference' },
      { name: 'prefers-color-scheme', value: 'light' },
    ],
  });
}

before(async () => {
  if (!CHROME_BIN) return;
  if (TARGET === 'dev') {
    vite = await createViteServer({
      configFile: path.join(ROOT, 'apps/web/vite.config.ts'),
      server: { port: 5199, strictPort: true },
      logLevel: 'warn',
    });
    await vite.listen();
    baseUrl = vite.resolvedUrls.local[0].replace(/\/$/, '');
  } else {
    server = await startServer(DIST);
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  }
  await launch();
});

after(async () => {
  cdp?.ws.close();
  if (chrome) {
    chrome.kill('SIGKILL');
    await new Promise((resolve) => chrome.once('exit', resolve));
  }
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  await vite?.close();
  if (profileDir) {
    try {
      fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      /* Chrome helpers can hold the profile briefly; the temp dir is disposable. */
    }
  }
});

test('page contracts: Chrome unavailable', { skip: CHROME_BIN ? 'Chrome available' : 'No Chrome binary' }, () => {});

/* First paint is a user-facing frame: the mark must already be its intended
   size. An unstyled paint draws the attribute-less SVG at 100% of its box,
   which is the full-screen splash logo this guards. */
test('routes: the brand mark is never painted oversized', async () => {
  for (const pathName of ['/', '/architecture/', '/design-system/', '/design-system/components/', '/design-system/reference/']) {
    const { identifier } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.__markWidths = [];
        (function sample() {
          const mark = document.querySelector('.brand .brand-mark');
          if (mark) window.__markWidths.push(Math.round(mark.getBoundingClientRect().width));
          if (window.__markWidths.length < 90) requestAnimationFrame(sample);
        })();`,
    });
    const loaded = new Promise((resolve) => cdp.on('Page.loadEventFired', resolve));
    await cdp.send('Page.navigate', { url: baseUrl + pathName });
    await loaded;
    await waitFor(() => evaluate('(window.__markWidths || []).length >= 60'), 5000, 'first-paint samples');
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    const widths = await evaluate('window.__markWidths');
    assert.ok(widths.length >= 60, `${pathName}: sampled ${widths.length} frames`);
    const widest = Math.max(...widths);
    assert.ok(widest <= 40, `${pathName}: brand mark painted ${widest}px wide; styles must precede first paint`);
  }
});

test('home: static sections render and hydrate without errors', async () => {
  await navigate('/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  /* The stateless story writes no phase attribute. The island only measures
     and listens, so there is no readiness flag to poll; give hydration a
     frame pair and keep the error capture as the contract. */
  await delay(400);
  assert.match(await evaluate('getComputedStyle(document.documentElement).scrollSnapType'), /^y mandatory$/,
    'the page keeps its snap after hydration');
  assert.equal(await evaluate('document.querySelectorAll(".story-scroll").length'), 0,
    'the story adds no scrollport of its own');
  const page = await evaluate(`({
    title: document.title,
    h1: document.querySelector('h1')?.textContent,
    sections: [...document.querySelectorAll('main > section')].map((s) => s.id || s.className),
    islands: [...document.querySelectorAll('[data-island]')].map((n) => n.dataset.island),
    nav: document.querySelectorAll('.nav-links a').length
  })`);
  assert.match(page.title, /Merlin/);
  assert.equal(page.h1, 'Build collaborative agent experiences.');
  assert.deepEqual(page.sections, ['top', 'kit', 'tailor']);
  assert.deepEqual(page.islands, ['theme', 'pager', 'hero', 'kit']);
  assert.equal(page.nav, 2, 'the header carries the Docs door and the repo');
  assert.equal(await evaluate('Boolean(document.querySelector(".story-bar .pager"))'), true,
    'the deck contents live in the story bar, not in the header row');
  assert.deepEqual(errors, []);
  await waitFor(() => evaluate('document.querySelectorAll(".pager-row").length === 9'), 5000, 'contents');
  const pager = await evaluate(`({
    now: document.querySelector('.pager-now')?.textContent,
    num: document.querySelector('.pager-trigger-num')?.textContent,
    numHidden: document.querySelector('.pager-trigger-num')?.hidden,
    open: document.querySelector('.pager-contents')?.matches(':popover-open'),
    firstRowNum: document.querySelector('.pager-row .pager-row-num')?.textContent,
    current: [...document.querySelectorAll('.pager-row')].findIndex((r) => r.getAttribute('aria-current') === 'true'),
    label: document.querySelector('.pager-row[aria-current="true"]')?.textContent
  })`);
  assert.equal(pager.now, 'Intro', 'the running head names the first panel');
  assert.equal(pager.num, '00', 'the intro is numbered 00');
  assert.equal(pager.numHidden, false, 'the numeral shows in the collapsed head');
  assert.equal(pager.open, false, 'the head is collapsed');
  assert.equal(pager.firstRowNum, '00', 'the intro row carries the same number');
  assert.equal(pager.current, 0, 'the contents marks the first panel');
  assert.match(pager.label, /Intro/, 'the panel names itself');
  const spine = await readSpine();
  assert.equal(spine.marks, 1, 'the spine paints one mark, not a stripe per step');
  assert.equal(spine.slots, 9, 'the rail shows one slot per panel');
  assert.ok(Math.abs(spine.width - spine.slotWidth) <= 0.5, `the mark covers one slot (${spine.width} of ${spine.slotWidth})`);
  assert.ok(Math.abs(spine.left) <= 1, 'the mark rests on the first slot');
  assert.notEqual(spine.markColour, spine.trackColour, 'the current step is the only painted part');
  assert.deepEqual(errors, []);
});

test('pager: the running head follows the panel the deck rests on', async () => {
  /* The scroll is discrete, so the page must say where the reader is. The
     spine, the head, and the contents read the same snap position the scroll
     engine uses. */
  await navigate('/');
  await waitFor(() => evaluate('document.querySelectorAll(".pager-row").length === 9'), 5000, 'contents');
  await evaluate(`document.querySelector('#tailor').scrollIntoView({ behavior: 'instant', block: 'start' })`);
  await waitFor(() => evaluate(`document.querySelector('.pager-now').textContent === 'Tailor'`), 4000, 'head follows the panel');
  const at = await evaluate(`({
    now: document.querySelector('.pager-now')?.textContent,
    num: document.querySelector('.pager-trigger-num')?.hidden === false ? document.querySelector('.pager-trigger-num').textContent : null,
    current: [...document.querySelectorAll('.pager-row')].findIndex((r) => r.getAttribute('aria-current') === 'true'),
    live: document.querySelector('.pager-live')?.textContent
  })`);
  assert.equal(at.now, 'Tailor', 'the last panel names the handover, not the argument');
  assert.equal(at.num, '08', 'the closing panel carries the last numeral');
  assert.doesNotMatch(at.now, /\d/, 'the head never carries a deck numeral');
  assert.equal(at.current, 8, 'the last panel is current');
  await waitFor(async () => Math.round((await readSpine()).step) === 8, 2000, 'the spine follows the same panel');
  assert.match(at.live, /panel 9 of 9/, 'the announcement names the position');

  /* The head's numeral is the row's numeral, not a deck ordinal: panel 6 is
     chapter 05, and both places must say 05. */
  await evaluate(`document.querySelector('#chapter-5').scrollIntoView({ behavior: 'instant', block: 'start' })`);
  await waitFor(() => evaluate(`document.querySelector('.pager-now').textContent === 'Schema'`), 4000, 'head follows the chapter');
  const chapter = await evaluate(`({
    num: document.querySelector('.pager-trigger-num')?.textContent,
    row: document.querySelector('.pager-row[aria-current="true"] .pager-row-num')?.textContent
  })`);
  assert.equal(chapter.num, '05', 'the head numbers the chapter');
  assert.equal(chapter.num, chapter.row, 'the head and the row share one number');
  assert.deepEqual(errors, []);
});

test('spine: the mark slides from step to step', async () => {
  /* One rule leaves the motion to carry the travel direction: the mark must be
     seen between two steps, never teleported. Sampling runs in the page, so
     every frame counts, and an integer jump cannot pass as travel. */
  await navigate('/');
  await waitFor(() => evaluate('Boolean(document.querySelector(".pager-spine-fill"))'), 5000, 'spine');
  const settle = (step, label) => waitFor(async () => Math.abs((await readSpine()).step - step) < 0.05, 2000, label);
  const walk = (selector) => evaluate(`(async () => {
    const rule = document.querySelector('.pager-spine');
    const mark = document.querySelector('.pager-spine-fill');
    const gap = parseFloat(getComputedStyle(rule).columnGap) || 0;
    const step = () => {
      const r = rule.getBoundingClientRect(), m = mark.getBoundingClientRect();
      return (m.left - r.left) / (m.width + gap);
    };
    document.querySelector('${selector}').scrollIntoView({ behavior: 'instant', block: 'start' });
    const seen = [];
    const end = performance.now() + 800;
    while (performance.now() < end) { seen.push(step()); await new Promise((done) => requestAnimationFrame(done)); }
    return seen;
  })()`);
  const between = (seen, from, to) => seen.some(
    (step) => step > from + 0.05 && step < to - 0.05 && Math.abs(step - Math.round(step)) > 0.05
  );

  const forward = await walk('#chapter-6');
  assert.ok(between(forward, 4, 7), `the mark travels forward instead of jumping (${forward.map((s) => s.toFixed(2))})`);
  await settle(6, 'forward rest');

  const backward = await walk('#chapter-5');
  assert.ok(between(backward, 5, 7), `the mark travels backward instead of jumping (${backward.map((s) => s.toFixed(2))})`);
  await settle(5, 'backward rest');
  assert.deepEqual(errors, []);
});

test('chrome: one edge and one gutter on every route', async () => {
  /* The chrome reads as one unit only while it keeps five contracts: one height
     on every route, a single hairline under the whole block, the step drawn on
     that line inside the text column, one left edge per column, and one head
     whose line is an inset from that edge and whose target never crosses it. */
  await setViewport(1440, 900);
  await navigate('/');
  await waitFor(() => evaluate('Boolean(document.querySelector(".pager-spine-fill"))'), 5000, 'spine');
  const home = await evaluate(`(() => {
    const nav = document.querySelector('.nav');
    const cs = getComputedStyle(nav);
    const box = (s) => document.querySelector(s).getBoundingClientRect();
    const rail = document.querySelector('.pager-spine');
    const rule = rail.getBoundingClientRect();
    const slots = [...rail.querySelectorAll('.pager-spine-slot')].map((el) => el.getBoundingClientRect());
    const bar = box('.story-bar-inner'), fill = box('.pager-spine-fill');
    const barEl = document.querySelector('.story-bar-inner');
    const navBottom = box('.nav').bottom;
    const head = box('.pager-trigger');
    /* The head's line is its first label span: one box per word, all top
       aligned, so its box is the line and its height is the type. */
    const line = box('.pager-zone');
    /* The head's surface is a pseudo-element, so its rect is computed: the chip
       is the bound that must stay in the air, not the ink alone. */
    const chip = getComputedStyle(document.querySelector('.pager-trigger'), '::before');
    const step = Number(getComputedStyle(rail).getPropertyValue('--pager-step')) || 0;
    const rest = slots[step] ?? slots[0];
    return {
      edge: { width: parseFloat(cs.borderBottomWidth), colour: cs.borderBottomColor },
      seam: parseFloat(getComputedStyle(document.querySelector('.story-bar')).borderTopWidth),
      navBottom,
      spine: { left: rule.left, right: rule.right, top: rule.top, bottom: rule.bottom, height: rule.height },
      column: { left: bar.left, right: bar.right },
      head: { top: head.top, bottom: head.bottom, height: head.height },
      line: { top: line.top, bottom: line.bottom },
      chip: { top: parseFloat(chip.top), height: parseFloat(chip.height) },
      frameTop: box('.story-frame').top,
      headInset: {
        declared: parseFloat(getComputedStyle(barEl).paddingBlockStart),
        actual: line.top - navBottom
      },
      fill: { left: fill.left, width: fill.width, bottom: fill.bottom },
      slots: { count: slots.length, first: slots[0].left, last: slots[slots.length - 1].right, rest: { left: rest.left, width: rest.width } },
      gap: parseFloat(getComputedStyle(rail).columnGap) || 0
    };
  })()`);
  assert.equal(home.edge.width, 1, 'the header owns the chrome edge');
  assert.equal(home.seam, 0, 'no rule splits the header from its zone row');
  assert.ok(Math.abs(home.spine.height - 2) <= 0.5, `the step keeps one weight (${home.spine.height})`);
  assert.ok(Math.abs(home.spine.bottom - home.navBottom) <= 0.5, `the step rides the edge (${home.spine.bottom} of ${home.navBottom})`);
  assert.ok(Math.abs(home.fill.bottom - home.navBottom) <= 0.5, 'the painted step shares that one edge');
  assert.ok(Math.abs(home.spine.left - home.column.left) <= 0.5 && Math.abs(home.spine.right - home.column.right) <= 0.5,
    `the rail spans the text column (${home.spine.left}..${home.spine.right} of ${home.column.left}..${home.column.right})`);
  /* The track states the total: one slot per panel, closed at both ends of the
     column, so the mark reads as a step and not as a stalled fill. */
  assert.equal(home.slots.count, 9, 'one slot per panel');
  assert.ok(Math.abs(home.slots.first - home.column.left) <= 0.5, `the rail opens on the gutter (${home.slots.first} of ${home.column.left})`);
  assert.ok(Math.abs(home.slots.last - home.column.right) <= 0.5, `the rail closes on the column edge (${home.slots.last} of ${home.column.right})`);
  assert.ok(home.gap > 0, 'the slots are separated, so the total reads as steps');
  /* The mark covers exactly the slot it rests on: a mark and its slot drifting
     apart is how the band stops naming one position. */
  assert.ok(Math.abs(home.fill.left - home.slots.rest.left) <= 0.5, `the mark sits on its own slot (${home.fill.left} of ${home.slots.rest.left})`);
  assert.ok(Math.abs(home.fill.width - home.slots.rest.width) <= 0.5, `the mark is one slot wide (${home.fill.width} of ${home.slots.rest.width})`);
  /* The head is the chrome's one label, but it hangs below the edge: a 9px
     caption that shares the brand row's baseline is impossible, and inside the
     block it read as a third tier. So it has two bounds and one owner — its
     line sits the declared inset below the one visible edge, and its target
     grows down into the page's reserved air, never back up across that edge
     (which is how a fourth of the old box became hit-testable over the hero). */
  assert.ok(home.head.top >= home.navBottom - 0.5,
    `the head's target stays below the edge (${home.head.top} of ${home.navBottom})`);
  assert.ok(home.head.height >= 23.5, `the head keeps a target floor (${home.head.height})`);
  assert.ok(home.line.top >= home.navBottom - 0.5,
    `the head's line starts below the edge (${home.line.top} of ${home.navBottom})`);
  assert.ok(home.line.bottom <= home.frameTop + 0.5,
    `the head's ink stays in the air above the story (${home.line.bottom} of ${home.frameTop})`);
  assert.ok(home.head.top + home.chip.top + home.chip.height <= home.frameTop + 0.5,
    `the head's surface stays in that air too (${home.head.top + home.chip.top + home.chip.height} of ${home.frameTop})`);
  assert.ok(Math.abs(home.headInset.declared - home.headInset.actual) <= 0.5,
    `the head's line is the declared inset below the edge (${home.headInset.actual} of ${home.headInset.declared})`);

  await navigate('/architecture/');
  const docs = await evaluate(`(() => {
    const cs = getComputedStyle(document.querySelector('.nav'));
    const text = (el) => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft);
    const box = (s) => document.querySelector(s).getBoundingClientRect();
    const root = document.querySelector('.docs-tree-root');
    return {
      edge: { width: parseFloat(cs.borderBottomWidth), colour: cs.borderBottomColor },
      brandLeft: text(document.querySelector('.brand')),
      treeLeft: text(root),
      rootRule: parseFloat(getComputedStyle(root).borderBottomWidth),
      trailLeft: box('.docs-trail').left,
      h1Left: box('.docs-main h1').left,
      tocLeft: box('.arch-toc').left,
      navBottom: box('.nav').bottom
    };
  })()`);
  assert.deepEqual(docs.edge, home.edge, 'every route ends the chrome on the same rule');
  assert.ok(Math.abs(docs.navBottom - home.navBottom) <= 0.5,
    `the header ends at one height on every route (${home.navBottom} vs ${docs.navBottom})`);
  assert.equal(docs.rootRule, 0, 'the sidebar caption paints no second rule');
  assert.ok(Math.abs(docs.treeLeft - docs.brandLeft) <= 0.5, `the tree sits on the page gutter (${docs.treeLeft} of ${docs.brandLeft})`);
  assert.ok(Math.abs(docs.trailLeft - docs.h1Left) <= 0.5, `the trail sits on the content edge (${docs.trailLeft} of ${docs.h1Left})`);
  assert.ok(Math.abs(docs.tocLeft - docs.h1Left) <= 0.5, `the page rail sits on the same edge (${docs.tocLeft} of ${docs.h1Left})`);

  /* The one-height rule holds at every fold. A short window thins the story
     band; it never gives home a row the docs do not have, which is what made
     the homepage read as a double-height bar. The head keeps its two bounds and
     its one inset when the slice thins, so a shorter window cannot push the
     label off the block or move it closer to the edge. */
  await setViewport(360, 640);
  const short = {};
  for (const route of ['/', '/architecture/']) {
    await navigate(route);
    short[route] = await evaluate(`(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const nav = box('.nav');
      if (!document.querySelector('.pager-trigger')) return { navBottom: nav.bottom };
      return {
        navBottom: nav.bottom,
        headTop: box('.pager-trigger').top,
        headHeight: box('.pager-trigger').height,
        lineTop: box('.pager-zone').top,
        lineBottom: box('.pager-zone').bottom,
        /* The surface, not the ink: a padded chip is what could cross the card. */
        chipBottom: (() => {
          const chip = getComputedStyle(document.querySelector('.pager-trigger'), '::before');
          return box('.pager-trigger').top + parseFloat(chip.top) + parseFloat(chip.height);
        })(),
        frameTop: box('.story-frame').top,
        inset: box('.pager-zone').top - nav.bottom,
        declared: parseFloat(getComputedStyle(document.querySelector('.story-bar-inner')).paddingBlockStart)
      };
    })()`);
  }
  assert.ok(Math.abs(short['/'].navBottom - short['/architecture/'].navBottom) <= 0.5,
    `the header keeps one height at a short fold (${short['/'].navBottom} vs ${short['/architecture/'].navBottom})`);
  /* A 44px block leaves 15px of page air: the inset thins to 4px so the 9px
     line and the story frame can both fit, and the head never climbs back into
     the block to find room. */
  assert.ok(short['/'].headTop >= short['/'].navBottom - 0.5,
    `the head's target stays below the edge at a short fold (${short['/'].headTop} of ${short['/'].navBottom})`);
  assert.ok(short['/'].headHeight >= 23.5, `the head keeps a target floor at a short fold (${short['/'].headHeight})`);
  assert.ok(short['/'].lineBottom <= short['/'].frameTop + 0.5,
    `the head's ink stays above the story at a short fold (${short['/'].lineBottom} of ${short['/'].frameTop})`);
  assert.ok(short['/'].chipBottom <= short['/'].frameTop + 0.5,
    `the head's surface stays above the story at a short fold (${short['/'].chipBottom} of ${short['/'].frameTop})`);
  assert.ok(Math.abs(short['/'].declared - short['/'].inset) <= 0.5,
    `the head holds its inset when the air thins (${short['/'].inset} of ${short['/'].declared})`);

  await setViewport(1280, 900);
  assert.deepEqual(errors, []);
});

test('pager: the running head opens the one contents list', async () => {
  await navigate('/');
  await waitFor(() => evaluate('document.querySelectorAll(".pager-row").length === 9'), 5000, 'contents');
  await evaluate('document.querySelector(".pager-trigger").click()');
  await waitFor(() => evaluate('document.querySelector(".pager-contents").matches(":popover-open") && document.querySelector(".pager-trigger").getAttribute("aria-expanded") === "true"'), 3000, 'contents open');
  const open = await evaluate(`({
    rows: document.querySelectorAll('.pager-row').length,
    chapters: [...document.querySelectorAll('.pager-row-num')].map((n) => n.textContent).filter(Boolean),
    captions: document.querySelectorAll('.pager-group').length,
    bench: (() => {
      const row = [...document.querySelectorAll('.pager-row')][7];
      return {
        num: row.querySelector('.pager-row-num').textContent,
        name: row.lastElementChild.textContent
      };
    })(),
    last: (() => {
      const row = [...document.querySelectorAll('.pager-row')].at(-1);
      return row.querySelector('.pager-row-num').textContent + ' ' + row.lastElementChild.textContent;
    })()
  })`);
  assert.equal(open.rows, 9, 'the list holds every panel');
  assert.deepEqual(open.chapters, ['00', '01', '02', '03', '04', '05', '06', '07', '08'], 'the intro is 00, the story runs 01 to 06, then the kit and the close');
  assert.equal(open.captions, 0, 'the list repeats the deck without headings');
  assert.deepEqual(open.bench, { num: '07', name: 'The kit' }, 'the kit follows the story with its own numeral');
  assert.equal(open.last, '08 Tailor', 'the closing panel ends the list as a numbered plain row');
  await evaluate('document.querySelector(".pager-row").click()');
  await waitFor(() => evaluate('!document.querySelector(".pager-contents").matches(":popover-open")'), 3000, 'contents closed');
  assert.deepEqual(errors, []);
});

test('design system: the story previews three tiers and hydrates the lab', async () => {
  await navigate('/design-system/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  await waitFor(() => evaluate('document.querySelectorAll(".ds-tier-card").length === 3'), 5000, 'tier previews');
  const page = await evaluate(`({
    title: document.title,
    h1: document.querySelector('h1')?.textContent,
    tiers: [...document.querySelectorAll('.ds-tier-card h3')].map((n) => n.textContent),
    badges: document.querySelectorAll('.ds-hero-meta > span').length,
    lab: Boolean(document.querySelector('[data-island="lab"]'))
  })`);
  assert.match(page.title, /design system/i);
  assert.equal(page.h1, 'A design system agents can change safely.');
  assert.deepEqual(page.tiers, TIERS.map((tier) => tier.label));
  assert.equal(page.badges, 3);
  assert.equal(page.lab, true);
  assert.deepEqual(errors, []);
});

test('design system components: the catalog groups every piece into three tiers', async () => {
  await navigate('/design-system/components/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  const catalog = await evaluate(`({
    h1: document.querySelector('h1')?.textContent,
    tiers: [...document.querySelectorAll('.ds-catalog-section h2')].map((n) => n.textContent),
    cards: [...document.querySelectorAll('.ds-catalog-card h3')].map((n) => n.textContent),
    hrefs: [...document.querySelectorAll('.ds-catalog-card')].map((a) => a.getAttribute('href')),
    subnav: [...document.querySelectorAll('.docs-tree a')].map((a) => a.getAttribute('aria-current'))
  })`);
  assert.equal(catalog.h1, 'Every piece, one level at a time.');
  assert.deepEqual(catalog.tiers, TIERS.map((tier) => tier.label));
  assert.equal(catalog.cards.length, CATALOG_COUNT);
  assert.ok(catalog.hrefs.every((href) => /^\/design-system\/components\/[a-z-]+\/$/.test(href)),
    'a catalog card opens the component page');
  assert.equal(catalog.subnav.filter(Boolean).length, 1, 'one tree leaf is current');

  for (const tier of TIERS) {
    const count = TIER_COUNT(tier.id);
    await navigate(`/design-system/components/${tier.id}/`);
    await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, `${tier.id} theme island`);
    const page = await evaluate(`({
      h1: document.querySelector('h1')?.textContent,
      cards: [...document.querySelectorAll('.ds-catalog-card')].map((a) => a.getAttribute('href')),
      specimens: document.querySelectorAll('.ds-demo').length
    })`);
    assert.equal(page.h1, tier.label);
    assert.equal(page.cards.length, count);
    assert.ok(page.cards.every((href) => /^\/design-system\/components\/[a-z-]+\/$/.test(href)));
    assert.equal(page.specimens, 0, 'the tier page is an index, not the catalog');
    assert.deepEqual(errors, []);
  }

  await navigate('/design-system/components/button/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'component theme island');
  const button = await evaluate(`({
    h1: document.querySelector('h1')?.textContent,
    specimen: document.querySelectorAll('.ds-demo').length,
    sections: [...document.querySelectorAll('.ds-component-block > h2')].map((n) => n.textContent),
    trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent)
  })`);
  assert.equal(button.h1, 'Button');
  assert.equal(button.specimen, 1, 'the component page renders its specimen');
  assert.deepEqual(button.sections, ['Specimen', 'Props', 'Parts', 'Seams', 'Accessibility', 'Related']);
  assert.deepEqual(button.trail, ['Docs', 'Design system', 'Components', 'Blocks', 'Button']);
  assert.deepEqual(errors, []);
});

/* The story is skimmed by its own headings. Pin the chain, so a later section
   cannot silently break the narrative order. */
test('design system: the story keeps its spine and points to the reference', async () => {
  await navigate('/design-system/');
  const story = await evaluate(`({
    spine: [...document.querySelectorAll('#main .ds-section > .wrap > h2')].map((n) => n.textContent),
    close: document.querySelector('.ds-close h2')?.textContent,
    tree: [...document.querySelectorAll('.docs-tree a')].map((a) => a.textContent),
    active: document.querySelector('.docs-tree a[aria-current="page"]')?.textContent,
    reference: document.querySelector('.ds-hero-actions a[href="/design-system/reference/"]')?.getAttribute('href'),
    nav: document.querySelector('.nav-links a[aria-current="page"]')?.textContent
  })`);
  assert.deepEqual(story.spine, ['Agent interfaces drift.', 'Six rules, three properties.',
    'Two hues in. One computed sheet out.', 'Blocks, structures, compositions.',
    'Change one owner, not the copy.']);
  assert.equal(story.close, 'Every claim here has a gate.');
  assert.deepEqual(story.tree, ['Docs', 'Model abstraction', 'Design system',
    'Components', 'Reference', 'Brands']);
  assert.equal(story.active, 'Design system');
  assert.equal(story.reference, '/design-system/reference/');
  assert.equal(story.nav, 'Docs');
  assert.deepEqual(errors, []);
});

test('design system reference: six domains and a sticky page rail', async () => {
  await navigate('/design-system/reference/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  const page = await evaluate(`({
    h1: document.querySelector('h1')?.textContent,
    domains: [...document.querySelectorAll('.ds-domain-card h2')].map((n) => n.textContent),
    links: [...document.querySelectorAll('.ds-domain-card a')].map((a) => a.getAttribute('href')),
    nav: document.querySelector('.nav-links a[aria-current="page"]')?.textContent
  })`);
  assert.equal(page.h1, 'The sheet, unfolded.');
  assert.deepEqual(page.domains, ['Values', 'Rules', 'Seams', 'Customize', 'Agent', 'Operating']);
  assert.ok(page.links.length >= 24, `expected the domain map, got ${page.links.length}`);
  assert.ok(page.links.includes('/design-system/reference/rules/#design-rules'), 'the map reaches a leaf');
  assert.equal(page.nav, 'Docs');

  await navigate('/design-system/reference/values/');
  const values = await evaluate(`({
    h1: document.querySelector('h1')?.textContent,
    sticky: getComputedStyle(document.querySelector('.docs-toc')).position,
    links: [...document.querySelectorAll('.docs-toc a')].map((a) => a.getAttribute('href')),
    tables: document.querySelectorAll('main table').length
  })`);
  assert.equal(values.h1, 'Values');
  assert.equal(values.sticky, 'sticky', 'the page rail stays while the sheet scrolls');
  assert.ok(values.links.includes('#type'), 'the rail names the type block');
  assert.ok(values.tables >= 4, `expected value tables, got ${values.tables}`);
  const landed = await evaluate(`(async () => {
    const link = [...document.querySelectorAll('.docs-toc a')].at(-1);
    link.click();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const target = document.querySelector(location.hash);
    return {
      hash: location.hash,
      top: Math.round(target.getBoundingClientRect().top),
      navBottom: Math.round(document.querySelector('.nav').getBoundingClientRect().bottom)
    };
  })()`);
  assert.equal(landed.hash, '#surfaces');
  assert.ok(landed.top >= landed.navBottom,
    `the anchor lands below the nav (${landed.top} < ${landed.navBottom})`);
  assert.deepEqual(errors, []);
});

test('docs: the hub names both documents and the header marks Docs', async () => {
  await navigate('/docs/');
  const hub = await evaluate(`({
    h1: document.querySelector('h1')?.textContent,
    cards: [...document.querySelectorAll('.docs-card h3 a')].map((a) => [a.getAttribute('href'), a.textContent]),
    journeys: [...document.querySelectorAll('.docs-journey h3')].map((n) => n.textContent),
    trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent),
    nav: document.querySelector('.nav-links a[aria-current="page"]')?.textContent,
    current: [...document.querySelectorAll('.docs-tree a[aria-current="page"]')].map((a) => a.textContent)
  })`);
  assert.equal(hub.h1, 'Two documents, one discipline.');
  assert.deepEqual(hub.cards, [['/architecture/', 'Model abstraction'], ['/design-system/', 'Design system']]);
  assert.deepEqual(hub.journeys, ['Evaluate the model', 'Build a surface', 'Run an agent']);
  assert.deepEqual(hub.trail, ['Docs'], 'the hub is the trail root, not a child of itself');
  assert.equal(hub.nav, 'Docs');
  assert.deepEqual(hub.current, ['Docs'], 'the tree marks the hub once');
  assert.deepEqual(errors, []);
});

test('docs: search opens by keyboard, finds results, and closes on a same-page result', async () => {
  await navigate('/design-system/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  assert.notEqual(await evaluate('getComputedStyle(document.querySelector(".docs-search")).display'), 'none',
    'the trigger appears once the island is live');
  /* Keyboard open: meta/ctrl+K must open the dialog and land focus in the input. */
  await evaluate("(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true })); })()");
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog").open'), 3000, 'dialog opened by keyboard');
  assert.equal(
    await evaluate('document.activeElement === document.querySelector(".docs-search-input")'),
    true,
    'focus lands in the search input',
  );
  const type = (value) => evaluate(`(() => {
    const input = document.querySelector('.docs-search-input');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

  await type('Button');
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-results a").length > 0'), 3000, 'page results');
  const pages = await evaluate('[...document.querySelectorAll(".docs-search-results a")].map((a) => a.getAttribute("href"))');
  assert.ok(pages.includes('/design-system/components/button/'), 'the component page is a result');

  await type('Design system');
  await waitFor(() => evaluate('[...document.querySelectorAll(".docs-search-results a")].some((a) => a.getAttribute("href") === "/design-system/")'), 3000, 'matching page');
  const ranked = await evaluate('[...document.querySelectorAll(".docs-search-results a")].map((a) => a.getAttribute("href"))');
  assert.ok(ranked.includes('/design-system/'), 'sections do not crowd out the matching page');
  assert.ok(ranked.every((href, i) => !href.includes('#') || ranked.slice(i).every((next) => next.includes('#'))),
    'matching pages precede sections');

  await type('Override ladder');
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-results a").length > 0'), 3000, 'section results');
  const sections = await evaluate('[...document.querySelectorAll(".docs-search-results a")].map((a) => a.getAttribute("href"))');
  assert.ok(sections.includes('/design-system/reference/customize/#overrides'), 'a section anchor is a result');

  /* A section result on the page the reader is already on must close the modal
     and land on the anchor; otherwise the scroll hides behind the dialog. */
  await type('Principles');
  await waitFor(
    () => evaluate('[...document.querySelectorAll(".docs-search-results a")].some((a) => a.getAttribute("href").endsWith("#principles"))'),
    3000,
    'same-page section result',
  );
  for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
    const prevented = await evaluate(`(() => {
      const link = [...document.querySelectorAll('.docs-search-results a')]
        .find((a) => a.getAttribute('href').endsWith('#principles'));
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, [${JSON.stringify(modifier)}]: true });
      let prevented = false;
      document.addEventListener('click', (e) => { prevented = e.defaultPrevented; e.preventDefault(); }, { once: true });
      link.dispatchEvent(event);
      return prevented;
    })()`);
    assert.equal(prevented, false, `${modifier} click keeps native navigation`);
  }
  await evaluate(`(() => {
    const link = [...document.querySelectorAll('.docs-search-results a')]
      .find((a) => a.getAttribute('href').endsWith('#principles'));
    link.click();
  })()`);
  await waitFor(() => evaluate('!document.querySelector(".docs-search-dialog").open'), 3000, 'same-page dialog closed');
  const samePage = await evaluate(`({ hash: location.hash, inDialog: Boolean(document.activeElement?.closest('dialog')) })`);
  assert.equal(samePage.hash, '#principles', 'the page lands on the section anchor');
  assert.equal(samePage.inDialog, false, 'focus leaves the dialog');

  await evaluate('document.querySelector(".docs-search").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog").open'), 5000, 'dialog reopened');
  /* A visible close control dismisses for pointer, touch, and AT readers;
     focus returns to the trigger without scrolling off the anchor. */
  assert.equal(
    await evaluate('document.querySelector(".docs-search-close")?.textContent'),
    'Close',
    'a visible close control names its job',
  );
  await evaluate('document.querySelector(".docs-search-close").click()');
  await waitFor(() => evaluate('!document.querySelector(".docs-search-dialog").open'), 3000, 'dialog closed');
  assert.equal(
    await evaluate('document.activeElement === document.querySelector(".docs-search")'),
    true,
    'focus returns to the trigger on close',
  );
  assert.deepEqual(errors, []);
});

test('docs: one trail, one current leaf, and Docs current on every document route', async () => {
  const pages = ['/architecture/', '/architecture/roadmap/', '/design-system/',
    '/design-system/components/', '/design-system/components/blocks/',
    '/design-system/components/button/',
    '/design-system/components/structures/', '/design-system/components/compositions/',
    '/design-system/reference/', '/design-system/reference/values/',
    '/design-system/reference/operating/', '/design-system/brands/'];
  for (const pathName of pages) {
    await navigate(pathName);
    const doc = await evaluate(`({
      nav: [...document.querySelectorAll('.nav-links a')].filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent),
      trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent),
      current: [...document.querySelectorAll('.docs-tree a[aria-current="page"]')].map((a) => a.textContent),
      inPath: [...document.querySelectorAll('.docs-tree a[data-in-path]')].map((a) => a.textContent),
      treeVisible: [...document.querySelectorAll('.docs-tree > ul > li > a')].length,
      sticky: getComputedStyle(document.querySelector('.docs-aside')).position
    })`);
    assert.deepEqual(doc.nav, ['Docs'], `${pathName}: the header marks one door`);
    assert.equal(doc.current.length, 1, `${pathName}: one tree leaf is current`);
    assert.equal(doc.current[0], doc.trail.at(-1), `${pathName}: the tree and the trail agree`);
    assert.equal(doc.trail[0], 'Docs', `${pathName}: the trail starts at the docs root`);
    assert.ok(doc.trail.length >= 2, `${pathName}: the trail names the page`);
    assert.ok(doc.treeVisible >= 2, `${pathName}: the tree is rendered on a desktop`);
    assert.equal(doc.sticky, 'sticky', `${pathName}: the tree stays while the document scrolls`);
    assert.deepEqual(errors, []);
  }
  await navigate('/design-system/components/blocks/');
  const blocks = await evaluate(`({
    trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent),
    current: document.querySelector('.docs-trail [aria-current="page"]')?.textContent,
    inPath: [...document.querySelectorAll('.docs-tree a[data-in-path]')].map((a) => a.textContent)
  })`);
  assert.deepEqual(blocks.trail, ['Docs', 'Design system', 'Components', 'Blocks']);
  assert.equal(blocks.current, 'Blocks', 'the last crumb is the location');
  assert.deepEqual(blocks.inPath, ['Design system', 'Components'], 'the ancestors are on the path');
});

test('docs: the tree is a phone disclosure that names the page', async () => {
  await setViewport(375, 812);
  await navigate('/design-system/components/blocks/');
  const closed = await evaluate(`({
    open: document.querySelector('.docs-menu').open,
    summary: document.querySelector('.docs-menu-summary')?.getBoundingClientRect().height,
    label: document.querySelector('.docs-menu-current')?.textContent,
    visible: document.querySelector('.docs-tree').getClientRects().length > 0
  })`);
  assert.equal(closed.open, false, 'the menu starts closed');
  assert.equal(closed.label, 'Blocks', 'the summary names the page');
  assert.ok(closed.summary >= 44, `the summary is a touch target (${closed.summary})`);
  assert.equal(closed.visible, false, 'the closed menu paints no tree');

  await evaluate('document.querySelector(".docs-menu-summary").click()');
  const opened = await evaluate(`({
    open: document.querySelector('.docs-menu').open,
    rows: document.querySelectorAll('.docs-tree a').length,
    shortest: Math.min(...[...document.querySelectorAll('.docs-tree a')].map((a) => a.getBoundingClientRect().height)),
    current: [...document.querySelectorAll('.docs-tree a[aria-current="page"]')].map((a) => a.textContent)
  })`);
  assert.equal(opened.open, true, 'a tap opens the menu');
  assert.equal(opened.rows, 13, 'the trail, the sibling tiers, and the block rows');
  assert.ok(opened.shortest >= 44, `every row is a touch target (${opened.shortest})`);
  assert.deepEqual(opened.current, ['Blocks']);
  assert.deepEqual(errors, []);
  await setViewport(1440, 900);
});

test('theme boot: a stored light preference paints light before JS islands', async () => {
  await navigate('/', { storedTheme: 'light' });
  const boot = await evaluate(`({
    theme: document.documentElement.dataset.theme,
    pref: document.documentElement.dataset.themePref
  })`);
  assert.deepEqual(boot, { theme: 'light', pref: 'light' });
});

test('brand mark: the contour is the darkest ink in both themes', async () => {
  for (const theme of ['light', 'dark']) {
    await navigate('/', { storedTheme: theme });
    const inks = await evaluate(`(() => {
      const fill = (role) => {
        const path = document.querySelector('#merlin-mark path[fill="var(--brand-' + role + ')"]');
        return path ? getComputedStyle(path).fill : null;
      };
      return { outline: fill('outline'), shadow: fill('shadow'), body: fill('body') };
    })()`);
    for (const [role, value] of Object.entries(inks)) {
      assert.match(value || '', /^rgb\(/, `${theme}: ${role} resolves`);
    }
    assert.ok(luminance(inks.outline) < luminance(inks.shadow),
      `${theme}: contour must be darker than shadow`);
    assert.ok(luminance(inks.shadow) < luminance(inks.body),
      `${theme}: shadow must be darker than body`);
  }
});

test('theme toggle: keyboard activation advances the preference', async () => {
  await navigate('/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'toggle');
  await evaluate('document.querySelector("#themeToggle").focus()');
  const beforePref = await evaluate('document.documentElement.dataset.themePref');
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await waitFor(async () => (await evaluate('document.documentElement.dataset.themePref')) !== beforePref, 3000, 'preference change');
  const afterPref = await evaluate('document.documentElement.dataset.themePref');
  assert.notEqual(afterPref, beforePref);
  assert.deepEqual(errors, []);
});

/* The toggle swaps its canonical glyph after hydration; the kit gate decides
   which kit symbol paints. Every mode and every kit must paint a real symbol. */
test('theme toggle: every mode paints its icon', async () => {
  await navigate('/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'toggle');
  const modes = [
    { pref: 'auto', icon: 'monitor' },
    { pref: 'light', icon: 'sun' },
    { pref: 'dark', icon: 'moon' },
  ];
  for (const mode of modes) {
    await waitFor(async () => (await evaluate('document.documentElement.dataset.themePref')) === mode.pref,
      3000, `${mode.pref} preference`);
    const paint = await evaluate(`(() => {
      const uses = [...document.querySelectorAll('#themeToggle svg use')];
      const use = uses.find((node) => getComputedStyle(node).display !== 'none');
      if (!use) return { href: null, symbol: false, area: 0 };
      const href = use.getAttribute('href');
      const box = use.getBBox();
      return { href, symbol: Boolean(document.querySelector(href)), area: box.width * box.height };
    })()`);
    assert.equal(paint.href, `#ph-${mode.icon}`, `${mode.pref}: the toggle shows ${paint.href}`);
    assert.ok(paint.symbol, `${mode.pref}: the sprite has no ${mode.icon}`);
    assert.ok(paint.area > 0, `${mode.pref}: ${mode.icon} paints nothing`);
    if (mode.pref !== 'dark') await evaluate('document.querySelector("#themeToggle").click()');
  }
  assert.deepEqual(errors, []);
});

test('kit section: the panel retints the page, persists, and resets', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#kit"))'), 5000, 'kit section');
  await evaluate(`document.querySelector('#kit').scrollIntoView({ behavior: 'instant', block: 'start' })`);
  await waitFor(() => evaluate('document.documentElement.dataset.panel === "kit"'), 5000, 'kit panel');

  const before = await evaluate(`({
    bg: getComputedStyle(document.body).backgroundColor,
    presets: [...document.querySelectorAll('#kit [data-preset]')].map((n) => [n.dataset.preset, n.getAttribute('aria-pressed')]),
    types: [...document.querySelectorAll('#kit [data-typeface]')].map((n) => n.dataset.typeface),
    kits: [...document.querySelectorAll('#kit [data-kit-choice]')].map((n) => n.dataset.kitChoice),
    corners: [...document.querySelectorAll('#kit [data-radius]')].map((n) => n.dataset.radius),
    tabs: [...document.querySelectorAll('#kit [data-kit-tab]')].map((n) => n.dataset.kitTab),
    glyphs: [...document.querySelectorAll('#kit [data-kit-choice]')].map((tile) => ({
      kit: tile.dataset.kitChoice,
      uses: [...tile.querySelectorAll('.kit-glyph use')].map((n) => n.getAttribute('href'))
    })),
    reset: Boolean(document.querySelector('#kit [data-reset]')),
    link: document.querySelector('#kit .kit-ds')?.getAttribute('href'),
    inert: document.querySelector('.kit-specimen')?.hasAttribute('inert'),
    hidden: document.querySelector('.kit-specimen')?.getAttribute('aria-hidden')
  })`);
  assert.deepEqual(before.presets, [
    ['arcane', 'true'], ['meridian', 'false'], ['bloom', 'false'], ['ember', 'false']
  ], 'the default pair is pressed and every preset is a choice');
  assert.deepEqual(before.types, ['monaspace', 'geist', 'plex', 'source', 'hyperlegible', 'roboto']);
  assert.deepEqual(before.kits, ['phosphor', 'lucide', 'pixel', 'material-symbols']);
  assert.deepEqual(before.corners, ['soft', 'sharp', 'round']);
  assert.deepEqual(before.tabs, ['colour', 'type', 'shape']);
  assert.deepEqual(before.glyphs.map((tile) => tile.kit),
    ['phosphor', 'lucide', 'pixel', 'material-symbols']);
  for (const tile of before.glyphs) {
    const prefix = `#${ICON_KITS[tile.kit].sprite}-`;
    assert.ok(tile.uses.length >= 3, `${tile.kit}: the tile samples the set, not one glyph`);
    assert.ok(tile.uses.every((href) => href.startsWith(prefix)),
      `${tile.kit}: every sample belongs to the tile's own kit (${tile.uses.join(', ')})`);
  }
  assert.equal(before.reset, true, 'the kit can restore the default kit');
  assert.equal(before.link, '/design-system/', 'the kit keeps the one door to the reference page');
  assert.equal(before.inert, true, 'the specimen is a preview, not a second control set');
  assert.equal(before.hidden, 'true', 'the specimen stays out of the a11y tree');

  await evaluate(`document.querySelector('#kit [data-preset="bloom"]').click()`);
  await waitFor(() => evaluate('document.querySelector("#kit-primary-hue-value").textContent === "135°"'), 3000, 'bloom pair');
  /* The page retints through the body's 200 ms colour transition; the stored
     pair updates on the click, the paint follows it. */
  await waitFor(async () => (await evaluate('getComputedStyle(document.body).backgroundColor')) !== before.bg,
    3000, 'page retint');
  const bloom = await evaluate(`({
    bg: getComputedStyle(document.body).backgroundColor,
    pressed: document.querySelector('#kit [data-preset="bloom"]').getAttribute('aria-pressed'),
    stored: (() => { try { return JSON.parse(localStorage.getItem('merlin-brand')); } catch { return null; } })()
  })`);
  assert.notEqual(bloom.bg, before.bg, 'a preset retints the page');
  assert.equal(bloom.pressed, 'true', 'the chosen preset reads as pressed');
  assert.equal(bloom.stored.v, BRAND_VERSION, 'the brand is versioned');
  assert.deepEqual([bloom.stored.primaryHue, bloom.stored.accentHue], [135, 330], 'the preset pair is stored');

  await evaluate(`document.querySelector('#kit [data-typeface="geist"]').click()`);
  await waitFor(() => evaluate('getComputedStyle(document.body).fontFamily.includes("Geist")'), 3000, 'geist');
  await evaluate(`document.querySelector('#kit [data-kit-choice="lucide"]').click()`);
  await waitFor(() => evaluate('document.documentElement.dataset.iconKit === "lucide"'), 3000, 'lucide');
  await evaluate(`document.querySelector('#kit [data-radius="round"]').click()`);
  await waitFor(() => evaluate('getComputedStyle(document.documentElement).getPropertyValue("--radius-xl").trim() === "28px"'), 3000, 'round corners');

  const stored = await evaluate(`(() => { const value = JSON.parse(localStorage.getItem('merlin-brand')); return {
    preset: value.families.preset, kit: value.iconKit, radius: value.radius
  }; })()`);
  assert.deepEqual(stored, { preset: 'geist', kit: 'lucide', radius: 'round' }, 'every choice persists');
  const faceVars = await evaluate(`(() => { const value = JSON.parse(localStorage.getItem('merlin-brand')); return {
    prose: value.vars['--font-prose'], keyword: value.vars['--font-code-keyword']
  }; })()`);
  /* Read the preset registry, not a copied family name: the promise is that
     the chosen preset's face reaches the role, whatever the face is called. */
  assert.ok(faceVars.prose.startsWith(`'${TYPE_PRESETS.geist.fonts.prose}'`),
    'the reading role follows the face preset');
  assert.ok(faceVars.keyword.startsWith(`'${TYPE_PRESETS.geist.code.keyword}'`),
    'the code role follows the face preset');

  const loaded = new Promise((resolve) => cdp.on('Page.loadEventFired', resolve));
  await cdp.send('Page.reload');
  await loaded;
  await waitFor(() => evaluate('Boolean(document.querySelector("#kit"))'), 5000, 'kit after reload');
  await waitForStyles();
  await evaluate(`document.querySelector('#kit').scrollIntoView({ behavior: 'instant', block: 'start' })`);
  await waitFor(() => evaluate('document.documentElement.dataset.panel === "kit"'), 5000, 'kit panel after reload');
  await waitFor(() => evaluate('document.querySelector("#kit-primary-hue-value").textContent === "135°"'), 3000,
    'the pair is restored');
  assert.equal(await evaluate('document.querySelector("#kit [data-typeface=geist]").getAttribute("aria-pressed")'), 'true', 'the face is restored');
  assert.equal(await evaluate('document.querySelector("#kit [data-kit-choice=lucide]").getAttribute("aria-pressed")'), 'true', 'the kit is restored');
  assert.equal(await evaluate('document.querySelector("#kit [data-radius=round]").getAttribute("aria-pressed")'), 'true', 'the corners are restored');

  await evaluate(`document.querySelector('#kit [data-reset]').click()`);
  await waitFor(() => evaluate('document.querySelector("#kit-primary-hue-value").textContent === "280°"'), 3000, 'reset pair');
  await waitFor(() => evaluate('getComputedStyle(document.body).fontFamily.includes("MNeon")'), 3000, 'reset face');
  await waitFor(() => evaluate('document.documentElement.dataset.iconKit === "phosphor"'), 3000, 'reset kit');
  await waitFor(() => evaluate('getComputedStyle(document.documentElement).getPropertyValue("--radius-xl").trim() === "16px"'), 3000, 'reset corners');
  assert.deepEqual(errors, []);
});

test('kit section: the card fits the fold, tabs on a phone, and no second door', async () => {
  /* The mock is the artifact the section exists to show: phones stack it above
     the knobs; a short, wide window has no channel for it and retires it. */
  for (const [width, height] of [[1440, 900], [1440, 520], [390, 844], [360, 640]]) {
    await setViewport(width, height);
    await navigate('/');
    await waitFor(() => evaluate('Boolean(document.querySelector("#kit"))'), 5000, `kit ${width}x${height}`);
    /* The panel's copy is font-dependent: a late face swap would grow the
       card after it was measured. Wait for the page's one font state. */
    await waitFor(() => evaluate('document.fonts.status === "loaded"'), 5000, `kit fonts ${width}x${height}`);
    await evaluate(`document.querySelector('#kit').scrollIntoView({ behavior: 'instant', block: 'start' })`);
    await waitFor(() => evaluate('document.documentElement.dataset.panel === "kit"'), 5000, `panel ${width}x${height}`);
    const fit = await evaluate(`(() => {
      const kit = document.querySelector('#kit');
      const box = document.querySelector('.kit-bench').getBoundingClientRect();
      const spec = document.querySelector('.kit-specimen');
      const controls = document.querySelector('.kit-controls').getBoundingClientRect();
      const mock = spec.getBoundingClientRect();
      const points = kit.querySelectorAll(':scope > .snap-point').length;
      return {
        points,
        boxTop: Number(box.top.toFixed(1)),
        boxBottom: Number(box.bottom.toFixed(1)),
        fold: innerHeight,
        tabs: getComputedStyle(document.querySelector('.kit-tabs')).display,
        colour: getComputedStyle(document.querySelector('#kit-group-colour')).display,
        specimen: getComputedStyle(spec).display,
        above: mock.bottom <= controls.top + 0.5,
        scrollWidth: document.documentElement.scrollWidth
      };
    })()`);
    assert.equal(fit.points, 1, `${width}x${height}: the kit is one rest`);
    assert.ok(fit.boxBottom <= fit.fold + 0.5,
      `${width}x${height}: the kit clears the fold (${fit.boxBottom} vs ${fit.fold})`);
    assert.ok(fit.scrollWidth <= width + 1,
      `${width}x${height}: the kit never widens the page (${fit.scrollWidth})`);
    if (width <= 980) {
      assert.notEqual(fit.tabs, 'none', `${width}x${height}: the tabs are the phone's control surface`);
      assert.notEqual(fit.specimen, 'none', `${width}x${height}: the phone shows the mock`);
      assert.ok(fit.above, `${width}x${height}: the mock sits above the knobs`);
    } else if (height <= 700) {
      assert.equal(fit.specimen, 'none', `${width}x${height}: a short, wide window retires the mock`);
    } else {
      assert.notEqual(fit.specimen, 'none', `${width}x${height}: the desktop keeps the mock`);
    }
    assert.deepEqual(errors, []);
  }

  await setViewport(390, 844);
  await navigate('/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#kit"))'), 5000, 'mobile kit');
  await evaluate(`document.querySelector('#kit').scrollIntoView({ behavior: 'instant', block: 'start' })`);
  await waitFor(() => evaluate('document.documentElement.dataset.panel === "kit"'), 5000, 'mobile panel');
  await evaluate(`document.querySelector('#kit [data-kit-tab="type"]').click()`);
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#kit-group-colour")).display'), 'none',
    'the colour group leaves when type is chosen');
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#kit-group-type")).display'), 'flex',
    'the type group arrives');
  await evaluate(`document.querySelector('#kit [data-kit-tab="shape"]').click()`);
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#kit-group-shape")).display'), 'flex',
    'the shape group arrives');

  const gone = await evaluate(`({
    thread: document.querySelector('.brand-thread') !== null,
    trigger: document.querySelector('.brand-trigger') !== null,
    panel: document.querySelector('#brand-panel') !== null,
    control: document.querySelector('.brand-control') !== null,
    toggle: Boolean(document.querySelector('#themeToggle'))
  })`);
  assert.deepEqual(gone, { thread: false, trigger: false, panel: false, control: false, toggle: true },
    'the badge, the leader, and the nav studio leave one theme control');
  assert.deepEqual(errors, []);
});

/* A face name is the control's label: it must stay readable inside its tile
   at the 320px reflow floor. The row keeps five tiles; the copy wraps, the
   page never widens, and the compact card keeps the fold on phones. */
test('kit type tiles: every face name stays inside its tile on a phone', async () => {
  for (const [width, height] of [[390, 844], [360, 640], [320, 640]]) {
    await setViewport(width, height);
    await navigate('/');
    await waitFor(() => evaluate('Boolean(document.querySelector("#kit"))'), 5000, `kit ${width}x${height}`);
    /* The panel's copy is font-dependent: a late face swap would grow the
       card after it was measured. Wait for the page's one font state. */
    await waitFor(() => evaluate('document.fonts.status === "loaded"'), 5000, `kit fonts ${width}x${height}`);
    await evaluate(`document.querySelector('#kit').scrollIntoView({ behavior: 'instant', block: 'start' })`);
    await waitFor(() => evaluate(`document.documentElement.dataset.panel === 'kit'`), 5000, `kit panel ${width}x${height}`);
    await evaluate(`document.querySelector('#kit [data-kit-tab="type"]').click()`);
    await waitFor(
      () => evaluate(`getComputedStyle(document.querySelector('#kit-group-type')).display === 'flex'`),
      3000, `type group ${width}x${height}`);
    const fit = await evaluate(`(() => {
      const tiles = [...document.querySelectorAll('#kit-group-type .kit-tile')];
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        bottom: document.querySelector('.kit-bench').getBoundingClientRect().bottom,
        fold: innerHeight,
        tiles: tiles.map((tile) => {
          const label = tile.querySelector('.kit-tile-label');
          const box = tile.getBoundingClientRect();
          const line = label.getBoundingClientRect();
          const style = getComputedStyle(tile);
          return {
            name: label.textContent.replace(/\\u00AD/g, ''),
            right: line.right,
            limit: box.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth),
            lines: Math.round(line.height / parseFloat(getComputedStyle(label).lineHeight))
          };
        })
      };
    })()`);
    for (const tile of fit.tiles) {
      assert.ok(tile.right <= tile.limit + 0.5,
        `${width}x${height}: ${tile.name} stays inside its tile (${tile.right.toFixed(1)} vs ${tile.limit.toFixed(1)})`);
      assert.ok(tile.lines <= 2, `${width}x${height}: ${tile.name} uses at most two lines (${tile.lines})`);
    }
    assert.ok(fit.overflow <= 1, `${width}x${height}: the type row never widens the page (${fit.overflow})`);
    if (width > 320) {
      assert.ok(fit.bottom <= fit.fold + 0.5,
        `${width}x${height}: the type card clears the fold (${fit.bottom.toFixed(1)} vs ${fit.fold})`);
    }
    assert.deepEqual(errors, []);
  }
});

/* The panel inset is also its corner clearance. Content at inset p stays inside
   a corner of radius r only while p ≥ r(1 − 1/√2); the Round preset lifts the
   panel radius to 28px, so the inset must follow the preset, not a constant. */
test('kit section: every corner preset keeps the copy inside the panel', async () => {
  for (const [width, height] of [[390, 844], [360, 640]]) {
    await setViewport(width, height);
    await navigate('/');
    await waitFor(() => evaluate('Boolean(document.querySelector("#kit"))'), 5000, `kit ${width}x${height}`);
    /* The panel's copy is font-dependent: a late face swap would grow the
       card after it was measured. Wait for the page's one font state. */
    await waitFor(() => evaluate('document.fonts.status === "loaded"'), 5000, `kit fonts ${width}x${height}`);
    await evaluate(`document.querySelector('#kit').scrollIntoView({ behavior: 'instant', block: 'start' })`);
    await evaluate(`document.querySelector('#kit [data-kit-tab="shape"]').click()`);
    for (const preset of ['sharp', 'soft', 'round']) {
      await evaluate(`document.querySelector('#kit [data-radius="${preset}"]').click()`);
      const xl = RADIUS_STYLES[preset].scale.xl;
      await waitFor(
        () => evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--radius-xl').trim() === '${xl}'`),
        3000, `${preset} radius at ${width}x${height}`);
      const fit = await evaluate(`(() => {
        const panel = document.querySelector('.kit-bench');
        const box = panel.getBoundingClientRect();
        const title = document.querySelector('.kit-title').getBoundingClientRect();
        const radius = parseFloat(getComputedStyle(panel).borderTopLeftRadius);
        const spec = document.querySelector('.kit-specimen');
        const specBox = spec.getBoundingClientRect();
        const head = document.querySelector('.kit-specimen-head').getBoundingClientRect();
        const specRadius = parseFloat(getComputedStyle(spec).borderTopLeftRadius);
        return {
          need: radius * (1 - Math.SQRT1_2),
          left: title.left - box.left,
          specNeed: specRadius * (1 - Math.SQRT1_2),
          specLeft: head.left - specBox.left,
          bottom: box.bottom,
          fold: innerHeight
        };
      })()`);
      assert.ok(fit.left >= fit.need + 0.5,
        `${width}x${height} ${preset}: the title clears the panel corner (${fit.left} vs ${fit.need})`);
      assert.ok(fit.specLeft >= fit.specNeed + 0.5,
        `${width}x${height} ${preset}: the mock head clears its own corner (${fit.specLeft} vs ${fit.specNeed})`);
      assert.ok(fit.bottom <= fit.fold + 0.5,
        `${width}x${height} ${preset}: the kit clears the fold (${fit.bottom} vs ${fit.fold})`);
    }
    assert.deepEqual(errors, []);
  }
  /* Leave the default corners for the tests that follow. */
  await evaluate(`document.querySelector('#kit [data-radius="soft"]').click()`);
});

test('theme lab: a slider updates its output and the page tokens', async () => {
  await navigate('/design-system/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#primary-hue"))'), 5000, 'lab');
  await evaluate(`(() => {
    const slider = document.querySelector('#primary-hue');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(slider, '200');
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitFor(async () => (await evaluate('document.querySelector("#primary-hue-value").textContent')) === '200°', 3000, 'output');
  const background = await waitFor(async () => {
    const value = await evaluate('getComputedStyle(document.body).backgroundColor');
    return value !== 'rgb(243, 244, 255)' ? value : null;
  }, 3000, 'token update');
  assert.ok(background);
  assert.deepEqual(errors, []);
});

/* The studio control and the rail read one token layer: a corner click must
   reshape the dots on this page, not only after a reload. */
test('theme lab: the corner choice reshapes the rail markers live', async () => {
  await navigate('/design-system/');
  await waitFor(() => evaluate('Boolean(document.querySelector(".theme-controls"))'), 5000, 'studio');
  const markerShape = () => evaluate(`(() => {
    const rail = document.querySelector('.ds-rail-sizes').firstElementChild.firstElementChild;
    return getComputedStyle(rail.children[1]).borderRadius;
  })()`);
  for (const [radius, shape] of Object.entries(RAIL_SHAPES)) {
    /* A click before hydration is lost; clicking the same choice again is
       idempotent, so retry until the repaint lands. */
    await waitFor(async () => {
      await evaluate(`document.querySelector('.theme-controls [data-radius="${radius}"]').click()`);
      return (await markerShape()) === shape;
    }, 5000, `${radius} marker repaint`);
  }
  /* The tier page shows all three presets at once. It is the stable place to
     read the shape contract without a live lab. */
  await navigate('/design-system/components/rail/');
  const previews = await evaluate(`(() =>
    [...document.querySelectorAll('.ds-rail-presets > div')].map((preset) => {
      const rail = preset.lastElementChild.firstElementChild;
      return getComputedStyle(rail.children[1]).borderRadius;
    })
  )()`);
  assert.deepEqual(previews, Object.values(RAIL_SHAPES), 'the tier previews all three shapes');
  assert.deepEqual(errors, []);
});

/* The agent turn is a miniature surface. Its rails are a user-facing frame:
   the trace and the answer must read as one card, not two grids. */
test('home: the agent turn shares one rail and one scale', async () => {
  for (const [width, height] of [[1280, 900], [360, 740]]) {
    await setViewport(width, height);
    await navigate('/', { storedTheme: 'light' });
    await evaluate('document.fonts.ready.then(() => true)');
    await delay(120);
    const m = await evaluate(`(() => {
      const q = (s) => document.querySelector(s);
      const left = (el) => el.getBoundingClientRect().left;
      const textLeft = (el) => {
        const node = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
        if (!node) return null;
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect().left;
      };
      const box = (el) => el.getBoundingClientRect();
      const steps = q('.chat-turn--agent .chat-steps');
      const artifact = q('.chat-turn--agent .chat-artifact');
      const who = q('.chat-turn--agent .chat-who');
      const icon = q('.chat-turn--agent .chat-step .icon');
      const num = q('.chat-turn--agent .artifact-num');
      const title = q('.chat-turn--agent .artifact-title');
      const head = q('.chat-turn--agent .artifact-head');
      const mark = q('.chat-turn--agent .artifact-mark');
      const actions = q('.chat-turn--agent .artifact-actions');
      const retry = q('.chat-turn--agent .chat-step-retry');
      const line = q('.chat-turn--agent .artifact-line');
      const stepName = q('.chat-turn--agent .chat-step-name');
      const face1 = q('.story-carrier[data-seam="1"] .story-face');
      const face2 = q('.story-carrier[data-seam="2"] .story-face');
      const face3 = q('.story-carrier[data-seam="3"] .story-face');
      const node = q('[data-anchor="3"]');
      const entry = q('.entry');
      const entryLabel = q('.entry .collab-note-label');
      const paper = q('.story-pane[data-pane="2"] .collab-paper');
      const paperHead = q('.story-pane[data-pane="2"] .artifact-head');
      const paperTitle = q('.story-pane[data-pane="2"] .artifact-title');
      const paperActions = q('.story-pane[data-pane="2"] .artifact-actions');
      const docLine = q('.story-pane[data-pane="2"] .collab-line .collab-text');
      const paperStyle = getComputedStyle(paper);
      const paperInset = parseFloat(paperStyle.paddingRight) + parseFloat(paperStyle.borderRightWidth);
      const probe = document.createElement('span');
      /* The reduced-motion gate sets a 0.01 ms transition on every element.
         A synchronous read would see the width before it moves, so the probe
         opts out of transitions and returns the token's real value. */
      probe.style.cssText = 'position:absolute;visibility:hidden;display:block;transition:none';
      document.body.appendChild(probe);
      const tokenNames = ['0_5','1','1_5','2','3','4','5','6','8','10','12','16','20','24'];
      const allowed = new Set([0, ...tokenNames.map((n) => {
        probe.style.width = 'var(--space-' + n + ')';
        return parseFloat(getComputedStyle(probe).width);
      })]);
      probe.remove();
      const props = ['paddingTop','paddingRight','paddingBottom','paddingLeft','rowGap','columnGap','marginTop','marginBottom','top','left'];
      const chat = q('.chat');
      const bad = [];
      for (const el of [chat, ...chat.querySelectorAll('*')]) {
        const style = getComputedStyle(el);
        for (const prop of props) {
          const value = style[prop];
          if (!value.endsWith('px')) continue;
          const n = parseFloat(value);
          if (!allowed.has(n)) bad.push((el.className || el.tagName) + '.' + prop + '=' + value);
        }
      }
      return {
        hasTurn: Boolean(q('.chat-turn--agent')),
        icon: left(icon), num: left(num), title: textLeft(title), head: left(head), mark: left(mark),
        stepText: left(stepName), lineText: textLeft(line),
        labelGap: box(steps).top - box(who).bottom,
        answerGap: box(artifact).top - box(steps).bottom,
        rightTrace: box(steps).right - box(retry).right,
        rightPlate: box(artifact).right - box(head).right,
        rightActions: box(artifact).right - box(actions).right,
        face1Pad: getComputedStyle(face1).padding,
        face1Art: getComputedStyle(artifact).padding,
        face2Pad: getComputedStyle(face2).padding,
        paperPad: getComputedStyle(paper).padding,
        paperInset,
        paperHeadLeft: left(paperHead) - left(paper),
        paperHeadRight: box(paper).right - box(paperHead).right,
        paperTitle: textLeft(paperTitle),
        paperActionsRight: box(paper).right - box(paperActions).right,
        paperText: textLeft(docLine),
        face3Pad: getComputedStyle(face3).padding,
        nodePad: getComputedStyle(node).padding,
        entryPad: getComputedStyle(entry).padding,
        nodeLabel: q('.story-pane[data-pane="3"] .collab-note-label').textContent,
        entryLabel: entryLabel.textContent,
        carrierBorders: [...document.querySelectorAll('.story-carrier')].map((el) => getComputedStyle(el).borderTopWidth),
        anchors: [1, 2, 3, 4, 5].reduce((n, seam) =>
          n + document.querySelectorAll('[data-anchor="' + seam + '"]').length, 0),
        bad
      };
    })()`);
    const at = `${width}px`;
    assert.ok(m.hasTurn, `${at}: agent turn exists`);
    assert.ok(Math.abs(m.icon - m.num) <= 0.5, `${at}: icons and numbers share the leading rail (${m.icon} vs ${m.num})`);
    assert.ok(Math.abs(m.head - m.icon) <= 0.5, `${at}: the card's head starts on the leading rail (${m.head} vs ${m.icon})`);
    assert.ok(Math.abs(m.mark - m.head) <= 0.5, `${at}: the document mark starts the head (${m.mark} vs ${m.head})`);
    assert.ok(Math.abs(m.title - m.lineText) <= 0.5, `${at}: the head's title joins the card's text rail (${m.title} vs ${m.lineText})`);
    assert.ok(Math.abs(m.rightActions - m.rightPlate) <= 0.5, `${at}: the actions close on the right inset (${m.rightActions} vs ${m.rightPlate})`);
    assert.ok(Math.abs(m.stepText - m.lineText) <= 0.5, `${at}: trace and card share the text rail (${m.stepText} vs ${m.lineText})`);
    assert.ok(Math.abs(m.rightTrace - m.rightPlate) <= 0.5, `${at}: trace and card share the right inset (${m.rightTrace} vs ${m.rightPlate})`);
    assert.ok(m.answerGap >= 2 * m.labelGap - 0.5, `${at}: the answer separates from the trace (${m.labelGap} then ${m.answerGap})`);
    assert.deepEqual(m.bad, [], `${at}: spacing is on the token scale`);
    assert.equal(m.face1Pad, m.face1Art, `${at}: the answer face keeps the card inset`);
    assert.equal(m.face2Pad, m.paperPad, `${at}: the doc face keeps the paper inset`);
    assert.ok(Math.abs(m.paperHeadLeft - m.paperInset) <= 0.5, `${at}: the doc head starts at the paper's inset (${m.paperHeadLeft} vs ${m.paperInset})`);
    assert.ok(Math.abs(m.paperHeadRight - m.paperInset) <= 0.5, `${at}: the doc head ends at the paper's inset (${m.paperHeadRight} vs ${m.paperInset})`);
    assert.ok(Math.abs(m.paperActionsRight - m.paperInset) <= 0.5, `${at}: the doc actions stay on the paper's inset (${m.paperActionsRight} vs ${m.paperInset})`);
    assert.ok(Math.abs(m.paperTitle - m.paperText) <= 0.5, `${at}: the doc title joins the body's text rail (${m.paperTitle} vs ${m.paperText})`);
    assert.equal(m.face3Pad, m.nodePad, `${at}: the canvas face keeps the node inset`);
    assert.equal(m.entryPad, m.nodePad, `${at}: an entry keeps the sheet inset`);
    assert.equal(m.entryLabel, m.nodeLabel, `${at}: an entry repeats its tile`);
    assert.equal(m.carrierBorders.length, m.anchors, `${at}: one carrier per item that crosses`);
    assert.deepEqual([...new Set(m.carrierBorders)], ['1px'], `${at}: every carrier carries the source border`);
    assert.deepEqual(errors, [], `${at}: no runtime errors`);
  }
  await cdp.send('Emulation.setEmulatedMedia', { features: [] });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
});

/* Maya's turn is a plate on the chat well. A fill that lands on the well fill
   renders the message as bare text, so the two surfaces must stay apart. */
test('home: the human bubble separates from the chat well', async () => {
  await setViewport(1280, 900);
  for (const storedTheme of ['light', 'dark']) {
    await navigate('/', { storedTheme });
    const fills = await evaluate(`(() => {
      const ctx = document.createElement('canvas').getContext('2d');
      const rgb = (selector) => {
        ctx.fillStyle = getComputedStyle(document.querySelector(selector)).backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',');
      };
      return { bubble: rgb('.chat-turn--human .chat-text'), well: rgb('.chat') };
    })()`);
    const [bubble, well] = [fills.bubble, fills.well].map((fill) => luminance(`rgb(${fill})`));
    const separation = (Math.max(bubble, well) + 0.05) / (Math.min(bubble, well) + 0.05);
    assert.ok(separation >= 1.05, `${storedTheme}: bubble/well contrast ${separation}`);
    assert.deepEqual(errors, [], `${storedTheme}: no runtime errors`);
  }
});

test('story: each station paints its own surface', async () => {
  await setViewport(1440, 900);
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });
  await navigate('/');
  await waitFor(() => evaluate('Boolean(document.documentElement.dataset.panel)'), 5000, 'pager');
  /* The pane a chapter rests on is opaque; the pane it replaced is gone. A
     later `animation` shorthand once replaced these seams, so chapter 2 rested
     on the chat surface and chapter 4 on the canvas. */
  const opacity = (n) => evaluate(`Number(getComputedStyle(document.querySelector('.story-pane[data-pane="${n}"]')).opacity)`);
  for (const [chapter, pane, before] of [[1, 1, null], [2, 2, 1], [4, 4, 3]]) {
    await evaluate(`document.querySelector('#chapter-${chapter}').scrollIntoView({ behavior: 'instant', block: 'start' })`);
    await waitFor(() => evaluate(`document.documentElement.dataset.panel === 'chapter-${chapter}'`), 5000, `panel ${chapter}`);
    await delay(250);
    assert.ok((await opacity(pane)) > 0.95, `chapter ${chapter} shows pane ${pane}`);
    if (before) assert.ok((await opacity(before)) < 0.05, `chapter ${chapter} hides pane ${before}`);
  }
  await cdp.send('Emulation.setEmulatedMedia', { features: [] });
});

test('architecture: the brief renders, hydrates, and reflows', async () => {
  await setViewport(1440, 900);
  await navigate('/architecture/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'One boundary. Every model.');
  assert.equal(await evaluate('document.querySelectorAll("[data-spec]").length'), 0,
    'the proposal hands delivery to its own route');
  assert.equal(await evaluate('document.querySelectorAll(".hero-sub").length'), 1);

  await navigate('/architecture/roadmap/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'roadmap theme island');
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Every milestone, one green build.');
  assert.equal(await evaluate('document.querySelectorAll("[data-milestone]").length'), 8);
  assert.equal(await evaluate('document.querySelectorAll("[data-spec]").length'), 44);
  assert.equal(await evaluate('document.querySelectorAll("a.arch-pr-link").length'), 44);
  assert.equal(await evaluate('document.querySelectorAll("[data-spec][id]").length'), 44,
    'every PR row is a jump target for the dependency chips');
  assert.equal(await evaluate('document.querySelectorAll("[data-spec] .arch-proof").length >= 44'), true,
    'every PR row names its proof kind');
  assert.equal(await evaluate('document.querySelectorAll(".arch-proof-mix").length'), 8,
    'every milestone names its proof mix');
  /* The evidence is one native disclosure per PR. The row keeps the claim; the
     summary names the count; opening it renders the spec's sentences under
     that row. Nothing here names a class the page could rename. */
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const claims = await evaluate(`(() => [...document.querySelectorAll('#roadmap details')].map((details) => {
    const summary = details.querySelector('summary');
    const panel = details.querySelector('div');
    const box = summary.getBoundingClientRect();
    const stripBox = details.closest('tr').getBoundingClientRect();
    return {
      spec: details.closest('tr').previousElementSibling.dataset.spec,
      open: details.open,
      label: summary.textContent.trim(),
      rendered: panel ? panel.checkVisibility({ visibilityProperty: true }) : null,
      width: Math.round(box.width),
      height: Math.round(box.height),
      stripHeight: Math.round(stripBox.height),
      seam: getComputedStyle(summary).boxShadow,
    };
  }))()`);
  assert.equal(claims.length, 44, 'every PR offers its checks');
  for (const claim of claims) {
    const spec = SPEC_BY_ID.get(claim.spec);
    assert.ok(spec, `${claim.spec}: names a spec`);
    assert.equal(claim.open, false, `${spec.id}: the evidence starts closed`);
    assert.equal(claim.rendered, false, `${spec.id}: a closed claim renders no evidence`);
    assert.equal(claim.label, `Checks · ${spec.checks.length}`, `${spec.id}: the claim counts its checks`);
    assert.ok(claim.width >= 24 && claim.height >= 24,
      `${spec.id}: the claim is a pointer target (${claim.width}×${claim.height})`);
    assert.ok(Math.abs(claim.stripHeight - claim.height) <= 1,
      `${spec.id}: a closed claim is the whole strip (${claim.stripHeight} vs ${claim.height})`);
    assert.equal(claim.seam, 'none', `${spec.id}: a closed claim paints no seam`);
  }
  assert.equal(await evaluate(`[...document.querySelectorAll('#roadmap tbody tr[data-spec]')].filter((row) => row.checkVisibility()).length`), 44,
    'the closed roadmap shows one row per PR');
  assert.equal(await evaluate(`[...document.querySelectorAll('#roadmap details')].filter((details) => details.checkVisibility()).length`), 44,
    'every PR keeps its summary line, so the claim never leaves the page');
  assert.equal(await evaluate(`document.querySelectorAll('#roadmap details[open]').length`), 0,
    'no PR starts open');

  /* The summary and the panel own one reading position. The probe waits for
     the content slot to stop changing size, never on a fixed animation end,
     and reads the motion contract from the pseudo-element the sheet animates. */
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-reduced-motion', value: 'no-preference' },
      { name: 'prefers-color-scheme', value: 'light' },
    ],
  });
  const probe = await evaluate(`new Promise((resolve) => {
    const details = document.querySelector('#roadmap details');
    const summary = details.querySelector('summary');
    const strip = details.closest('tr');
    const row = strip.previousElementSibling;
    const panel = details.querySelector('div');
    const motion = getComputedStyle(details, '::details-content');
    summary.focus();
    /* Focus may scroll the strip into view on a later frame; pin it first, so
       the before/after rects share one scroll offset. */
    summary.scrollIntoView({ block: 'center', behavior: 'instant' });
    const before = row.getBoundingClientRect();
    summary.click();
    const read = () => {
      const box = panel.getBoundingClientRect();
      const rowBox = row.getBoundingClientRect();
      const control = summary.getBoundingClientRect();
      resolve({
        spec: row.dataset.spec,
        open: details.open,
        rendered: panel.checkVisibility({ visibilityProperty: true }),
        text: panel.innerText,
        focused: document.activeElement === summary,
        adjacent: panel.closest('details') === details,
        left: Math.round(box.left),
        controlLeft: Math.round(control.left),
        controlWidth: Math.round(control.width),
        panelWidth: Math.round(box.width),
        rowLeft: Math.round(rowBox.left),
        controlBottom: Math.round(control.bottom),
        panelTop: Math.round(box.top),
        rowBottom: Math.round(rowBox.bottom),
        rowTop: Math.round(rowBox.top),
        rowBeforeTop: Math.round(before.top),
        rowBeforeHeight: Math.round(before.height),
        rowAfterHeight: Math.round(rowBox.height),
        duration: motion.transitionDuration,
        property: motion.transitionProperty,
        overflow: document.documentElement.scrollWidth <= window.innerWidth,
      });
    };
    /* The pseudo-element transition has no transitionend on the root, so
       settle on the details' own height instead of a timer. */
    let last = -1;
    const start = performance.now();
    const tick = () => {
      const height = details.getBoundingClientRect().height;
      if (Math.abs(height - last) < 0.1 || performance.now() - start > 700) return read();
      last = height;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })`);
  const openedSpec = SPEC_BY_ID.get(probe.spec);
  assert.equal(probe.open, true, `${probe.spec}: the summary reports the open state`);
  assert.equal(probe.rendered, true, `${probe.spec}: the open summary renders its evidence`);
  assert.ok(probe.adjacent, `${probe.spec}: the evidence is the row's own strip`);
  assert.ok(probe.focused, `${probe.spec}: opening keeps focus on the summary`);
  assert.ok(parseFloat(probe.duration) > 0.1 && probe.property.includes('block-size'),
    `${probe.spec}: the content slot animates (${probe.property} ${probe.duration})`);
  assert.equal(probe.left, probe.rowLeft, `${probe.spec}: the panel shares the row's left edge`);
  assert.equal(probe.controlLeft, probe.rowLeft, `${probe.spec}: the summary sits on the panel's left edge`);
  assert.ok(Math.abs(probe.controlWidth - probe.panelWidth) <= 1,
    `${probe.spec}: the summary spans the evidence it opens (${probe.controlWidth} vs ${probe.panelWidth})`);
  assert.ok(Math.abs(probe.panelTop - probe.controlBottom) <= 1,
    `${probe.spec}: the panel starts at the summary (${probe.controlBottom}→${probe.panelTop})`);
  assert.ok(probe.panelTop >= probe.rowBottom - 1, `${probe.spec}: the evidence sits under the row`);
  await setViewport(1440, 900);
  assert.equal(probe.rowTop, probe.rowBeforeTop, `${probe.spec}: opening does not move the summary`);
  assert.ok(Math.abs(probe.rowAfterHeight - probe.rowBeforeHeight) <= 1,
    `${probe.spec}: opening does not resize the claim (${probe.rowBeforeHeight}→${probe.rowAfterHeight})`);
  assert.ok(probe.overflow, `${probe.spec}: the open evidence stays inside the page`);
  for (const check of openedSpec.checks) {
    assert.ok(
      probe.text.replace(/\s+/g, ' ').includes(check.replaceAll('`', '').replace(/\s+/g, ' ')),
      `${probe.spec}: the evidence states "${check}" verbatim`
    );
  }

  const readClaim = () => evaluate(`new Promise((resolve) => {
    const details = document.querySelector('#roadmap details');
    const summary = details.querySelector('summary');
    const panel = details.querySelector('div');
    const start = performance.now();
    const tick = () => {
      const rendered = panel.checkVisibility({ visibilityProperty: true });
      if (rendered === details.open || performance.now() - start > 700) {
        resolve({ open: details.open, rendered, focused: document.activeElement === summary });
        return;
      }
      requestAnimationFrame(tick);
    };
    tick();
  })`);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  let state = await readClaim();
  assert.equal(state.open, false, 'Enter closes the evidence');
  assert.equal(state.rendered, false, 'a closed claim renders nothing again');
  assert.ok(state.focused, 'Enter keeps focus on the summary');

  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, text: ' ', unmodifiedText: ' ' });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  state = await readClaim();
  assert.equal(state.open, true, 'Space opens the evidence');

  /* A synthetic click proves state; a real pointer proves the target is not
     covered by the fixed chrome. */
  const point = await evaluate(`(() => {
    const summary = document.querySelector('#roadmap details > summary');
    summary.focus();
    summary.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = summary.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    return { x, y, hit: document.elementFromPoint(x, y)?.closest('summary') === summary };
  })()`);
  assert.ok(point.hit, 'the claim is not covered by the fixed chrome');
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
  state = await readClaim();
  assert.equal(state.open, false, 'a pointer press closes the evidence');
  /* The Tests cell holds two roles. The budget sits on its own line, or it
     clears the documented floor from the tag inset. */
  const budgetLines = await evaluate(`(() => {
    return [...document.querySelectorAll('tr[data-spec] td[data-align="end"]:last-of-type')].map((cell) => {
      const kinds = cell.querySelector('.arch-pr-proof-kinds');
      const budget = cell.querySelector('.arch-pr-budget');
      const tag = cell.querySelector('.arch-proof');
      if (!kinds || !budget || !tag) return { spec: cell.closest('tr').dataset.spec, parts: false };
      const k = kinds.getBoundingClientRect();
      const b = budget.getBoundingClientRect();
      return {
        spec: cell.closest('tr').dataset.spec,
        parts: true,
        separated: b.top >= k.bottom - 0.5,
        gap: +(b.left - k.right).toFixed(2),
        inset: parseFloat(getComputedStyle(tag).paddingLeft),
        overlap: b.left < k.right && b.top < k.bottom && b.bottom > k.top,
      };
    });
  })()`);
  for (const line of budgetLines) {
    assert.ok(line.parts, `${line.spec}: the Tests cell keeps its kinds and budget`);
    assert.ok(!line.overlap, `${line.spec}: the budget overlaps the tag`);
    assert.ok(line.separated || line.gap >= PROXIMITY_FLOOR * line.inset,
      `${line.spec}: the budget must take its own line or clear ${PROXIMITY_FLOOR}× the tag inset`);
  }
  assert.deepEqual(errors, []);

  await setViewport(390, 844);
  await cdp.send('Page.reload');
  await waitFor(() => evaluate('document.readyState === "complete"'), 10000, 'mobile ready');
  await waitForStyles();
  assert.ok(await evaluate(`[...document.querySelectorAll('tr[data-spec]')].every((row) => {
    const kinds = row.querySelector('.arch-pr-proof-kinds').getBoundingClientRect();
    const budget = row.querySelector('.arch-pr-budget').getBoundingClientRect();
    return budget.top >= kinds.bottom - 0.5;
  })`), 'the budget keeps its own line when the table stacks');
  assert.ok(await evaluate('document.documentElement.scrollWidth <= 390'),
    'the brief never scrolls sideways on a phone');
  assert.equal(await evaluate('document.querySelectorAll("[data-milestone]").length'), 8);

  /* A click on a dead island is a silent no-op: the reveal must be live before
     the probe measures it. */
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'mobile islands');

  const mobile = await evaluate(`new Promise((resolve) => {
    const details = document.querySelector('#roadmap details');
    const summary = details.querySelector('summary');
    const strip = details.closest('tr');
    const row = strip.previousElementSibling;
    const container = row.closest('table').parentElement;
    const panel = details.querySelector('div');
    const before = row.getBoundingClientRect();
    summary.click();
    const read = () => {
      const box = summary.getBoundingClientRect();
      const rowBox = row.getBoundingClientRect();
      const stripBox = strip.getBoundingClientRect();
      const panelBox = panel.getBoundingClientRect();
      resolve({
        spec: row.dataset.spec,
        container: Math.round(container.getBoundingClientRect().width),
        width: Math.round(box.width),
        height: Math.round(box.height),
        stripHeight: Math.round(stripBox.height),
        rendered: panel.checkVisibility({ visibilityProperty: true }),
        gap: Math.round(stripBox.top - rowBox.bottom),
        controlBottom: Math.round(box.bottom),
        panelTop: Math.round(panelBox.top),
        left: Math.round(panelBox.left),
        controlLeft: Math.round(box.left),
        rowLeft: Math.round(rowBox.left),
        panelRight: Math.round(panelBox.right),
        widest: Math.max(...[...panel.querySelectorAll('li')].map((li) => Math.round(li.getBoundingClientRect().right))),
        rowStill: Math.abs(rowBox.height - before.height) <= 1,
        overflow: document.documentElement.scrollWidth <= window.innerWidth,
      });
    };
    let last = -1;
    const start = performance.now();
    const tick = () => {
      const height = details.getBoundingClientRect().height;
      if (Math.abs(height - last) < 0.1 || performance.now() - start > 700) return read();
      last = height;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })`);
  assert.ok(mobile.container <= 700, `the table stacks in its own column (${mobile.container})`);
  assert.equal(mobile.rendered, true, 'the phone reveals the same evidence');
  assert.ok(Math.abs(mobile.gap) <= 1, `the strip shares the card, not a second plate (gap ${mobile.gap})`);
  /* The strip is the card's last block, so its box shares the card's 1 px
     border; the content edge and the summary share it exactly. */
  assert.ok(Math.abs(mobile.left - mobile.rowLeft) <= 1, `the evidence aligns with its row (${mobile.left} vs ${mobile.rowLeft})`);
  assert.ok(Math.abs(mobile.controlLeft - mobile.left) <= 1,
    `the summary aligns with the evidence (${mobile.controlLeft} vs ${mobile.left})`);
  assert.ok(Math.abs(mobile.panelTop - mobile.controlBottom) <= 1,
    `the evidence starts at the summary (${mobile.controlBottom}→${mobile.panelTop})`);
  assert.ok(mobile.widest <= mobile.panelRight + 1, 'every check fits the panel');
  assert.ok(mobile.rowStill, 'opening does not resize the row');
  assert.ok(mobile.width >= 44 && mobile.height >= 44,
    `the claim is a touch target (${mobile.width}×${mobile.height})`);
  assert.ok(mobile.overflow, 'the open evidence never scrolls sideways');
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  const reduced = await evaluate(`(() => {
    const details = document.querySelector('#roadmap details');
    const summary = details.querySelector('summary');
    const motion = getComputedStyle(details, '::details-content');
    const before = Math.round(details.getBoundingClientRect().height);
    summary.click();
    return {
      duration: motion.transitionDuration,
      before,
      after: Math.round(details.getBoundingClientRect().height),
    };
  })()`);
  assert.ok(parseFloat(reduced.duration) < 0.001, 'reduced motion removes the content-slot transition');
  assert.ok(reduced.after < reduced.before, 'reduced motion snaps the content slot shut');
});

/* A pose is not a motion. Two poses can be right while the trip between them
   paints a property instantly. The probe reads the browser's own transitions
   and samples the content slot while it opens, so a snapping disclosure fails. */
test('architecture: the disclosure pose delta rides the reveal timeline', async () => {
  await setViewport(1440, 900);
  await navigate('/architecture/roadmap/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-reduced-motion', value: 'no-preference' },
      { name: 'prefers-color-scheme', value: 'light' },
    ],
  });
  const motion = await evaluate(`(async () => {
    const details = document.querySelector('#roadmap details');
    const summary = details.querySelector('summary');
    const slot = getComputedStyle(details, '::details-content');
    const summaryStyle = getComputedStyle(summary);
    const before = { color: summaryStyle.color, shadow: summaryStyle.boxShadow };
    const closed = details.getBoundingClientRect().height;
    summary.click();
    const animated = new Set();
    await new Promise((frame) => requestAnimationFrame(() => {
      for (const effect of summary.getAnimations()) {
        if (effect.transitionProperty) animated.add(effect.transitionProperty);
      }
      frame();
    }));
    const samples = [];
    await new Promise((resolve) => {
      const start = performance.now();
      const tick = () => {
        samples.push(details.getBoundingClientRect().height);
        if (performance.now() - start > 500) return resolve();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const after = {
      color: getComputedStyle(summary).color,
      shadow: getComputedStyle(summary).boxShadow,
    };
    return {
      closed,
      opened: details.getBoundingClientRect().height,
      samples,
      duration: slot.transitionDuration,
      properties: slot.transitionProperty,
      animated: [...animated],
      before,
      after,
    };
  })()`);
  assert.ok(parseFloat(motion.duration) > 0.1 && motion.properties.includes('block-size'),
    `the content slot rides the motion axis (${motion.properties} ${motion.duration})`);
  assert.ok(motion.opened > motion.closed, 'the open slot holds the evidence');
  assert.ok(motion.samples.some((height) => height > motion.closed + 0.5 && height < motion.opened - 0.5),
    'the content slot paints intermediate frames');
  assert.notEqual(motion.before.color, motion.after.color, 'the open summary changes its ink');
  assert.notEqual(motion.before.shadow, motion.after.shadow, 'the open summary paints its seam');
  assert.ok(motion.animated.includes('color') && motion.animated.includes('box-shadow'),
    `the summary deltas ride their timeline (${motion.animated.join(', ')})`);
});

/* Without scripting the native disclosure is still the reader's control: every
   strip ships closed, the summary opens its own evidence, and no controller is
   needed to answer a click. */
test('architecture: the checks stay readable without scripting', async () => {
  await setViewport(1440, 900);
  await navigate('/architecture/roadmap/', { scripts: false });
  const closed = await evaluate(`(() => {
    const details = [...document.querySelectorAll('#roadmap details')];
    const panels = details.map((entry) => entry.querySelector('div'));
    return {
      details: details.length,
      summaries: details.filter((entry) => entry.querySelector(':scope > summary')).length,
      open: details.filter((entry) => entry.open).length,
      rendered: panels.filter((panel) => panel?.checkVisibility({ visibilityProperty: true })).length,
      controls: document.querySelectorAll('[data-table-toggle]').length,
    };
  })()`);
  assert.equal(closed.details, 44, 'every PR ships its evidence');
  assert.equal(closed.summaries, 44, 'every strip offers the native summary');
  assert.equal(closed.open, 0, 'no strip ships open');
  assert.equal(closed.rendered, 0, 'a closed strip hides its evidence');
  assert.equal(closed.controls, 0, 'no page controller hook is needed');

  const opened = await evaluate(`(() => {
    const details = document.querySelector('#roadmap details');
    const summary = details.querySelector('summary');
    const panel = details.querySelector('div');
    summary.focus();
    summary.click();
    return {
      open: details.open,
      rendered: panel.checkVisibility({ visibilityProperty: true }),
      text: panel.innerText,
      focused: document.activeElement === summary,
    };
  })()`);
  assert.equal(opened.open, true, 'the native summary opens the evidence');
  assert.equal(opened.rendered, true, 'the opened evidence is readable');
  assert.ok(opened.focused, 'the summary keeps focus');
  assert.ok(opened.text.includes(SPEC_BY_ID.get('A1').checks[0].replaceAll('`', '')),
    'the evidence reads without scripting');
});

/* A table is a table on a wide screen and a stack of named cards on a phone.
   The header stays in the accessibility tree; the column name paints on each
   cell, so the stacked card never loses the column meaning. */
test('architecture: tables keep their column names when they stack', async () => {
  const readTable = () => evaluate(`(() => {
    const table = document.querySelector('table[aria-label="Forces and trade-offs"]');
    const head = table.querySelector('thead');
    const cell = table.querySelector('tbody td');
    const row = table.querySelector('tbody tr');
    return {
      headDisplay: getComputedStyle(head).display,
      headPosition: getComputedStyle(head).position,
      label: getComputedStyle(cell, '::before').content,
      rowRadius: getComputedStyle(row).borderRadius,
      radiusMd: getComputedStyle(document.documentElement).getPropertyValue('--radius-md').trim(),
      overflow: document.documentElement.scrollWidth <= window.innerWidth,
    };
  })()`);

  await setViewport(1440, 900);
  await navigate('/architecture/');
  const wide = await readTable();
  assert.equal(wide.headDisplay, 'table-header-group', 'the header row paints on a wide screen');
  assert.equal(wide.label, 'none', 'a wide cell needs no repeated column name');
  assert.deepEqual(errors, []);

  await setViewport(390, 844);
  await cdp.send('Page.reload');
  await waitFor(() => evaluate('document.readyState === "complete"'), 10000, 'mobile ready');
  await waitForStyles();
  const narrow = await readTable();
  assert.equal(narrow.headPosition, 'absolute', 'the header is clipped, not removed');
  assert.match(narrow.label, /Tension/, 'the cell carries its column name');
  assert.equal(narrow.rowRadius, narrow.radiusMd, 'a stacked row takes the plate radius');
  assert.ok(narrow.overflow, 'the table never scrolls sideways on a phone');
  assert.deepEqual(errors, []);
});

/* An open disclosure is one object: the summary row and its table share the
   root boundary. The table brings its own rhythm but no second surface, so no
   nested well can appear. */
test('architecture: a disclosure owns the table it reveals', async () => {
  const readPair = () => evaluate(`(() => {
    const table = document.querySelector('table[aria-label="Rejected alternatives"]');
    const root = table.parentElement;
    const row = table.querySelector('tbody tr');
    return {
      boundary: table.closest('.surface-well')?.tagName,
      rowHeight: Math.round(table.closest('details').querySelector('summary').getBoundingClientRect().height),
      rootBorder: getComputedStyle(root).borderTopWidth,
      rootRadius: getComputedStyle(root).borderRadius,
      rowRadius: getComputedStyle(row).borderRadius,
      radiusMd: getComputedStyle(document.documentElement).getPropertyValue('--radius-md').trim(),
    };
  })()`);

  await setViewport(1440, 900);
  await navigate('/architecture/');
  const wide = await readPair();
  assert.equal(wide.boundary, 'DETAILS', 'the disclosure root is the only surface');
  assert.ok(wide.rowHeight >= 44, `the summary row is a touch target (${wide.rowHeight}px)`);
  assert.equal(wide.rootBorder, '0px', 'the table adds no second border');
  assert.equal(wide.rootRadius, '0px', 'the table adds no second radius');

  await setViewport(390, 844);
  await cdp.send('Page.reload');
  await waitFor(() => evaluate('document.readyState === "complete"'), 10000, 'mobile ready');
  await waitForStyles();
  const narrow = await readPair();
  assert.equal(narrow.rowRadius, narrow.radiusMd, 'a stacked row still takes the plate radius');
  assert.deepEqual(errors, []);
});

/* A row glyph belongs to the row, not to the label's first line: in a tall row
   the glyph and its label centre together. On a wide screen the glyph also
   centres in its column, so its left and right space match. */
test('architecture: a row glyph centres on its row and column', async () => {
  const readGlyphs = () => evaluate(`(() => {
    document.querySelectorAll('details').forEach((details) => { details.open = true; });
    const box = (el) => {
      const b = el.getBoundingClientRect();
      return { cy: b.top + b.height / 2, l: b.left, r: b.right, h: b.height };
    };
    return [...document.querySelectorAll('th > .arch-rule')].map((span) => {
      const th = span.closest('th');
      return {
        label: th.textContent.trim().slice(0, 28),
        cell: box(th),
        glyph: box(span.querySelector('svg')),
        text: box(span.lastElementChild),
      };
    });
  })()`);

  const check = (glyphs, at, balanced, expected) => {
    assert.equal(glyphs.length, expected, `${at}: every decorated row carries a glyph`);
    assert.ok(glyphs.some(({ cell }) => cell.h > 60), `${at}: tall rows exist`);
    for (const { label, cell, glyph, text } of glyphs) {
      const off = Math.abs(cell.cy - glyph.cy).toFixed(1);
      assert.ok(off <= 1, `${at}: "${label}" glyph is ${off}px off the row centre`);
      if (!balanced) continue;
      const left = glyph.l - cell.l;
      const right = text.l - glyph.r;
      assert.ok(Math.abs(left - right) <= 1,
        `${at}: "${label}" glyph has ${left.toFixed(0)}px left and ${right.toFixed(0)}px right`);
    }
  };

  await setViewport(1440, 900);
  await navigate('/architecture/');
  await waitForStyles();
  check(await readGlyphs(), 'wide proposal', true, 66);
  await navigate('/architecture/roadmap/');
  await waitForStyles();
  check(await readGlyphs(), 'wide roadmap', true, 44);

  await setViewport(390, 844);
  await cdp.send('Page.reload');
  await waitFor(() => evaluate('document.readyState === "complete"'), 10000, 'mobile ready');
  await waitForStyles();
  check(await readGlyphs(), 'narrow roadmap', false, 44);
  assert.deepEqual(errors, []);
});

/* Computed `border-radius` reports a zero length as `0px`; percentages stay
   as written. The map comes from the preset, not from a second shape list. */
const RAIL_SHAPES = Object.fromEntries(
  Object.entries(RADIUS_STYLES).map(([key, preset]) => [key, preset.dot === '0' ? '0px' : preset.dot])
);

const readRail = () => evaluate(`(() => {
    const root = document.querySelector('.arch-flow');
    const rail = root.firstElementChild;
    const line = rail.firstElementChild;
    const markers = [...rail.children].slice(1);
    const items = [...root.querySelectorAll('ol > li')];
    const box = (el) => {
      const b = el.getBoundingClientRect();
      return { left: b.left, top: b.top, width: b.width, height: b.height,
               cx: b.left + b.width / 2, cy: b.top + b.height / 2 };
    };
    return {
      line: box(line),
      rows: items.map((item, index) => {
        const body = item.lastElementChild;
        const style = getComputedStyle(body);
        const bodyBox = box(body);
        const marker = markers[index];
        return {
          marker: { ...box(marker), radius: getComputedStyle(marker).borderRadius },
          body: bodyBox,
          firstLine: bodyBox.top + parseFloat(style.lineHeight) / 2,
        };
      }),
    };
  })()`);

function assertRailGeometry(rail, at) {
  assert.equal(rail.rows.length, 12, `${at}: twelve rows`);
  const bodyLeft = rail.rows[0].body.left;
  for (const [index, row] of rail.rows.entries()) {
    const n = index + 1;
    assert.ok(Math.abs(row.marker.cx - rail.line.cx) <= 0.5,
      `${at}: marker ${n} is on the line (${row.marker.cx} vs ${rail.line.cx})`);
    assert.ok(Math.abs(row.marker.cy - row.firstLine) <= 1,
      `${at}: marker ${n} is on its first line (${row.marker.cy} vs ${row.firstLine})`);
    assert.ok(Math.abs(row.body.left - bodyLeft) <= 0.5,
      `${at}: row ${n} starts on the text track (${row.body.left} vs ${bodyLeft})`);
    assert.ok(Math.abs(row.marker.width - row.marker.height) <= 0.5,
      `${at}: marker ${n} is square`);
  }
}

/* The rail is a layout contract, not a look: every marker shares the line's
   axis and its row's first text line, and every body starts on one track. */
test('architecture: the runtime rail keeps markers on the line and the text rows', async () => {
  await setViewport(1440, 900);
  await navigate('/architecture/');
  assertRailGeometry(await readRail(), '1440px');

  await setViewport(390, 844);
  await cdp.send('Page.reload');
  await waitFor(() => evaluate('document.readyState === "complete"'), 10000, 'mobile ready');
  await waitForStyles();
  assertRailGeometry(await readRail(), '390px');
  assert.deepEqual(errors, []);
});

/* The marker shape is a preset token, not artwork: switching the stored corner
   style must reshape every dot without moving it off the line. */
test('architecture: the rail marker takes the corner preset shape', async () => {
  await setViewport(1440, 900);
  for (const [radius, shape] of Object.entries(RAIL_SHAPES)) {
    await navigate('/');
    await evaluate(`localStorage.setItem('merlin-brand', ${JSON.stringify(writeBrand({ ...DEFAULT_BRAND, radius }))})`);
    errors = [];
    const loaded = new Promise((resolve) => cdp.on('Page.loadEventFired', resolve));
    await cdp.send('Page.navigate', { url: baseUrl + '/architecture/' });
    await loaded;
    await waitFor(() => evaluate('document.readyState === "complete"'), 10000, `${radius} ready`);
    await waitForStyles();
    const rail = await readRail();
    assertRailGeometry(rail, `${radius} preset`);
    for (const row of rail.rows) {
      assert.equal(row.marker.radius, shape, `${radius}: marker shape`);
    }
    assert.deepEqual(errors, []);
  }
  await navigate('/');
});

/* The brand is one store, not a per-page skin. A choice made on the kit must
   paint the document pages before their own content is read. */
test('brand: a stored kit paints the architecture page', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  const brand = {
    ...DEFAULT_BRAND,
    primaryHue: 135,
    accentHue: 330,
    families: { preset: 'geist' },
    iconKit: 'lucide',
    radius: 'round',
  };
  const theme = computeTheme(toThemeConfig(brand)).semanticLight;
  const toRgb = (hex) => `rgb(${hex.match(/[0-9a-f]{2}/gi).map((part) => parseInt(part, 16)).join(', ')})`;
  const expected = toRgb(theme['--color-primary']);
  const expectedBg = toRgb(theme['--surface-1']);
  await evaluate(`localStorage.setItem('merlin-brand', ${JSON.stringify(writeBrand(brand))})`);
  /* This test navigates with the stored brand in place, so it cannot use the
     helper that clears localStorage between routes. */
  const go = async (pathName) => {
    errors = [];
    const loaded = new Promise((resolve) => cdp.on('Page.loadEventFired', resolve));
    await cdp.send('Page.navigate', { url: baseUrl + pathName });
    await loaded;
    await waitFor(() => evaluate('document.readyState === "complete"'), 10000, `${pathName} ready`);
    await waitForStyles();
  };
  await go('/architecture/');
  await waitForStyles();
  await waitFor(() => evaluate('document.documentElement.dataset.iconKit === "lucide"'), 3000, 'stored kit');
  await waitFor(
    () => evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() === ${JSON.stringify(expected)}`),
    3000,
    'stored hue'
  );
  assert.equal(await evaluate('getComputedStyle(document.documentElement).getPropertyValue("--radius-xl").trim()'), '28px');
  const scale = RADIUS_STYLES[brand.radius].scale;
  /* Surfaces ease to the preset radius after the brand sheet lands. Read the
     settled value, not the first frame of the transition. */
  const settle = async (expression, expected) => {
    await waitFor(
      async () => (await evaluate(`getComputedStyle(${expression}).borderRadius`)) === expected,
      3000,
      `settled radius for ${expression}`,
    );
    assert.equal(await evaluate(`getComputedStyle(${expression}).borderRadius`), expected);
  };

  await go('/architecture/roadmap/');
  await settle("document.querySelector('#agreement .arch-budget')", scale.lg);
  await settle("document.querySelector('#agreement .arch-anatomy')", scale.lg);
  await go('/architecture/');
  await settle("document.querySelector('table[aria-label=\"Forces and trade-offs\"]').closest('.surface-well')", scale.lg);
  await settle("document.querySelector('#considerations details')", scale.lg);
  await settle("document.querySelector('#considerations summary')", '0px');
  assert.equal(
    await evaluate(`document.querySelector('table[aria-label="Rejected alternatives"]').closest('.surface-well')?.tagName`),
    'DETAILS',
    'a table inside a disclosure shares the disclosure boundary'
  );
  assert.match(await evaluate('getComputedStyle(document.body).fontFamily'), /^Geist/);
  await waitFor(
    () => evaluate(`getComputedStyle(document.body).backgroundColor === ${JSON.stringify(expectedBg)}`),
    3000,
    'stored page colour'
  );
  assert.deepEqual(errors, []);
});

test('no JS: every route keeps its content', async () => {
  await navigate('/', { scripts: false });
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Build collaborative agent experiences.');
  assert.equal(await evaluate('document.querySelectorAll("main > section").length'), 3);
  assert.equal(await evaluate('document.querySelectorAll("#kit [data-preset]").length'), 4,
    'the kit renders its colour choices without JS');
  assert.equal(await evaluate('document.querySelectorAll("#kit [data-kit-tab]").length'), 3,
    'the kit renders its phone tabs without JS');
  assert.equal(await evaluate('document.querySelector("#kit .kit-ds")?.getAttribute("href")'), '/design-system/',
    'the kit keeps the design-system door without JS');
  assert.equal(await evaluate('document.querySelector(".brand-trigger") !== null'), false,
    'the nav studio is gone');
  assert.equal(await evaluate('document.querySelector("#brand-panel") !== null'), false,
    'no popover survives');
  await navigate('/architecture/', { scripts: false });
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'One boundary. Every model.');
  assert.equal(await evaluate('document.querySelectorAll("[data-spec]").length'), 0);
  await navigate('/architecture/roadmap/', { scripts: false });
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Every milestone, one green build.');
  assert.equal(await evaluate('document.querySelectorAll("[data-milestone]").length'), 8);
  assert.equal(await evaluate('document.querySelectorAll("[data-spec]").length'), 44);
  await navigate('/design-system/', { scripts: false });
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'A design system agents can change safely.');
  assert.equal(await evaluate('document.querySelectorAll(".ds-tier-card").length'), 3);
  await navigate('/design-system/components/', { scripts: false });
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Every piece, one level at a time.');
  assert.equal(await evaluate('document.querySelectorAll(".ds-catalog-card").length'), CATALOG_COUNT);
  const blocks = TIERS.find((tier) => tier.id === 'blocks');
  await navigate('/design-system/components/blocks/', { scripts: false });
  assert.equal(await evaluate('document.querySelector("h1").textContent'), blocks.label);
  assert.equal(await evaluate('document.querySelectorAll(".ds-catalog-card").length'), TIER_COUNT(blocks.id));
  await navigate('/design-system/reference/', { scripts: false });
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'The sheet, unfolded.');
  assert.equal(await evaluate('document.querySelectorAll(".ds-domain-card").length'), 6);
  await navigate('/design-system/reference/values/', { scripts: false });
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Values');
  assert.ok(await evaluate('document.querySelectorAll("main table").length >= 4'),
    'the reference renders its tables without JS');
  await navigate('/design-system/components/button/', { scripts: false });
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Button');
  assert.ok(await evaluate('document.querySelectorAll("#props table").length >= 1'),
    'the contract renders without JS');
  await navigate('/docs/', { scripts: false });
  assert.equal(await evaluate('document.querySelector("h1").textContent'), 'Two documents, one discipline.');
  assert.equal(await evaluate('document.querySelectorAll(".docs-card").length'), 2);
});

test('built HTML: local assets exist and no undefined/NaN leaked', { skip: DIST_ONLY }, () => {
  for (const route of routes) {
    if (route.ssr === false) continue;
    const file = route.out;
    const html = fs.readFileSync(path.join(DIST, file), 'utf8');
    /* Symbols in code spans are data, not leaked values. */
    const text = html.replace(/<code>[^<]*<\/code>/g, '');
    assert.ok(!text.includes('undefined'), `${file}: undefined in HTML`);
    assert.ok(!text.includes('NaN'), `${file}: NaN in HTML`);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, /<link rel="stylesheet"[^>]*href="\/assets\/[^"]+\.css"/, `${file}: no stylesheet in head`);
    for (const [, url] of html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)) {
      assert.ok(fs.existsSync(path.join(DIST, url)), `${file}: missing ${url}`);
    }
  }
  const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /https:\/\/agentmerlin\.ai\//);
  assert.match(sitemap, /https:\/\/agentmerlin\.ai\/architecture\//);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/docs\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/blocks\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/structures\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/compositions\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/reference\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/architecture\/roadmap\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/button\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/reference\/values\/<\/loc>/);
});

test('component CSS: every scoped class on the design-system pages has a rule', { skip: DIST_ONLY }, () => {
  const css = fs
    .readdirSync(path.join(DIST, 'assets'))
    .filter((name) => name.endsWith('.css'))
    .map((name) => fs.readFileSync(path.join(DIST, 'assets', name), 'utf8'))
    .join('\n');
  for (const file of ['design-system/index.html', 'design-system/components/button/index.html',
    'design-system/reference/values/index.html']) {
    const html = fs.readFileSync(path.join(DIST, file), 'utf8');
    const classes = new Set([...html.matchAll(/(_[a-z]+_[a-z0-9]+_\d+)/g)].map(([, name]) => name));
    assert.ok(classes.size > 0, `${file}: expected component classes, got ${classes.size}`);
    for (const name of classes) assert.ok(css.includes(name), `${file}: missing CSS for .${name}`);
  }
});

/* The model is a build-time fact source. A page that imports it into the
   client graph ships every token value twice; the marker is unique. */
test('bundle: the documentation model stays server-only', { skip: DIST_ONLY }, () => {
  const code = fs
    .readdirSync(path.join(DIST, 'assets'))
    .filter((name) => name.endsWith('.js'))
    .map((name) => fs.readFileSync(path.join(DIST, 'assets', name), 'utf8'))
    .join('\n');
  assert.ok(!code.includes('schemaVersion'), 'the docs model leaked into a client bundle');
});

/* The ending is one panel by contract: the deck snaps on panel tops, so a
   taller ending would hide its own caveat. The working copy, the claim, the
   three doors and the stage note are the last things the reader sees, so they
   are the last things to fit — at every guarded size. */
test('ending: one panel holds the shape, the claim and the doors', async () => {
  await navigate('/');
  await waitFor(() => evaluate('document.querySelectorAll(".pager-row").length === 9'), 5000, 'contents');
  await evaluate(`document.querySelector('#tailor').scrollIntoView({ behavior: 'instant', block: 'start' })`);
  await waitFor(() => evaluate(`document.querySelector('.pager-now').textContent === 'Tailor'`), 4000,
    'the deck ends on Tailor');

  const readEnding = () => evaluate(`(() => {
    const panel = document.querySelector('#tailor');
    const body = panel.querySelector('.wrap');
    const note = panel.querySelector('.end-note');
    const bounds = panel.getBoundingClientRect();
    const noteBox = note.getBoundingClientRect();
    const block = panel.querySelector('.eyebrow').getBoundingClientRect().top;
    const foot = panel.querySelector('.end-grid').getBoundingClientRect().bottom;
    const style = getComputedStyle(panel);
    return {
      overflow: panel.scrollHeight - panel.clientHeight,
      bodyOverflow: body.scrollHeight - body.clientHeight,
      startsInside: body.getBoundingClientRect().top >= bounds.top - 0.5,
      noteInside: noteBox.bottom <= bounds.bottom + 0.5 && noteBox.right <= bounds.right + 0.5 && noteBox.left >= bounds.left - 0.5,
      /* The ending centres as one block: the free space is what keeps the
         headline and the doors on the same screen without touching an edge. */
      slack: Math.round(bounds.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - (foot - block)),
      rows: panel.querySelectorAll('.repo-row').length,
      labels: [...panel.querySelectorAll('.end-doors a')].map((a) => a.textContent.trim()),
      hrefs: [...panel.querySelectorAll('.end-doors a')].map((a) => a.getAttribute('href')),
      icons: [...panel.querySelectorAll('.end-doors a')].map((a) => {
        const use = [...a.querySelectorAll('use')].find((node) => getComputedStyle(node).display !== 'none');
        const box = use?.getBBox();
        return box ? Math.round(box.width * box.height) : 0;
      }),
      opens: [...panel.querySelectorAll('a[target="_blank"]')].every((a) => a.rel.includes('noopener')),
      text: panel.textContent
    };
  })()`);

  const ending = await readEnding();
  assert.equal(ending.rows, 7, 'the working copy keeps its seven files');
  assert.match(ending.text, /Yours to break\./, 'the ending names the handover');
  assert.match(ending.text, /pre-alpha and under active development/, 'the stage sets the expectation');
  assert.match(ending.text, /come over to GitHub and lend a hand/, 'the ending asks for help');
  assert.deepEqual(ending.labels, ['Star on GitHub', 'Fork it'], 'two doors, one per action');
  assert.equal(new Set(ending.hrefs).size, 2, 'each door leads somewhere different');
  assert.match(ending.hrefs[0], /agentmerlinai\/merlin$/, 'star opens the project');
  assert.match(ending.hrefs[1], /agentmerlinai\/merlin\/fork$/, 'fork opens the fork flow');
  assert.ok(ending.icons.every((area) => area > 0), 'both doors paint their mark');
  assert.ok(ending.opens, 'every door opens safely');
  assert.match(ending.text, /Merlin is a research project by the GoatDB team/, 'the association is prose');
  /* The one outbound link outside the doors: the team's own site. */
  const team = await evaluate(`(() => {
    const a = document.querySelector('#tailor .end-link');
    return a && { href: a.getAttribute('href'), rel: a.getAttribute('rel'), text: a.textContent };
  })()`);
  assert.equal(team?.href, 'https://goatdb.dev', 'the team link opens the GoatDB site');
  assert.ok(team?.rel.includes('noopener'), 'the team link opens safely');
  assert.match(team?.text ?? '', /GoatDB/, 'the link names the team');

  /* A fit with no room left is not a fit: a font or a copy tweak would push
     the caveat off the panel. Every guarded size keeps a visible margin. */
  for (const [width, height] of [[1440, 900], [1280, 800], [1024, 680], [768, 1024], [390, 844]]) {
    await setViewport(width, height);
    await evaluate(`document.querySelector('#tailor').scrollIntoView({ behavior: 'instant', block: 'start' })`);
    await delay(300);
    const at = await readEnding();
    assert.equal(at.overflow, 0, `${width}x${height}: the ending never grows its panel`);
    assert.equal(at.bodyOverflow, 0, `${width}x${height}: the ending never scrolls`);
    assert.ok(at.startsInside, `${width}x${height}: the ending starts inside its panel`);
    assert.ok(at.noteInside, `${width}x${height}: the note stays inside the panel`);
    assert.ok(at.slack >= 16, `${width}x${height}: the ending keeps room to breathe (${at.slack}px)`);
  }
  await setViewport(1280, 900);
});

/* The gutter is a working copy, so it must read as one: empty while the deck
   is elsewhere, then one row at a time — the line draws, the letter is stamped
   after it, the line clears — and the letters stay. Sampled during the fill,
   because the order is the contract and a screenshot cannot state it. */
const readGutter = () => evaluate(`(() => {
  const scale = (value) => {
    const m = /matrix\\(([-0-9.]+)/.exec(value);
    return m ? Number(m[1]) : 1;
  };
  const rows = [...document.querySelectorAll('#tailor .repo-row')];
  return {
    panel: document.documentElement.dataset.panel ?? null,
    marks: rows.map((row) => Number(getComputedStyle(row.querySelector('.repo-mark')).opacity)),
    rules: rows.map((row) => {
      const line = getComputedStyle(row.querySelector('.note'), '::after');
      return { opacity: Number(line.opacity), drawn: scale(line.transform) };
    })
  };
})()`);

const lineComplete = (rule) => rule.opacity > 0.99 && rule.drawn > 0.99;
const settled = (at) => at.marks.every((mark) => mark > 0.99) && at.rules.every((rule) => rule.opacity === 0);

test('ending: the gutter fills only while the reader rests on the ending', async () => {
  await setViewport(1280, 900);
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });
  await navigate('/');
  await waitFor(() => evaluate('document.querySelectorAll(".repo-row").length === 7'), 5000, 'the working copy');

  /* The deck opens on the intro: the gutter must not have begun. */
  const away = await readGutter();
  assert.notEqual(away.panel, 'tailor', 'the deck does not rest on the ending yet');
  assert.deepEqual(away.marks, [0, 0, 0, 0, 0, 0, 0], 'no status marks before the reader arrives');
  assert.ok(away.rules.every((rule) => rule.opacity === 0), 'no changed lines before the reader arrives');

  await evaluate(`document.querySelector('#tailor').scrollIntoView({ behavior: 'instant', block: 'start' })`);
  await waitFor(() => evaluate(`document.documentElement.dataset.panel === 'tailor'`), 5000,
    'the deck rests on the ending');

  const samples = [];
  const deadline = Date.now() + 12000;
  let at = await readGutter();
  while (Date.now() < deadline && !settled(at)) {
    samples.push(at);
    await delay(120);
    at = await readGutter();
  }
  assert.ok(settled(at), 'the tree fills without the reader scrolling');
  samples.push(at);

  /* The order is the contract, and a sample cannot be re-taken: the index of
     the first sample where a row's line reaches full width must not come after
     the index where its letter appears. */
  const firstStamp = [];
  const firstComplete = [];
  samples.forEach((sample, index) => sample.marks.forEach((mark, row) => {
    if (mark > 0 && firstStamp[row] === undefined) firstStamp[row] = index;
    if (lineComplete(sample.rules[row]) && firstComplete[row] === undefined) firstComplete[row] = index;
  }));
  firstStamp.forEach((stamp, row) => {
    assert.ok(stamp !== undefined, `row ${row}: the cascade reaches every row`);
    assert.ok(firstComplete[row] !== undefined, `row ${row}: the line is drawn, not skipped`);
    assert.ok(stamp >= firstComplete[row], `row ${row}: the letter waits for the full line`);
  });
  /* One row at a time, in list order: the first is stamped while the last waits. */
  assert.ok(samples.some((sample) => sample.marks[0] > 0.99 && sample.marks[6] === 0),
    'the cascade fills the tree one row at a time');

  /* The conclusion holds: the letters stay, the edits are gone. */
  await delay(1400);
  const held = await readGutter();
  assert.deepEqual(held.marks, [1, 1, 1, 1, 1, 1, 1], 'the working copy stays marked');
  assert.ok(held.rules.every((rule) => rule.opacity === 0), 'the changed lines clear');
});

/* A still page reads the conclusion: the working copy with its status marks,
   and no edit left in flight. One pose, whether motion is off or the deck is
   not there to start the cascade. */
test('ending: a still page shows the finished working copy', async () => {
  await setViewport(1280, 900);
  await navigate('/');
  await waitFor(() => evaluate('document.querySelectorAll(".repo-row").length === 7'), 5000, 'the working copy');
  const at = await readGutter();
  assert.ok(at.panel !== 'tailor', 'the deck still rests on the intro');
  assert.deepEqual(at.marks, [1, 1, 1, 1, 1, 1, 1], 'every status mark is in place');
  assert.ok(at.rules.every((rule) => rule.opacity === 0), 'no edit is left in flight');
});

/* ── Type conformance ──────────────────────────────────────────────────────
   The rendered proof of the sheet law in tests/components.test.mjs. A pack
   declares a role; the component must paint exactly that role, in every
   ancestor context. These read public DOM state only: no screenshots, no
   per-component hand-written expectations, so a new component joins by
   existing and a new pack joins by being in PACK_KEYS. */

/* A load that leaves page scripting on. `navigate()` parses with scripting
   disabled for the first-paint gate, and a document parsed that way ignores
   author CSS added after parse — the probe below would be inert. */
async function goto(pathName) {
  await cdp.send('Storage.clearDataForOrigin', { origin: baseUrl, storageTypes: 'local_storage' });
  errors = [];
  const loaded = new Promise((resolve) => cdp.on('Page.loadEventFired', resolve));
  await cdp.send('Page.navigate', { url: baseUrl + pathName });
  await loaded;
  await waitFor(() => evaluate('document.readyState === "complete"'), 10000, `${pathName} ready`);
  await waitForStyles();
}

const TIER_PATHS = [
  '/design-system/components/button/',
  '/design-system/components/card/',
  '/design-system/components/agent-card/',
];

/* A box that paints text: it has a direct text node, and it is either a kit
   class (CSS Modules names start with `_`) or a bare element inside one. The
   component root is not sampled when it only arranges children — its text
   leaves are, which is where a lost leading shows. */
/* One round trip: read, apply the hostile sheet, read again, drop it. A
   separate evaluate per step is not atomic — the page can re-render between
   CDP calls, and a re-render silently erases the experiment. */
const READ_BOXES = `() => {
  const kit = (el) => [...el.classList].some((name) => name.startsWith('_'));
  const insideKit = (el) => {
    for (let node = el.parentElement; node; node = node.parentElement) if (kit(node)) return true;
    return false;
  };
  const paintsText = (el) => [...el.childNodes]
    .some((node) => node.nodeType === 3 && node.textContent.trim().length > 0);
  return [...document.querySelectorAll('.ds-demo [class], .ds-demo td, .ds-demo th, .ds-demo li')]
    .filter((el) => paintsText(el) && (kit(el) || (!el.classList.length && insideKit(el))))
    .map((el) => {
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return {
        cls: [...el.classList].filter((name) => name.startsWith('_')).join(' ') || el.tagName.toLowerCase(),
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        fontWeight: cs.fontWeight,
        fontFamily: cs.fontFamily,
        height: Math.round(box.height * 100) / 100,
      };
    });
}`;

const READ_BOXES_EXPR = `(${READ_BOXES})()`;

/* The rendered proof of the sheet law: every box that paints text must resolve
   a leading the theme declares. An inherited page leading (the page uses 1.65,
   no role does) therefore fails, which is the defect that shipped. */
const ROLE_NAMES = ['display', 'title', 'heading', 'subhead', 'lede', 'body', 'control', 'label', 'caption', 'meta'];
const COMPONENT_LEADINGS = ['--code-leading', '--definition-metric-leading', '--disclosure-leading'];

const READ_LEADINGS = `(() => {
  const root = getComputedStyle(document.documentElement);
  return ${JSON.stringify(ROLE_NAMES)}.map((role) => parseFloat(root.getPropertyValue('--font-leading-' + role)))
    .concat(${JSON.stringify(COMPONENT_LEADINGS)}.map((name) => parseFloat(root.getPropertyValue(name))))
    .filter(Number.isFinite);
})()`;

test('type: no component box rides the page leading', async () => {
  await setViewport(1440, 900);
  for (const pathName of TIER_PATHS) {
    await goto(pathName);
    await waitFor(() => evaluate('document.querySelectorAll(".ds-demo").length > 0'), 5000, `${pathName} specimens`);
    /* The line box is font-metric dependent: measure only after the faces
       land, or the strut of the fallback is read as a defect. */
    await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, `${pathName} fonts`);
    const declared = await evaluate(READ_LEADINGS);
    assert.ok(declared.length > ROLE_NAMES.length, `${pathName}: the component leadings resolve`);
    const boxes = await evaluate(`(${READ_BOXES})()`);
    assert.ok(boxes.length > 0, `${pathName}: the specimens paint text`);
    const offRole = boxes.filter((box) => {
      const ratio = parseFloat(box.lineHeight) / parseFloat(box.fontSize);
      return !declared.some((value) => Math.abs(ratio - value) < 0.01);
    });
    assert.deepEqual(offRole.slice(0, 5), [],
      `${pathName}: a text box does not read a declared leading (${offRole.length} of ${boxes.length})`);
  }
});

/* The component contract owns the size→role map; the rendered proof reads it.
   `lg` and `md` share the control role, so the CTA grows its box, not its type.
   The assertion fails if a pack's declared leading is never read (the defect
   that shipped: control 1.5, read zero times). */
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/ui/kit-manifest.json'), 'utf8'));
const CONTROL_ROLES = MANIFEST.components.find((component) => component.name === 'Button')
  .contract.typography.sizes;

const READ_CONTROLS = `(() => {
  const sizeOf = (el) => Object.keys(${JSON.stringify(CONTROL_ROLES)})
    .find((key) => [...el.classList].some((name) => name.startsWith('_' + key + '_')));
  const variantOf = (el) => ['action', 'outline', 'ghost', 'danger']
    .find((key) => [...el.classList].some((name) => name.startsWith('_' + key + '_')));
  return [...document.querySelectorAll('.ds-demo button, .ds-demo a')]
    .filter((el) => [...el.classList].some((name) => name.startsWith('_root_')))
    .map((el) => {
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return {
        label: el.textContent.trim(),
        size: sizeOf(el) ?? null,
        variant: variantOf(el) ?? null,
        fontSize: parseFloat(cs.fontSize),
        lineHeight: parseFloat(cs.lineHeight),
        padTop: parseFloat(cs.paddingTop),
        padBottom: parseFloat(cs.paddingBottom),
        borderTop: parseFloat(cs.borderTopWidth),
        borderBottom: parseFloat(cs.borderBottomWidth),
        bg: cs.backgroundColor,
        ink: cs.color,
        radius: cs.borderTopLeftRadius,
        height: Math.round(box.height * 100) / 100,
      };
    });
})()`;

const READ_ROLE_LEADINGS = `(() => {
  const root = getComputedStyle(document.documentElement);
  return Object.fromEntries(${JSON.stringify(Object.values(CONTROL_ROLES))}
    .map((role) => [role, parseFloat(root.getPropertyValue('--font-leading-' + role))]));
})()`;

/* The action name is the page contract. Resolve each token through a probe, so
   the comparison uses the browser's own colour and length syntax. */
const READ_ACTION = `(() => {
  const probe = (property, token) => {
    const el = document.createElement('span');
    el.style[property] = 'var(' + token + ')';
    document.body.append(el);
    const value = getComputedStyle(el)[property];
    el.remove();
    return value;
  };
  return {
    fill: probe('color', '--color-action'),
    ink: probe('color', '--on-action'),
    radius: probe('borderRadius', '--control-radius'),
  };
})()`;

/* One navigation per pack: the store's record is the only writer, so the boot
   sheet is what paints, exactly as a reader's returning visit does. */
async function gotoApplied(pathName, brand) {
  await cdp.send('Storage.clearDataForOrigin', { origin: baseUrl, storageTypes: 'local_storage' });
  const css = generateCSS(toThemeConfig(brand));
  await evaluate(`localStorage.setItem('merlin-brand', ${JSON.stringify(writeBrand(brand, css))})`);
  errors = [];
  const loaded = new Promise((resolve) => cdp.on('Page.loadEventFired', resolve));
  await cdp.send('Page.navigate', { url: baseUrl + pathName });
  await loaded;
  await waitFor(() => evaluate('document.readyState === "complete"'), 10000, `${brand.pack} ready`);
  await waitForStyles();
  await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, `${brand.pack} fonts`);
  await waitFor(
    () => evaluate(`document.documentElement.getAttribute('data-brand') === ${JSON.stringify(brand.pack)}`),
    3000,
    `${brand.pack} boot sheet`
  );
  /* The boot sheet swaps the pack after first paint, so a colour transition is
     still running. Finish every finite animation before a test reads a colour. */
  await evaluate(`(() => {
    for (const animation of document.getAnimations()) {
      try { animation.finish(); } catch { /* an infinite loop has no end */ }
    }
  })()`);
}

test('grid: stored and live layouts replace every default breakpoint and span', async () => {
  const layout = {
    columns: 4, breakpoints: { sm: '300px', md: '50rem', lg: '900px' }, stackBelow: 'sm',
    responsive: { md: { columns: 8, gutter: '60px' }, lg: { columns: 16, gutter: '80px' } },
  };
  await setViewport(600, 900);
  await goto('/design-system/');
  await gotoApplied('/design-system/', { pack: DEFAULT_BRAND.pack, layout });
  await evaluate(`document.body.insertAdjacentHTML('beforeend', '<div class="wrap" id="wrap-probe"></div><div class="grid" id="grid-probe"><div class="grid-span-13"></div></div>')`);
  const readGrid = () => evaluate(`(() => {
    const grid = document.querySelector('#grid-probe');
    return [Number(getComputedStyle(grid).getPropertyValue('--grid-columns')),
      getComputedStyle(grid.firstElementChild).gridColumn,
      getComputedStyle(document.documentElement).getPropertyValue('--layout-gutter').trim(),
      document.documentElement.getBoundingClientRect().width,
      document.querySelector('#wrap-probe').getBoundingClientRect().width];
  })()`);
  assert.deepEqual((await readGrid()).slice(0, 2), [4, 'span 13']);
  await setViewport(250, 900);
  assert.equal((await readGrid())[1], '1 / -1');
  await setViewport(850, 900);
  await waitFor(async () => (await readGrid())[4] === 790, 3000, 'medium gutter');
  assert.deepEqual(await readGrid(), [8, 'span 13', '60px', 850, 790]);
  await setViewport(1000, 900);
  await waitFor(async () => (await readGrid())[4] === 920, 3000, 'large gutter');
  assert.deepEqual(await readGrid(), [16, 'span 13', '80px', 1000, 920]);
  const css = generateCSS({ layout: { columns: 6, breakpoints: { sm: '300px' }, stackBelow: 'sm' } });
  await evaluate(`(() => {
    const sheet = document.createElement('style');
    sheet.textContent = ${JSON.stringify(css)};
    document.head.append(sheet);
    document.getElementById('merlin-brand-boot')?.remove();
    document.getElementById('merlin-primitives')?.remove();
  })()`);
  assert.deepEqual((await readGrid()).slice(0, 2), [6, 'span 1']);
  await setViewport(600, 900);
  assert.deepEqual((await readGrid()).slice(0, 2), [6, 'span 1']);
});

test('type: every pack owns the control leading it declares', async () => {
  await setViewport(1440, 900);
  for (const pack of PACK_KEYS) {
    const brand = { pack };
    await gotoApplied('/design-system/components/button/', brand);
    const leadings = await evaluate(READ_ROLE_LEADINGS);
    for (const role of Object.values(CONTROL_ROLES)) {
      assert.ok(Number.isFinite(leadings[role]), `${pack}: ${role} leading is a number`);
    }
    const controls = await evaluate(READ_CONTROLS);
    const action = await evaluate(READ_ACTION);
    assert.ok(controls.length >= 6, `${pack}: the control specimens render`);
    for (const control of controls) {
      const role = CONTROL_ROLES[control.size];
      assert.ok(role, `${pack}: "${control.label}" declares a size (${control.size})`);
      assert.ok(
        Math.abs(control.lineHeight - leadings[role] * control.fontSize) < 0.05,
        `${pack}: "${control.label}" ${control.size} leading ${control.lineHeight} is not the declared ${role} role (${leadings[role] * control.fontSize})`
      );
      const box = control.lineHeight + control.padTop + control.padBottom + control.borderTop + control.borderBottom;
      assert.ok(
        Math.abs(control.height - box) < 0.6,
        `${pack}: "${control.label}" height ${control.height} is not leading + pad + ring (${box})`
      );
      /* The CTA band is the brand's, not the pack's: a pack may change the
         label and the pad, not turn the primary action into a banner. */
      if (control.size === 'lg') {
        assert.ok(control.height >= 36 && control.height <= 50,
          `${pack}: large control ${control.height} is outside the 36–50px CTA band`);
      }
      if (control.variant === 'action') {
        assert.equal(control.borderTop, 0, `${pack}: a fill control spends no border`);
        assert.equal(control.bg, action.fill, `${pack}: the click fill is --color-action`);
        assert.equal(control.ink, action.ink, `${pack}: the click ink is --on-action`);
        assert.equal(control.radius, action.radius, `${pack}: the control spends its declared rung`);
      }
      if (control.variant === 'outline') {
        assert.ok(control.borderTop > 0, `${pack}: an outline control carries its ring`);
      }
    }
    assert.deepEqual(errors, [], `${pack}: no console errors`);
  }
});

/* ── Page type law ────────────────────────────────────────────────────────
   A page composes the hierarchy; it does not own the type. Every heading and
   eyebrow must read one declared role tuple: size and leading from
   `--font-metrics-<role>`, weight from `--font-weight-<role>`, tracking from
   `--font-tracking-<role>`. A literal `font-size`/`700`/`-0.03em` on a page
   rule therefore fails, which is the defect that shipped (h1 44/700, h2 700
   with -0.03em against a pack that declares 500 at tracking 0).

   The probe resolves the fluid roles in the live viewport, so the assertion
   compares pixels and survives a clamp change or a density switch. */
const HEADING_PATHS = ['/design-system/', '/design-system/components/blocks/'];

const READ_HEADINGS = `(() => {
  const root = getComputedStyle(document.documentElement);
  const family = root.getPropertyValue('--font-heading').trim();
  const ratio = (cs) => (parseFloat(cs.letterSpacing) || 0) / parseFloat(cs.fontSize);
  /* A fresh element per role. Reusing one probe reads a stale computed style
     after the first write in the CI browser, so every role would compare
     against the display tuple. */
  const measure = (role) => {
    const probe = document.createElement('div');
    const [size, leading] = root.getPropertyValue('--font-metrics-' + role).trim().split('/');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
    probe.style.fontFamily = family;
    probe.style.fontWeight = root.getPropertyValue('--font-weight-' + role).trim();
    probe.style.fontSize = size;
    probe.style.lineHeight = leading;
    probe.style.letterSpacing = root.getPropertyValue('--font-tracking-' + role).trim();
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    const box = {
      role,
      size: parseFloat(cs.fontSize),
      leading: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize),
      weight: cs.fontWeight,
      track: ratio(cs),
    };
    probe.remove();
    return box;
  };
  const tuples = ${JSON.stringify(ROLE_NAMES)}.map(measure);
  const boxes = [...document.querySelectorAll('h1, h2, h3, .eyebrow')].map((el) => {
    const cs = getComputedStyle(el);
    return {
      tag: el.matches('.eyebrow') ? '.eyebrow' : el.tagName.toLowerCase(),
      text: el.textContent.trim().slice(0, 32),
      size: parseFloat(cs.fontSize),
      leading: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize),
      weight: cs.fontWeight,
      track: ratio(cs),
    };
  });
  return { tuples, boxes };
})()`;

const sameTuple = (box, role) => Math.abs(box.size - role.size) < 0.5
  && Math.abs(box.leading - role.leading) < 0.01
  && box.weight === role.weight
  && Math.abs(box.track - role.track) < 0.001;

test('type: a page heading reads a declared role tuple', async () => {
  await setViewport(1440, 900);
  for (const pathName of HEADING_PATHS) {
    await goto(pathName);
    await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, `${pathName} fonts`);
    const { tuples, boxes } = await evaluate(READ_HEADINGS);
    assert.ok(tuples.every((role) => Number.isFinite(role.size)), `${pathName}: every role resolves`);
    assert.ok(boxes.length > 0, `${pathName}: the page paints headings`);
    const offRole = boxes.filter((box) => !tuples.some((role) => sameTuple(box, role)));
    assert.deepEqual(offRole.slice(0, 5), [],
      `${pathName}: a heading does not read a declared role tuple (${offRole.length} of ${boxes.length})`);
  }
});

/* ── Accessibility gate ───────────────────────────────────────────────────
   axe reads the rendered document, so a finding is a real user-facing defect
   in a component or in one route's composition. Every route runs the WCAG
   A/AA rule set in both themes and a serious or critical finding fails.
   axe cannot decide a contrast when a gradient, a pseudo-element, or an
   overlapping layer sits between the text and its background; it reports
   those as `incomplete`. This design composes such layers on every route, so
   existence alone would fail forever. The gate measures each case itself
   (plain sRGB layers only) and blocks on a failure; whatever it cannot
   measure stays advisory and is counted. */
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const BLOCKING_IMPACT = ['serious', 'critical'];
const THEMES = ['light', 'dark'];

/* WCAG AA floors: 4.5:1, or 3:1 for large text (>= 24px, or >= 18.66px bold).
   Reads the foreground against the first opaque layer up the tree and
   composites translucent fills. A non-rgb colour, a background image, an
   opacity step, or a missing element returns null: undecidable, never a pass. */
function renderedContrast(el) {
  const srgb = (value) => {
    const inner = value.match(/^rgba?\(([^)]+)\)$/)?.[1];
    const [r, g, b, a = 1] = (inner ?? '').split(/[\s,/]+/).filter(Boolean).map(Number);
    return inner && [r, g, b, a].every(Number.isFinite) ? [r, g, b, a] : null;
  };
  const luminance = ([r, g, b]) => {
    const linear = (channel) => {
      const c = channel / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  };
  const ratio = (fg, bg) => {
    const [high, low] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
    return (high + 0.05) / (low + 0.05);
  };
  const blend = (top, base) => [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3])).concat(1);
  const layers = [];
  for (let node = el; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.backgroundImage !== 'none' || Number(style.opacity) < 1) return null;
    const layer = srgb(style.backgroundColor);
    if (!layer) return null;
    if (layer[3] === 0) continue;
    layers.push(layer);
    if (layer[3] === 1) break;
  }
  const fg = srgb(getComputedStyle(el).color);
  if (!fg) return null;
  /* `layers` runs from the element outward; the page paints outermost first,
     so reverse before compositing or an inner tint lands above its parent. */
  const bg = [...layers].reverse().reduce((base, layer) => blend(layer, base), [255, 255, 255, 1]);
  const size = parseFloat(getComputedStyle(el).fontSize);
  const bold = Number(getComputedStyle(el).fontWeight) >= 700;
  return { ratio: ratio(fg[3] < 1 ? blend(fg, bg) : fg, bg), floor: size >= 24 || (bold && size >= 18.66) ? 3 : 4.5 };
}

async function auditRoute() {
  await cdp.send('Runtime.evaluate', { expression: AXE_SOURCE, returnByValue: false });
  return evaluate(`(async () => {
    /* Closed <details> content stays painted here through ::details-content,
       but axe drops it as hidden. Open the shell nav so the gate reads the
       tree a reader sees; the closed and open trees paint identically. */
    document.querySelectorAll('details.docs-menu:not([open])').forEach((menu) => { menu.open = true; });
    const report = await axe.run(document, {
      runOnly: { type: 'tag', values: ${JSON.stringify(AXE_TAGS)} },
      resultTypes: ['violations', 'incomplete'],
    });
    const brief = (finding) => ({
      id: finding.id,
      impact: finding.impact,
      help: finding.help,
      nodes: finding.nodes.slice(0, 20).map((node) => node.target.join(' ')),
    });
    const measure = ${renderedContrast.toString()};
    const failed = [];
    let undecided = 0;
    for (const finding of report.incomplete.filter((entry) => entry.id === 'color-contrast')) {
      for (const node of finding.nodes) {
        const selector = node.target[node.target.length - 1];
        let el = null;
        try {
          el = typeof selector === 'string' ? document.querySelector(selector) : null;
        } catch {
          /* A shadow-root or pseudo target is not selectable from here; the
             node stays advisory rather than failing the run. */
        }
        /* WCAG 1.4.3 exempts pure decoration; aria-hidden is the author's
           own declaration that the glyph carries no meaning. The fallback
           never manufactures a finding for it. */
        if (!el || el.closest('[aria-hidden="true"]')) continue;
        const verdict = measure(el);
        if (!verdict) { undecided += 1; continue; }
        if (verdict.ratio < verdict.floor) {
          failed.push(node.target.join(' ') + ' (' + verdict.ratio.toFixed(2) + ':1 < ' + verdict.floor + ':1)');
        }
      }
    }
    return {
      violations: report.violations.map(brief).concat(failed.length ? [{
        id: 'color-contrast',
        impact: 'serious',
        help: 'Measured foreground and background fall below the WCAG AA floor',
        nodes: failed,
      }] : []),
      advisories: undecided + report.incomplete
        .filter((finding) => finding.id !== 'color-contrast')
        .reduce((sum, finding) => sum + finding.nodes.length, 0),
    };
  })()`);
}

/* A route-specific false positive is named here, keyed `path:theme:rule`, with
   the reason. The gate fails on an unnamed finding, so an entry is a claim the
   engine is wrong, never a way to quiet a real defect. */
const A11Y_EXCEPTIONS = Object.freeze({});

test('a11y: every route passes the WCAG A and AA rules in both themes', async (t) => {
  const failures = [];
  let advisories = 0;
  try {
    for (const theme of THEMES) {
      await setViewport(1280, 900, theme);
      for (const route of routes) {
        await navigate(route.path, theme === 'dark' ? { storedTheme: 'dark' } : undefined);
        const report = await auditRoute();
        advisories += report.advisories;
        const blocking = report.violations.filter((violation) => BLOCKING_IMPACT.includes(violation.impact)
          && A11Y_EXCEPTIONS[`${route.path}:${theme}:${violation.id}`] === undefined);
        if (blocking.length > 0) failures.push({ route: route.path, theme, blocking });
      }
    }
  } finally {
    await setViewport(1280, 900);
  }
  t.diagnostic(`undecided or advisory findings: ${advisories}`);
  assert.deepEqual(failures, [], 'serious or critical WCAG findings');
});

/* The gate's own regression test: paint a fill token as text on the current
   docs row in dark mode and expect a contrast violation. It reads the built
   page, so it proves the gate sees the defect that prose rules cannot. */
test('a11y: the gate catches a fill token used as text in dark mode', async () => {
  await setViewport(1280, 900, 'dark');
  await navigate('/architecture/', { storedTheme: 'dark' });
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped row passes before the defect is painted');
  const painted = await evaluate(`(() => {
    const row = document.querySelector('.docs-tree a[aria-current="page"]');
    if (!row) return false;
    row.style.color = 'var(--color-primary)';
    return true;
  })()`);
  assert.ok(painted, 'the docs tree paints a current row');
  try {
    /* The row transitions its colour; two frames land the painted value. */
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const contrast = violations.find((violation) => violation.id === 'color-contrast');
    assert.ok(contrast, 'a fill token used as text reports a color-contrast violation');
    assert.ok(contrast.nodes.some((node) => node.includes('architecture')),
      `the painted row is the finding: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate('document.querySelector(\'.docs-tree a[aria-current="page"]\')?.removeAttribute(\'style\')');
    await setViewport(1280, 900);
  }
});

/* WCAG 2.2 SC 2.5.8: a pointer target is at least 24×24 CSS px. Inline text
   links are exempt by the success criterion itself, so they are skipped. */
test('a11y: every kit control is a 24px pointer target', async () => {
  await setViewport(1280, 900);
  const failures = [];
  for (const route of routes) {
    await navigate(route.path);
    const small = await evaluate(`(() => {
      const inlineLink = (el) => el.tagName === 'A' && getComputedStyle(el).display === 'inline';
      return [...document.querySelectorAll('button, input, summary, [role="button"]')]
        .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !inlineLink(el))
        .map((el) => {
          const box = el.getBoundingClientRect();
          return {
            label: (el.getAttribute('aria-label') || el.textContent.trim() || el.tagName).slice(0, 40),
            w: +box.width.toFixed(1),
            h: +box.height.toFixed(1),
          };
        })
        .filter(({ w, h }) => w < 24 || h < 24);
    })()`);
    if (small.length > 0) failures.push({ route: route.path, small });
  }
  assert.deepEqual(failures, [], 'controls under 24x24');
});
