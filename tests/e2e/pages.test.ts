/* Page contracts for both routes. Drives Chromium through Playwright and reads
   public DOM state only. The hero scroll contract lives in hero-snap.test.ts. */
import test, { before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type { ViteDevServer } from 'vite';
import { chromium } from 'playwright';
import type { Browser, BrowserContext, CDPSession, Page } from 'playwright';
import { RADIUS_STYLES, ICON_CANVAS, ICON_OPTICAL_KEYLINE, ICON_KITS } from '../../packages/theme/kits.ts';
import { DEFAULT_BRAND, writeBrand, toThemeConfig } from '../../packages/theme/brand.ts';
import type { BrandState } from '../../packages/theme/brand.ts';
import { computeTheme, generateCSS } from '../../packages/theme/tokens.ts';
import { PACK_KEYS } from '../../packages/theme/packs/index.ts';
import { DESIGN_RULES } from '../../packages/theme/rules.ts';
import { BOUNDARY_VIEWPORTS, LAW_VIEWPORTS } from '../support/viewports.ts';
import { interaction, INTERACTIVE_SELECTOR } from '../support/interaction.ts';
import { OVERLAP_PROBE, formatOverlap } from '../support/overlap.ts';
import { A11Y_FREEZE_CSS, CONTRAST_BROWSER_SOURCE } from '../support/contrast.ts';
import type { OverlapViolation } from '../support/overlap.ts';
import { DIAGRAM_COPY_PROBE, DIAGRAM_LABEL_PROBE, DIAGRAM_PLACEMENT_PROBE, DIAGRAM_PROBE, DIAGRAM_READING_PROBE, DIAGRAM_SCALE_PROBE, INSPECTOR_PROBE, formatDiagramCopy, formatDiagramOverflow, formatDiagramPlacement, formatDiagramReading, formatDiagramLabel, formatDiagramScale } from '../support/diagram-fit.ts';
import type { DiagramCopyIssue, DiagramOverflow, DiagramPlacement, DiagramReading, DiagramLabelIssue, DiagramScale, InspectorBox, InspectorRail } from '../support/diagram-fit.ts';
import { EDGE_PROBE, formatEdge } from '../support/edge.ts';
import { PREFIX_ICON_PROBE, prefixIconFailures } from '../support/prefix-icon.ts';
import { SURFACE_PROBE } from '../support/surface.ts';
import { SPACING_PROBE, formatPerimeter, spacingModelFailures } from '../support/spacing.ts';
import type { SpacingProbe } from '../support/spacing.ts';
import type { SurfaceViolation } from '../support/surface.ts';
import type { PrefixIconSample } from '../support/prefix-icon.ts';
import { icons } from '../../scripts/icons.ts';
import { ART_SCENE_PROBE, formatArtViolation } from '../support/art.ts';
import type { ArtViolation } from '../support/art.ts';
import { ILLUSTRATION_PROBE, formatIllustrationViolation } from '../support/illustration.ts';
import type { IllustrationViolation } from '../support/illustration.ts';
import type { EdgeViolation } from '../support/edge.ts';
import { DETAILS } from '../../apps/web/src/pages/design-system/catalog-data.ts';
import { TIERS } from '../../apps/web/src/docs/tiers.ts';
import { startServer, DIST } from '../../scripts/serve-dist.ts';
import { routes } from '../../apps/web/routes.ts';
import type { KitManifest } from '../../packages/ui/contract.ts';

/* Probe results are opaque at the CDP boundary; these local shapes name what
   each embedded script returns. They keep assertions honest without coupling
   the test to app types. */
type HomeProbe = {
  title: string; h1: string | null; links: number; width: number; viewport: number;
};
type StoryProbe = { title: string; h1: string | null; tiers: string[]; badges: number; lab: boolean };
type CatalogProbe = { h1: string | null; tiers: string[]; cards: string[]; hrefs: string[]; subnav: Array<string | null> };
type TierPageProbe = { h1: string | null; cards: string[]; specimens: number };
type ButtonPageProbe = { h1: string | null; specimen: number; sections: string[]; trail: string[] };
type StorySpineProbe = {
  spine: string[]; close: string | null; tree: string[]; active: string | null;
  reference: string | null; nav: string | null;
};
type ReferencePageProbe = { h1: string | null; domains: string[]; links: string[]; nav: string | null };
type ValuesPageProbe = { h1: string | null; links: string[]; nested: boolean; extras: number; tables: number };
type AnchoredProbe = { hash: string; top: number; navBottom: number };
type SectionLocationProbe = { current: string[]; route: string | null; hash: string };
type HubProbe = {
  h1: string | null; documents: string[]; journeys: string[]; doors: string[];
  trail: string[]; nav: string | null; current: string[];
};
type DocRouteProbe = {
  nav: string[]; trail: string[]; current: string[]; inPath: string[];
  treeVisible: number; sticky: string;
};
type BlocksProbe = { trail: string[]; current: string | null; inPath: string[] };
type MenuNavProbe = { label: string | null; current: boolean; shown: boolean };
type MenuClosedProbe = {
  open: boolean; trigger: number; search: number; label: string | null; visible: boolean; nav: MenuNavProbe[];
};
type MenuOpenedProbe = {
  open: boolean; rows: number; shortest: number; current: string[]; repeated: number;
  close: number; role: string | null; expanded: string | null;
};
type BootProbe = { theme: string; pref: string };
type InkProbe = { outline: string; shadow: string; body: string };
type IconPaintProbe = { href: string | null; symbol: boolean; area: number };
type SurfaceProbe = {
  tag: string; classes: string; height: number; radius: number; inline: number;
  paintedPseudo: boolean; centre: number; contentTop: number; contentBottom: number;
  kids: Array<{ height: number; centre: number }>;
};
type TextBoxProbe = {
  cls: string; fontSize: string; lineHeight: string; fontWeight: string;
  fontFamily: string; height: number;
};
type ControlProbe = {
  label: string; size: string | null; variant: string | null; fontSize: number;
  lineHeight: number; padTop: number; padBottom: number; borderTop: number;
  borderBottom: number; bg: string; ink: string; radius: string; height: number;
};
type ActionProbe = { fill: string; ink: string; radius: string };
type LawTuple = {
  style: string; size: number; leading: number; weight: string; track: number; family: string;
};
type LawBox = {
  tag: string; cls: string; text: string; component: string | null; part: string | null;
  allowed: string[] | null; why: string | null; size: number; leading: number;
  weight: string; track: number; family: string;
};
type LawPanel = { id: string; overflow: number; wrapOutside: number };
type LawProbe = {
  scrollWidth: number; inner: number; tuples: LawTuple[]; boxes: LawBox[]; panels: LawPanel[];
  clearance?: { gap: number; floor: number };
};
type TargetProbe = { left: number; top: number; width: number; height: number };
type GeometryBox = { l: number; r: number; w: number };
type GeometryProbe = {
  wraps: number; nested: boolean; main: GeometryBox | null; aside: GeometryBox | null;
  pill: GeometryBox | null; headerContent: GeometryBox | null;
  section: GeometryBox | null; sectionHeader: GeometryBox | null;
  proseChild: GeometryBox | null; proseAvailable: number; band: GeometryBox | null;
  proseMeasure: string; proseMax: string; headerCaps: string[];
  width: number; scrollWidth: number; mainTracks: string | null;
};
type HeadBox = { top: number; bottom: number; left: number; width: number; height: number };
type HeadProbe = {
  spine: HeadBox | null; chip: HeadBox | null; panel: HeadBox | null;
  air: number; radius: number[] | null; viewport: number;
};
type SmallControlProbe = { label: string; w: number; h: number };
type TypeContract = {
  styles: string[];
  parts: Record<string, Record<string, string[]>>;
};
type CdpLike = { send: (method: string, params?: Record<string, unknown>) => Promise<unknown> };
type GridProbe = [number, string, string, number, number];
type CatalogJson = {
  components: Array<{ name: string; typeParts?: Array<{ part: string; style: string }> }>;
  typography: { styles: Record<string, unknown> };
};
type AuditFinding = { id: string; impact: string; help: string; nodes: string[] };
type AuditReport = { violations: AuditFinding[]; advisories: number };
type SlotOwner = { slot: string };
type SlotViolation = {
  rule: string; a?: SlotOwner; b?: SlotOwner; owner?: SlotOwner; target?: SlotOwner;
  covering?: SlotOwner; top?: SlotOwner; low?: SlotOwner;
};
type HeadGapInput = {
  spine?: HeadBox | null; chip?: HeadBox | null; panel?: HeadBox | null;
  air?: number; radius?: number[] | null; viewport?: number;
};

/* Playwright narrows CDP methods to its protocol table; the probe helper only
   needs a string-method surface. */
const asCdp = (session: CDPSession): CdpLike => session as unknown as CdpLike;

/* The catalog registry is the one source for counts, tier ids, and labels. */
const TIER_COUNT = (id: string): number => Object.values(DETAILS).filter((entry) => entry.tier === id).length;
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

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor<T>(fn: () => T | Promise<T>, ms: number, label: string): Promise<NonNullable<T>> {
  const end = Date.now() + ms;
  let last: T | undefined;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await delay(25);
  }
  throw new Error(`timeout waiting for ${label}; last=${JSON.stringify(last)}`);
}

/* Dev serves SSR-only components on demand; their CSS Modules arrive after the
   document. A measured box must never read an unstyled frame. */
async function waitForFonts(): Promise<void> {
  await evaluate(`(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return true;
  })()`);
}

async function waitForStyles(): Promise<void> {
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

const luminance = (value: string): number => {
  const channels = (value.match(/\d+/g) ?? []).slice(0, 3).map(Number)
    .map((channel) => channel / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};

let vite: ViteDevServer | undefined;
let server: Server | undefined;
let baseUrl = '';
let browser: Browser | undefined;
let context: BrowserContext | undefined;
let page: Page | undefined;
let session: CDPSession | undefined;
let sessionPage: Page | undefined;
let errors: string[] = [];

function activePage(): Page {
  if (!page) throw new Error('pages: no active page');
  return page;
}

async function browserSession(): Promise<CDPSession> {
  const target = activePage();
  if (!session || sessionPage !== target) {
    session = await target.context().newCDPSession(target);
    sessionPage = target;
  }
  return session;
}

function watchPage(target: Page): void {
  target.on('pageerror', (error) => { errors.push(error.message); });
  target.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
}

async function evaluate<T = unknown>(expression: string): Promise<T> {
  /* The browser value is opaque; the call site names the shape it reads. */
  return (await activePage().evaluate(expression)) as T;
}

async function clearStorage(): Promise<void> {
  const target = activePage();
  if (!target.url().startsWith(baseUrl)) return;
  await target.evaluate('localStorage.clear()').catch(() => {});
}

async function navigate(
  pathName: string,
  { storedTheme, scripts = true, waitForReady = true }: {
    storedTheme?: string; scripts?: boolean; waitForReady?: boolean;
  } = {},
): Promise<void> {
  const target = activePage();
  errors = [];
  if (scripts) await clearStorage();
  const cdp = scripts ? undefined : await browserSession();
  if (cdp) await cdp.send('Emulation.setScriptExecutionDisabled', { value: true });
  const themeInit = storedTheme
    ? await target.addInitScript({
      content: `try { localStorage.setItem('merlin-theme', ${JSON.stringify(storedTheme)}); } catch (e) {}`,
    })
    : undefined;
  let scriptDisabled = Boolean(cdp);
  try {
    await target.goto(baseUrl + pathName, { waitUntil: 'load' });
    if (cdp && scriptDisabled) {
      await cdp.send('Emulation.setScriptExecutionDisabled', { value: false });
      scriptDisabled = false;
    }
    await waitFor(() => evaluate('document.readyState === "complete"'), 10000, 'document ready');
  } finally {
    if (themeInit) await themeInit.dispose();
    if (cdp && scriptDisabled) await cdp.send('Emulation.setScriptExecutionDisabled', { value: false });
  }
  if (scripts) await waitForStyles();
  if (scripts && waitForReady) {
    await waitFor(
      () => evaluate('document.documentElement.dataset.islands === "ready"'),
      10000,
      `${pathName} islands ready`,
    );
  }
}

/* Pin the viewport and stop motion, so the measured boxes are the worked
   frame at every size. The scheme is pinned too: the OS choice must not
   repaint the tokens these assertions read. `theme` is the system choice a
   route sees when its stored preference is `auto`. */
async function setViewport(width: number, height: number, theme: 'light' | 'dark' = 'light'): Promise<void> {
  const target = activePage();
  await target.setViewportSize({ width, height });
  await target.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
}

before(async () => {
  if (TARGET === 'dev') {
    vite = await createViteServer({
      configFile: path.join(ROOT, 'apps/web/vite.config.ts'),
      server: { port: 5199, strictPort: true },
      logLevel: 'warn',
    });
    await vite.listen();
    const local = vite.resolvedUrls?.local?.[0];
    if (!local) throw new Error('vite: no local URL');
    baseUrl = local.replace(/\/$/, '');
  } else {
    server = await startServer(DIST);
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('dev server: no port');
    baseUrl = `http://127.0.0.1:${address.port}`;
  }
  browser = await chromium.launch();
});

beforeEach(async () => {
  if (!browser) throw new Error('pages: browser missing');
  context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: 'no-preference',
    colorScheme: 'light',
  });
  page = await context.newPage();
  watchPage(page);
  session = undefined;
  sessionPage = undefined;
  errors = [];
});

afterEach(async () => {
  if (session) await session.detach().catch(() => {});
  if (context) await context.close().catch(() => {});
  session = undefined;
  sessionPage = undefined;
  page = undefined;
  context = undefined;
});

after(async () => {
  await browser?.close().catch(() => {});
  if (server) {
    const httpServer = server;
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
  await vite?.close();
});

/* First paint is a user-facing frame: the mark must already be its intended
   size. An unstyled paint draws the attribute-less SVG at 100% of its box,
   which is the full-screen splash logo this guards. */
test('routes: the brand mark is never painted oversized', async () => {
  for (const pathName of ['/', '/surface/', '/design-system/', '/design-system/components/', '/design-system/reference/']) {
    const target = activePage();
    const init = await target.addInitScript({
      content: `window.__markWidths = [];
        (function sample() {
          const mark = document.querySelector('.brand .brand-mark');
          if (mark) window.__markWidths.push(Math.round(mark.getBoundingClientRect().width));
          if (window.__markWidths.length < 90) requestAnimationFrame(sample);
        })();`,
    });
    await target.goto(baseUrl + pathName, { waitUntil: 'load' });
    await waitFor(() => evaluate('(window.__markWidths || []).length >= 60'), 5000, 'first-paint samples');
    await init.dispose();
    const widths = await evaluate<number[]>('window.__markWidths');
    assert.ok(widths.length >= 60, `${pathName}: sampled ${widths.length} frames`);
    const widest = Math.max(...widths);
    assert.ok(widest <= 40, `${pathName}: brand mark painted ${widest}px wide; styles must precede first paint`);
  }
});

test('home: the mark-orbit island hydrates under the human story', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const page = await evaluate<HomeProbe>(`({
    title: document.title,
    h1: document.querySelector('main h1')?.textContent,
    links: document.querySelectorAll('main a[href]').length,
    width: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  })`);
  assert.match(page.title, /Merlin/);
  assert.equal(page.h1, 'Make something worth showing.');
  assert.ok(page.links > 0, 'the page offers a next step');
  assert.ok(page.width <= page.viewport + 1, 'the page fits the desktop viewport');
  assert.deepEqual(errors, []);

  const sections = await evaluate<string[]>(
    `[...document.querySelectorAll('main .page-hero[id], main .page-section[id]')].map((node) => node.id)`
  );
  for (const id of ['top', 'usecases', 'diagrams', 'live']) {
    assert.ok(sections.includes(id), `the home has section ${id}`);
  }
  const diagram = await evaluate<{ figure: string | null; legend: boolean; structure: boolean }>(`({
    figure: document.querySelector('#diagrams [data-diagram-figure]')?.getAttribute('data-diagram-figure') ?? null,
    legend: Boolean(document.querySelector('#diagrams [data-diagram-legend]')),
    structure: Boolean(document.querySelector('#diagrams [data-diagram-structure]')),
  })`);
  assert.equal(diagram.figure, 'home-diagrams', 'the home renders its compiled diagram proof');
  assert.ok(diagram.legend, 'the diagram derives a key');
  assert.ok(diagram.structure, 'the diagram carries a text equivalent');
  const islands = await evaluate<string[]>(
    `[...document.querySelectorAll('[data-island]')].map((node) => node.dataset.island ?? '')`
  );
  assert.ok(islands.includes('mark-orbit'), 'the home mounts the mark-orbit island');
  assert.ok(islands.includes('use-cases'), 'the home mounts the live use cases');
  assert.ok(islands.includes('live-story'), 'the home mounts the live page story island');
  assert.ok(await evaluate<number>(`document.querySelectorAll('#source use[href^="#merlin-mark-"]').length`) >= 8, 'the hero renders the composed brand mark');

  await setViewport(390, 844);
  await navigate('/');
  const phone = await evaluate<HomeProbe>(`({
    title: document.title,
    h1: document.querySelector('main h1')?.textContent,
    links: document.querySelectorAll('main a[href]').length,
    width: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  })`);
  assert.equal(phone.h1, page.h1, 'the same heading is available on a phone');
  assert.ok(phone.width <= phone.viewport + 1, 'the page fits the phone viewport');
  assert.deepEqual(errors, []);
});

test('home: the hero conjures the mark with real tokens and kit parts in orbit', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const sourceText = await evaluate<string>(`document.querySelector('#source')?.textContent ?? ''`);
  for (const label of ['Button', 'Card', 'Badge', 'Input']) {
    assert.ok(sourceText.includes(label), `the orbit shows the real kit part "${label}"`);
  }
  assert.ok(sourceText.includes('Aa'), 'the orbit shows a live type specimen');
  assert.ok(await evaluate(`Boolean(document.querySelector('#source [data-art][role="img"]'))`), 'the hero art names itself as one image');
  assert.ok(await evaluate(`Boolean(document.querySelector('#source use[href="#merlin-mark-m"]'))`), 'the mark sits at the centre');
  assert.ok(await evaluate<number>(`document.querySelectorAll('#source [data-art-part]').length`) >= 8, 'the scene declares its orbiting parts');
  assert.equal(await evaluate<number>(`document.querySelectorAll('#source [data-art-occluder]').length`), 1, 'the scene declares the mark as its occluder');
  assert.ok(await evaluate<number>(`document.querySelectorAll('#source [data-component="Badge"]').length`) >= 4, 'the components are the real badge recipe');
  assert.equal(await evaluate<number>(`document.querySelectorAll('#top pre, #top [data-component="CodeBlock"]').length`), 0, 'the hero shows no code');
  assert.equal(await evaluate<number>(`document.querySelectorAll('#source [role="tablist"]').length`), 0, 'the hero is not a tabbed mock');
  assert.equal(await evaluate<number>(`document.querySelectorAll('#top a[href="/design-system/reference/"]').length`), 0, 'the hero carries no secondary reference link');
  assert.deepEqual(errors, []);
});

test('home: the live story fits its section and keeps story order at every width', async () => {
  type Box = { left: number; right: number; top: number; bottom: number };
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/');
    const probe = await evaluate<{
      pageOverflow: number;
      sectionOverflow: number;
      section: Box;
      scene: Box;
      stacked: boolean;
      parts: Record<string, Box | undefined>;
    } | null>(`(() => {
      const section = document.querySelector('#live');
      const scene = section?.querySelector('[data-art][role="img"]');
      if (!section || !scene) return null;
      const box = (el) => {
        const rect = el.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      };
      const track = scene.querySelector('[data-illustration-track]');
      return {
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        sectionOverflow: section.scrollWidth - section.clientWidth,
        section: box(section),
        scene: box(scene),
        stacked: track ? getComputedStyle(track).flexDirection === 'column' : false,
        parts: Object.fromEntries([...scene.querySelectorAll('[data-art-part]')].map((el) => {
          const rect = el.getBoundingClientRect();
          return [el.getAttribute('data-art-part'), { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }];
        })),
      };
    })()`);
    assert.ok(probe, `@${width}: the live section renders its story scene`);
    assert.ok(probe.pageOverflow <= 1, `@${width}: the live story adds no page overflow`);
    assert.ok(probe.sectionOverflow <= 1, `@${width}: the live story fits its column`);
    assert.ok(probe.scene.left >= probe.section.left - 1 && probe.scene.right <= probe.section.right + 1,
      `@${width}: the story scene stays in its section`);
    const agent = probe.parts['agent'];
    const handoff = probe.parts['handoff'];
    const experience = probe.parts['experience'];
    assert.ok(agent && handoff && experience, `@${width}: the story renders agent, handoff, and experience`);
    if (probe.stacked) {
      assert.ok(agent.bottom <= experience.top + 1, `@${width}: the agent stacks before the experience`);
      assert.ok(experience.bottom <= handoff.top + 1, `@${width}: the retired handoff follows the active route`);
    } else {
      assert.ok(agent.right <= handoff.left + 1, `@${width}: desktop reads agent before handoff`);
      assert.ok(handoff.right <= experience.left + 1, `@${width}: desktop reads handoff before experience`);
    }
  }
  assert.deepEqual(errors, []);
});

test('home: the bypass paints one accessible accent ink', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/');
    const probe = await evaluate<{
      stacked: boolean;
      route: string;
      drop: string;
      arrow: string;
      hasCasing: boolean;
      arrowBox: { top: number; width: number; height: number };
      endBottom: number;
      accent: string;
      accentFg: string;
      anchors: string[];
    }>(`(() => {
      const bypass = document.querySelector('#live [data-art-link-bypass]');
      const route = bypass?.querySelector('[data-art-bypass-paint="route"]');
      if (!bypass || !route) throw new Error('bypass route missing');
      const track = document.querySelector('#live [data-illustration-track]');
      const stacked = track ? getComputedStyle(track).flexDirection === 'column' : false;
      const routeColor = () => {
        if (stacked) return getComputedStyle(route).borderLeftColor;
        const bar = route.querySelector('[data-art-drop="bar"]');
        if (!bar) throw new Error('bypass bar missing');
        return getComputedStyle(bar).backgroundColor;
      };
      const dropColor = () => {
        if (stacked) return getComputedStyle(route).borderLeftColor;
        const drop = route.querySelector('[data-art-drop="start"]');
        if (!drop) throw new Error('bypass drop missing');
        return getComputedStyle(drop).borderLeftColor;
      };
      const arrow = route.querySelector('[data-art-bypass-arrow]');
      if (!arrow) throw new Error('bypass arrow missing');
      const arrowBox = arrow.getBoundingClientRect();
      const endBottom = stacked ? route.getBoundingClientRect().bottom : (() => {
        const end = route.querySelector('[data-art-drop="end"]');
        if (!end) throw new Error('bypass end missing');
        return end.getBoundingClientRect().bottom;
      })();
      const token = (name) => {
        const probe = document.createElement('span');
        probe.style.color = 'var(' + name + ')';
        document.body.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      };
      const anchors = stacked ? [] : [...document.querySelectorAll('#live [data-art-bypass-anchor]')].flatMap((part) => {
        const nodes = [part, part.querySelector('[data-art-paint]')].filter(Boolean);
        return nodes.map((node) => {
          const pseudo = getComputedStyle(node, '::before');
          return pseudo.content === 'none' || pseudo.display === 'none' ? '' : pseudo.backgroundColor;
        }).filter(Boolean);
      });
      return {
        stacked,
        route: routeColor(),
        drop: dropColor(),
        arrow: getComputedStyle(arrow).backgroundColor,
        hasCasing: Boolean(bypass.querySelector('[data-art-bypass-paint="casing"]')),
        arrowBox: { top: arrowBox.top, width: arrowBox.width, height: arrowBox.height },
        endBottom,
        accent: token('--art-ink-accent'),
        accentFg: token('--color-accent-fg'),
        anchors,
      };
    })()`);
    assert.equal(probe.hasCasing, false, `@${width}: the bypass has no casing layer`);
    assert.equal(probe.accent, probe.accentFg, `@${width}: the bypass ink is the accent ink`);
    assert.equal(probe.route, probe.accent, `@${width}: the bypass route paints the accent ink`);
    assert.equal(probe.drop, probe.accent, `@${width}: the bypass drop paints the accent ink`);
    assert.equal(probe.arrow, probe.accent, `@${width}: the bypass arrow paints the accent ink`);
    for (const anchor of probe.anchors) {
      assert.equal(anchor, probe.accent, `@${width}: the bypass anchor bridge paints the accent ink`);
    }
    assert.ok(Math.abs(probe.endBottom - probe.arrowBox.top) <= 0.5,
      `@${width}: the bypass route stops at the arrowhead base`);
    const geometry = await evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.deepEqual(geometry.filter((entry) => entry.rule === 'illustration.balance' || entry.rule === 'illustration.link'), [],
      `@${width}: bypass stays centred, continuous, and single-ink`);
  }
  assert.deepEqual(errors, []);
});

test('home: the illustration describes the bypassed handoff', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  const label = await evaluate<string | null>(`document.querySelector('#live [role="img"]')?.getAttribute('aria-label') ?? null`);
  assert.equal(label, 'Your agent builds a working experience directly, bypassing the Markdown, PowerPoint, or Figma mockup handoff.');
  assert.deepEqual(errors, []);
});

test('home: the docs example shows distinct abstract motifs inside the preview', async () => {
  type Probe = {
    present: boolean;
    kind: 'diagram' | 'code' | '';
    id: string;
    inert: boolean;
    fits: boolean;
    scrolls: boolean;
    copy: string;
    presentation: string | null;
    drawingText: number;
    structure: string;
    height: number;
    width: number;
    center: number;
    top: number;
    cardHeight: number;
    sideBySide: boolean;
    stacked: boolean;
    unframed: boolean;
    noCast: boolean;
    groupFrames: number;
    codeChrome: number;
    codeFocusable: number;
    codeNeutral: boolean;
    codeText: string;
    codeFrame: {
      top: string;
      right: string;
      bottom: string;
      left: string;
      background: string;
      shadow: string;
      rail: boolean;
    } | null;
    codeLineNumbers: Array<{ label: string; content: string; visible: boolean }>;
  };
  for (const [viewportWidth, viewportHeight] of [[1440, 900], [390, 844]] as const) {
    await setViewport(viewportWidth, viewportHeight);
    await navigate('/');
    await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
    const count = await evaluate<number>(`document.querySelectorAll('.home-docs__nav-item').length`);
    const probes: Probe[] = [];
    for (let step = 0; step < count; step += 1) {
      if (step > 0) {
        await evaluate(`[...document.querySelectorAll('.home-docs__nav-item')][${step}].click()`);
        await waitFor(() => evaluate<boolean>(`(() => {
          const current = [...document.querySelectorAll('.home-docs__nav-item')]
            .findIndex((item) => item.getAttribute('aria-current') === 'page') === ${step};
          const page = document.querySelectorAll('.home-docs__page')[${step}];
          const line = page?.querySelector('[data-code-line]');
          const glyphs = page ? [...page.querySelectorAll('[data-code-token]')] : [];
          return current && Boolean(page) && getComputedStyle(page).visibility === 'visible'
            && (!line || getComputedStyle(line).visibility === 'visible')
            && glyphs.every((glyph) => getComputedStyle(glyph).visibility === 'visible');
        })()`), 3000, `docs page ${step} active`);
      }
      const probe = await evaluate<Probe>(`(() => {
        const example = document.querySelector('[data-example="docs"]');
        const page = example?.querySelector('.home-docs__page:not([aria-hidden="true"])');
        const diagram = page?.querySelector('[data-diagram-figure]');
        const code = page?.querySelector('[data-code-block]');
        const figure = page?.querySelector('.home-docs__figure');
        if (!example || !page || !figure || (!diagram && !code)) {
          return { present: false, kind: '', id: '', inert: false, fits: false, scrolls: false, copy: '',
            presentation: null, drawingText: 0, structure: '', height: 0, width: 0, center: 0, top: 0,
            cardHeight: 0, sideBySide: false, stacked: false, unframed: false, noCast: false,
            groupFrames: 0, codeChrome: 0, codeFocusable: 0, codeNeutral: false, codeText: '',
            codeFrame: null, codeLineNumbers: [] };
        }
        const sheet = example.querySelector('.home-docs__sheet')?.getBoundingClientRect();
        const prose = page.querySelector('.home-docs__prose')?.getBoundingClientRect();
        const frame = diagram ?? code;
        const box = frame?.getBoundingClientRect();
        const motif = diagram
          ? diagram.querySelector('[data-diagram-canvas]')?.getBoundingClientRect() ?? box
          : box ?? { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
        const rootStyle = code ? getComputedStyle(code) : null;
        const tokens = code ? [...code.querySelectorAll('[data-code-token]')].map((token) => {
          const cs = getComputedStyle(token);
          return {
            visible: cs.visibility !== 'hidden' && cs.display !== 'none',
            background: cs.backgroundColor,
            color: cs.color,
          };
        }) : [];
        const neutral = tokens.length > 0 && tokens.every((token) =>
          token.visible && token.background === 'rgba(0, 0, 0, 0)' && token.color === rootStyle?.color);
        const textNodes = code ? [...code.querySelectorAll('[data-code-text]')] : [];
        const codeFrame = code && rootStyle ? {
          top: rootStyle.borderTopWidth,
          right: rootStyle.borderRightWidth,
          bottom: rootStyle.borderBottomWidth,
          left: rootStyle.borderLeftWidth,
          background: rootStyle.backgroundColor,
          shadow: rootStyle.boxShadow,
          rail: textNodes.length > 0 && textNodes.every((node) => parseFloat(getComputedStyle(node).borderInlineStartWidth) > 0),
        } : null;
        const lineNodes = code ? [...code.querySelectorAll('[data-code-line]')] : [];
        const lineNumbers = lineNodes.map((line) => {
          const pseudo = getComputedStyle(line, '::before');
          return {
            label: line.getAttribute('data-line') ?? '',
            content: pseudo.content,
            visible: pseudo.visibility !== 'hidden' && pseudo.display !== 'none',
          };
        });
        const shapes = diagram ? [...diagram.querySelectorAll('[data-diagram-node] [data-component="Shape"]')] : [];
        const panels = diagram ? [...diagram.querySelectorAll('[data-diagram-node] [data-surface]')] : [];
        const canvas = diagram?.querySelector('[data-component="Diagram"] [role="group"]');
        const canvasStyle = canvas ? getComputedStyle(canvas) : null;
        const unframed = code
          ? Boolean(rootStyle) && rootStyle.borderTopWidth === '0px'
            && rootStyle.backgroundColor === 'rgba(0, 0, 0, 0)' && rootStyle.boxShadow === 'none'
          : Boolean(canvasStyle) && canvasStyle.outlineStyle === 'none'
            && canvasStyle.backgroundColor === 'rgba(0, 0, 0, 0)';
        const noCast = diagram
          ? shapes.every((shape) => getComputedStyle(shape).filter === 'none')
            && panels.every((panel) => getComputedStyle(panel).boxShadow === 'none')
          : Boolean(rootStyle) && rootStyle.boxShadow === 'none';
        return {
          present: true,
          kind: diagram ? 'diagram' : 'code',
          id: figure.getAttribute('data-docs-motif') ?? '',
          inert: figure.hasAttribute('inert'),
          fits: Boolean(sheet) && box.width > 0 && box.height > 0
            && box.left >= sheet.left - 1 && box.right <= sheet.right + 1
            && box.top >= sheet.top - 1 && box.bottom <= sheet.bottom + 1,
          scrolls: Boolean(frame) && frame.scrollWidth > frame.clientWidth + 1,
          copy: page.textContent ?? '',
          presentation: diagram
            ? diagram.getAttribute('data-diagram-presentation')
            : code?.getAttribute('data-code-presentation') ?? null,
          drawingText: diagram
            ? diagram.querySelectorAll('[data-diagram-text], [data-diagram-edge-label], [data-diagram-stop], [data-diagram-legend]').length
            : 0,
          structure: diagram?.querySelector('[data-diagram-structure]')?.textContent ?? '',
          height: motif.height,
          width: motif.width,
          center: motif.left + motif.width / 2,
          top: motif.top,
          cardHeight: example.getBoundingClientRect().height,
          sideBySide: Boolean(prose) && box.left >= prose.right - 1,
          stacked: Boolean(prose) && box.top >= prose.bottom - 1,
          unframed,
          noCast,
          groupFrames: diagram?.querySelectorAll('svg [data-diagram-group]').length ?? 0,
          codeChrome: code
            ? code.querySelectorAll('[data-code-action], [data-code-status], [data-type-part="meta"]').length
            : 0,
          codeFocusable: code
            ? code.querySelectorAll('a, button, input, select, textarea, [tabindex]').length
            : 0,
          codeNeutral: neutral,
          codeText: code?.textContent ?? '',
          codeFrame,
          codeLineNumbers: lineNumbers,
        };
      })()`);
      const label = `${viewportWidth}: docs page ${step + 1}`;
      assert.equal(probe.present, true, `${label} shows a compiled motif`);
      assert.ok(probe.id.length > 0, `${label}: the motif names its page`);
      assert.equal(probe.inert, true, `${label}: the illustrative motif stays out of the focus order`);
      assert.equal(probe.fits, true, `${label}: the motif stays inside the docs sheet`);
      assert.equal(probe.scrolls, false, `${label}: the motif column does not hide the drawing`);
      assert.match(probe.copy, /lorem|ipsum|dolor|amet|elit/i, `${label}: the docs example copy is abstract`);
      assert.equal(probe.presentation, 'abstract', `${label}: the motif uses abstract presentation`);
      assert.equal(probe.noCast, true, `${label}: the abstract motif casts no shadow`);
      assert.equal(probe.groupFrames, 0, `${label}: the abstract motif paints no group frame`);
      assert.ok(probe.height <= 140 && probe.width <= 80,
        `${label}: the abstract motif stays small (${probe.width.toFixed(1)}x${probe.height.toFixed(1)})`);
      if (probe.kind === 'diagram') {
        assert.equal(probe.unframed, true, `${label}: the abstract drawing paints no own frame`);
        assert.ok(probe.drawingText === 0, `${label}: the abstract drawing paints no labels or key`);
        assert.match(probe.structure, /Lorem ipsum/, `${label}: the abstract drawing keeps its text equivalent`);
      } else {
        assert.equal(probe.codeChrome, 0, `${label}: the abstract code block paints no header, actions, or status`);
        assert.equal(probe.codeFocusable, 0, `${label}: the abstract code block has no focusable control`);
        assert.equal(probe.codeNeutral, true, `${label}: the abstract code block paints one neutral ink with no bars`);
        const frame = probe.codeFrame;
        assert.ok(frame, `${label}: the abstract code block reports its frame`);
        assert.ok(parseFloat(frame.top) > 0, `${label}: the code block paints a top rule`);
        assert.equal(frame.right, '0px', `${label}: the code block paints no right edge`);
        assert.equal(frame.bottom, '0px', `${label}: the code block paints no bottom edge`);
        assert.equal(frame.left, '0px', `${label}: the code block paints no outer left edge`);
        assert.equal(frame.background, 'rgba(0, 0, 0, 0)', `${label}: the code block paints no surface`);
        assert.equal(frame.shadow, 'none', `${label}: the code block casts no shadow`);
        assert.equal(frame.rail, true, `${label}: the code block paints its gutter rail`);
        assert.match(probe.codeText, /lorem|ipsum/i, `${label}: the code block paints placeholder code`);
        assert.match(probe.codeText, /[{}]/, `${label}: the code block paints curly braces`);
        assert.ok(probe.codeLineNumbers.length >= 8, `${label}: line numbers stay visible`);
        for (const [index, number] of probe.codeLineNumbers.entries()) {
          assert.equal(number.label, String(index + 1), `${label}: line number index`);
          assert.equal(number.visible, true, `${label}: line number ${index + 1} paints`);
          assert.match(number.content, new RegExp(String(index + 1)), `${label}: line number ${index + 1} text`);
        }
      }
      if (viewportWidth === 1440) {
        assert.equal(probe.sideBySide, true, `${label}: the figure sits beside the article prose`);
        assert.ok(probe.cardHeight <= 0.7 * viewportHeight, `docs card no longer sets the row height (${probe.cardHeight.toFixed(0)}px)`);
      } else {
        assert.equal(probe.stacked, true, `${label}: the figure stacks after the article prose`);
      }
      probes.push(probe);
    }
    assert.equal(probes.filter((probe) => probe.kind === 'code').length, 2, `${viewportWidth}: two pages show code blocks`);
    const codeText = probes.filter((probe) => probe.kind === 'code').map((probe) => probe.codeText).join('\n');
    for (const word of ['if', 'for', 'switch', 'while']) {
      assert.match(codeText, new RegExp(`\\b${word}\\b`), `${viewportWidth}: abstract code shows generic control keyword ${word}`);
    }
    assert.equal(probes.filter((probe) => probe.kind === 'diagram').length, 2, `${viewportWidth}: two pages show diagrams`);
    const ids = probes.map((probe) => probe.id);
    assert.equal(new Set(ids).size, count, `${viewportWidth}: every docs page shows its own motif (${ids.join(', ')})`);
    const genres = probes.map((probe) => `${probe.width.toFixed(1)}x${probe.height.toFixed(1)}`);
    assert.equal(new Set(genres).size, count, `${viewportWidth}: every docs motif has its own geometry (${genres.join(', ')})`);
    const centers = probes.map((probe) => probe.center);
    const tops = probes.map((probe) => probe.top);
    assert.ok(Math.max(...centers) - Math.min(...centers) <= 0.5,
      `${viewportWidth}: every docs motif shares one inline centre (${centers.map((c) => c.toFixed(2)).join('/')})`);
    assert.ok(Math.max(...tops) - Math.min(...tops) <= 0.5,
      `${viewportWidth}: every docs motif shares one top edge (${tops.map((t) => t.toFixed(2)).join('/')})`);
  }
  assert.deepEqual(errors, []);
});

test('home: the docs example pages its article from the TOC and keeps search inert', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const shell = await evaluate<{
    brand: boolean;
    searchTag: string | null;
    searchHidden: boolean;
    searchText: string;
    searchParts: number;
    buttons: Array<{ text: string; type: string; tabIndex: number; current: string | null }>;
    current: string | null;
    title: string;
    height: number;
  }>(`(() => {
    const example = document.querySelector('[data-example="docs"]');
    const page = example?.querySelector('.home-docs__page:not([aria-hidden="true"])');
    const search = example?.querySelector('.home-docs__search');
    return {
      brand: Boolean(example?.querySelector('.home-docs__brand .icon')),
      searchTag: search?.tagName ?? null,
      searchHidden: search?.getAttribute('aria-hidden') === 'true',
      searchText: search?.textContent?.trim() ?? '',
      searchParts: search?.querySelectorAll('input, kbd, button, a').length ?? 0,
      buttons: [...(example?.querySelectorAll('.home-docs__nav-item') ?? [])].map((item) => ({
        text: item.textContent?.trim() ?? '',
        type: item.getAttribute('type') ?? '',
        tabIndex: item.tabIndex,
        current: item.getAttribute('aria-current'),
      })),
      current: example?.querySelector('.home-docs__nav-item[aria-current="page"]')?.textContent?.trim() ?? null,
      title: page?.querySelector('.home-docs__title')?.textContent?.trim() ?? '',
      height: example?.querySelector('.home-docs__sheet')?.getBoundingClientRect().height ?? 0,
    };
  })()`);
  assert.equal(shell.brand, true, 'the docs brand shows an icon');
  assert.equal(shell.searchTag, 'SPAN', 'the search mark is a plain span, not a field');
  assert.equal(shell.searchHidden, true, 'the search mark stays out of the accessibility tree');
  assert.equal(shell.searchText, '', 'the search mark carries no text');
  assert.equal(shell.searchParts, 0, 'the search mark holds no input, shortcut, or control');
  assert.equal(shell.buttons.length, 4, 'the TOC lists four pages');
  assert.deepEqual(
    shell.buttons.map((b) => [b.text, b.type, b.tabIndex]),
    [['Ipsum dolor', 'button', 0], ['Sit amet', 'button', 0], ['Consectetur', 'button', 0], ['Adipiscing', 'button', 0]],
    'each TOC entry is a keyboard-reachable button',
  );
  assert.equal(shell.current, 'Ipsum dolor', 'the first TOC entry is current');
  const titles = [shell.title];
  const heights = [shell.height];
  for (let step = 1; step < shell.buttons.length; step += 1) {
    const label = shell.buttons[step]?.text ?? '';
    await evaluate(`[...document.querySelectorAll('.home-docs__nav-item')][${step}].click()`);
    const next = await waitFor(async () => {
      const state = await evaluate<{ current: string | null; title: string; height: number }>(`(() => {
        const example = document.querySelector('[data-example="docs"]');
        const page = example?.querySelector('.home-docs__page:not([aria-hidden="true"])');
        return {
          current: example?.querySelector('.home-docs__nav-item[aria-current="page"]')?.textContent?.trim() ?? null,
          title: page?.querySelector('.home-docs__title')?.textContent?.trim() ?? '',
          height: example?.querySelector('.home-docs__sheet')?.getBoundingClientRect().height ?? 0,
        };
      })()`);
      return state.current === label ? state : null;
    }, 3000, `TOC selects ${label}`);
    assert.equal(next.current, label, `the active TOC entry follows the click to ${label}`);
    assert.notEqual(next.title, titles.at(-1), `the article title changes on ${label}`);
    titles.push(next.title);
    heights.push(next.height);
  }
  await evaluate(`[...document.querySelectorAll('.home-docs__nav-item')].at(-1).focus()`);
  await activePage().keyboard.press('Enter');
  const returned = await waitFor(async () => {
    const state = await evaluate<{ current: string | null; title: string }>(`(() => {
      const example = document.querySelector('[data-example="docs"]');
      const page = example?.querySelector('.home-docs__page:not([aria-hidden="true"])');
      return {
        current: example?.querySelector('.home-docs__nav-item[aria-current="page"]')?.textContent?.trim() ?? null,
        title: page?.querySelector('.home-docs__title')?.textContent?.trim() ?? '',
      };
    })()`);
    return state.current === 'Adipiscing' ? state : null;
  }, 3000, 'keyboard activation of the last TOC entry');
  assert.equal(returned.title, titles.at(-1), 'the last page stays shown after keyboard activation');
  assert.equal(Math.max(...heights) - Math.min(...heights), 0,
    `page switching keeps the sheet height exactly stable (${heights.map((h) => h.toFixed(2)).join('/')}px)`);
  await setViewport(390, 844);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const mobile = await evaluate<{
    overflow: boolean;
    activeBefore: string | null;
    buttons: number;
    height: number;
  }>(`(() => {
    const example = document.querySelector('[data-example="docs"]');
    const sheet = example?.querySelector('.home-docs__sheet');
    return {
      overflow: Boolean(sheet && sheet.scrollWidth > sheet.clientWidth + 1),
      activeBefore: example?.querySelector('.home-docs__nav-item[aria-current="page"]')?.textContent?.trim() ?? null,
      buttons: example?.querySelectorAll('.home-docs__nav-item').length ?? 0,
      height: sheet?.getBoundingClientRect().height ?? 0,
    };
  })()`);
  assert.equal(mobile.buttons, 4, 'mobile keeps every TOC entry');
  assert.equal(mobile.overflow, false, 'mobile docs sheet has no horizontal overflow');
  const mobileHeights = [mobile.height];
  const mobileIds = [await evaluate<string>(`document.querySelector('.home-docs__page:not([aria-hidden="true"]) .home-docs__figure')?.getAttribute('data-docs-motif') ?? ''`)];
  const mobileTitles = [await evaluate<string>(`document.querySelector('.home-docs__page:not([aria-hidden="true"]) .home-docs__title')?.textContent?.trim() ?? ''`)];
  for (let step = 1; step < mobile.buttons; step += 1) {
    const label = shell.buttons[step]?.text ?? '';
    await evaluate(`[...document.querySelectorAll('.home-docs__nav-item')][${step}].click()`);
    const next = await waitFor(async () => {
      const state = await evaluate<{ current: string | null; title: string; height: number; diagram: string }>(`(() => {
        const example = document.querySelector('[data-example="docs"]');
        const page = example?.querySelector('.home-docs__page:not([aria-hidden="true"])');
        return {
          current: example?.querySelector('.home-docs__nav-item[aria-current="page"]')?.textContent?.trim() ?? null,
          title: page?.querySelector('.home-docs__title')?.textContent?.trim() ?? '',
          height: example?.querySelector('.home-docs__sheet')?.getBoundingClientRect().height ?? 0,
          diagram: page?.querySelector('.home-docs__figure')?.getAttribute('data-docs-motif') ?? '',
        };
      })()`);
      return state.current === label ? state : null;
    }, 3000, `mobile TOC selects ${label}`);
    assert.notEqual(next.title, mobileTitles.at(-1), `mobile article title changes on ${label}`);
    mobileTitles.push(next.title);
    mobileHeights.push(next.height);
    mobileIds.push(next.diagram);
  }
  assert.notEqual(mobileTitles[2], titles[0], 'mobile selects another docs page');
  assert.equal(new Set(mobileIds).size, 4, `mobile shows a distinct diagram per page (${mobileIds.join(', ')})`);
  assert.equal(Math.max(...mobileHeights) - Math.min(...mobileHeights), 0,
    `mobile page switching keeps the sheet height exactly stable (${mobileHeights.map((h) => h.toFixed(2)).join('/')}px)`);
  assert.deepEqual(errors, []);
});

test('home: the use-case deck and prototype respond to their controls', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const deckSlide = `document.querySelector('[data-example="deck"] .home-deck__panel:not([aria-hidden="true"])')`;
  const deckCounter = `document.querySelector('[data-example="deck"] .home-deck__controls [data-component="Badge"]')`;
  const prototypeCard = `document.querySelector('[data-example="prototype"]')`;

  const firstSlide = await evaluate<string>(`${deckSlide}.textContent ?? ''`);
  await evaluate(`document.querySelector('[aria-label="Next slide"]').click()`);
  await waitFor(async () => {
    const text = await evaluate<string>(`${deckSlide}.textContent ?? ''`);
    return text !== firstSlide ? text : null;
  }, 3000, 'deck next slide');
  const counter = await evaluate<string>(`${deckCounter}.textContent ?? ''`);
  assert.match(counter, /2 \/ 3/, 'the deck counter follows the slide');

  const initial = await evaluate<{ boardHidden: boolean; detailHidden: boolean; rows: number; height: number; tiles: number[] }>(`(() => {
    const card = ${prototypeCard};
    return {
      boardHidden: card?.querySelector('.home-prototype__screen[aria-label="Board screen"]')?.getAttribute('aria-hidden') === 'true',
      detailHidden: card?.querySelector('.home-prototype__screen[aria-label="Detail screen"]')?.getAttribute('aria-hidden') === 'true',
      rows: card?.querySelectorAll('.home-prototype__task').length ?? 0,
      height: card?.getBoundingClientRect().height ?? 0,
      tiles: ['docs', 'deck', 'prototype'].map((kind) => document.querySelector(\`[data-example="\${kind}"]\`)?.getBoundingClientRect().height ?? 0),
    };
  })()`);
  assert.equal(initial.boardHidden, false, 'the prototype starts on the board');
  assert.equal(initial.detailHidden, true, 'the detail screen starts hidden');
  assert.equal(initial.rows, 3, 'the board lists every task');
  assert.ok(Math.max(...initial.tiles) - Math.min(...initial.tiles) < 1, 'the use-case tiles share one size');

  await evaluate(`[...document.querySelectorAll('[data-example="prototype"] .home-prototype__task')].find((b) => b.textContent?.includes('Sit amet consectetur')).click()`);
  const opened = await waitFor(async () => {
    const state = await evaluate<{ hidden: boolean; title: string; copy: string; focused: boolean; frameHeight: number }>(`(() => {
      const card = ${prototypeCard};
      const detail = card?.querySelector('.home-prototype__screen[aria-label="Detail screen"]');
      return {
        hidden: detail?.getAttribute('aria-hidden') === 'true',
        title: detail?.querySelector('.home-prototype__detail-title')?.textContent?.trim() ?? '',
        copy: detail?.querySelector('.home-prototype__detail-copy')?.textContent?.trim() ?? '',
        focused: document.activeElement?.classList.contains('home-prototype__back') ?? false,
        frameHeight: detail?.querySelector('.home-prototype__frame')?.getBoundingClientRect().height ?? 0,
      };
    })()`);
    return state.hidden === false && state.title === 'Sit amet consectetur' && state.focused ? state : null;
  }, 3000, 'prototype opens the selected task');
  assert.ok(opened.copy.length > 0, 'detail carries its copy');

  await evaluate(`document.querySelector('[data-example="prototype"] .home-prototype__toggle').click()`);
  await waitFor(async () => {
    const pressed = await evaluate<boolean>(`document.querySelector('[data-example="prototype"] .home-prototype__toggle')?.getAttribute('aria-pressed') === 'true'`);
    return pressed ? true : null;
  }, 3000, 'prototype toggles the task state');
  const toggleLabel = await evaluate<string>(`document.querySelector('[data-example="prototype"] .home-prototype__toggle')?.textContent?.trim() ?? ''`);
  assert.equal(toggleLabel, 'Amet consectetur', 'the toggle reflects the new state');
  const toggled = await evaluate<{ tileHeight: number; frameHeight: number }>(`(() => {
    const card = ${prototypeCard};
    const detail = card?.querySelector('.home-prototype__screen[aria-label="Detail screen"]');
    return {
      tileHeight: card?.getBoundingClientRect().height ?? 0,
      frameHeight: detail?.querySelector('.home-prototype__frame')?.getBoundingClientRect().height ?? 0,
    };
  })()`);
  assert.ok(Math.abs(toggled.tileHeight - initial.height) < 1, 'toggling keeps the tile height stable');
  assert.ok(Math.abs(toggled.frameHeight - opened.frameHeight) < 0.5, 'toggling keeps the detail frame height stable');

  await evaluate(`document.querySelector('[data-example="prototype"] .home-prototype__back').click()`);
  const returned = await waitFor(async () => {
    const state = await evaluate<{ open: boolean; row: string; focused: boolean; height: number }>(`(() => {
      const card = ${prototypeCard};
      const detail = card?.querySelector('.home-prototype__screen[aria-label="Detail screen"]');
      const row = [...(card?.querySelectorAll('.home-prototype__task') ?? [])].find((b) => b.textContent?.includes('Sit amet consectetur'));
      return {
        open: detail?.getAttribute('aria-hidden') === 'true',
        row: row?.textContent?.trim() ?? '',
        focused: Boolean(row && document.activeElement === row),
        height: card?.getBoundingClientRect().height ?? 0,
      };
    })()`);
    return state.open && state.row.includes('Ipsum') && state.focused ? state : null;
  }, 3000, 'prototype returns to the updated board');
  assert.ok(Math.abs(returned.height - initial.height) < 1, 'the prototype keeps one tile height across screens');

  const chrome = await evaluate<number>(`document.querySelectorAll('[data-example="prototype"] .home-prototype__bar, [data-example="prototype"] .home-prototype__foot, [data-example="prototype"] .home-prototype__frame-label').length`);
  assert.equal(chrome, 0, 'the prototype plate shows only the simulated screen');

  const icons = await evaluate<{ allIcon: boolean; before: boolean; after: boolean }>(`(() => {
    const plate = document.querySelector('[data-example="prototype"] .home-prototype');
    const svgs = [...(plate?.querySelectorAll('svg') ?? [])];
    const shown = (svg) => [...svg.querySelectorAll('use')]
      .filter((use) => getComputedStyle(use).display !== 'none')
      .map((use) => use.getAttribute('data-kit'));
    const current = document.documentElement.dataset.iconKit || 'phosphor';
    const before = svgs.map(shown);
    document.documentElement.dataset.iconKit = 'lucide';
    const after = svgs.map(shown);
    document.documentElement.dataset.iconKit = current;
    return {
      allIcon: svgs.length > 0 && svgs.every((svg) => svg.classList.contains('icon')),
      before: before.every((kits) => kits.length === 1 && kits[0] === current),
      after: after.every((kits) => kits.length === 1 && kits[0] === 'lucide'),
    };
  })()`);
  assert.equal(icons.allIcon, true, 'prototype icons use the shared icon class');
  assert.equal(icons.before, true, 'each prototype icon renders one glyph from the active kit');
  assert.equal(icons.after, true, 'switching the icon kit repaints every prototype icon');

  await setViewport(390, 844);
  await navigate('/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'mobile islands');
  const mobileInitial = await evaluate<{ tiles: number[]; height: number }>(`(() => {
    const card = ${prototypeCard};
    return {
      tiles: ['docs', 'deck', 'prototype'].map((kind) => document.querySelector(\`[data-example="\${kind}"]\`)?.getBoundingClientRect().height ?? 0),
      height: card?.getBoundingClientRect().height ?? 0,
    };
  })()`);
  assert.ok(Math.max(...mobileInitial.tiles) - Math.min(...mobileInitial.tiles) < 1, 'mobile use-case tiles share one size');
  await evaluate(`[...document.querySelectorAll('[data-example="prototype"] .home-prototype__task')].find((b) => b.textContent?.includes('Sit amet consectetur')).click()`);
  await waitFor(async () => {
    const open = await evaluate<boolean>(`document.querySelector('.home-prototype__screen[aria-label="Detail screen"]')?.getAttribute('aria-hidden') !== 'true'`);
    return open ? true : null;
  }, 3000, 'mobile prototype opens detail');
  await evaluate(`document.querySelector('[data-example="prototype"] .home-prototype__toggle').click()`);
  await waitFor(async () => {
    const state = await evaluate<{ pressed: boolean; height: number }>(`(() => {
      const card = ${prototypeCard};
      return {
        pressed: card?.querySelector('.home-prototype__toggle')?.getAttribute('aria-pressed') === 'true',
        height: card?.getBoundingClientRect().height ?? 0,
      };
    })()`);
    return state.pressed && Math.abs(state.height - mobileInitial.height) < 1 ? state : null;
  }, 3000, 'mobile prototype keeps one tile height through detail and toggle');
  assert.deepEqual(errors, []);
});

test('home: the deck holds its geometry while paging slides', async () => {
  const rects = `(() => {
    const card = document.querySelector('[data-example="deck"]');
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    return {
      card: box(card),
      stage: box(card?.querySelector('.home-example__stage')),
      plate: box(card?.querySelector('.home-deck__slide')),
      controls: box(card?.querySelector('.home-deck__controls')),
    };
  })()`;
  const activeText = `document.querySelector('[data-example="deck"] .home-deck__panel:not([aria-hidden="true"])')?.textContent ?? ''`;
  const layout = `(() => {
    const card = document.querySelector('[data-example="deck"]');
    const active = card?.querySelector('.home-deck__panel:not([aria-hidden="true"])');
    const plate = card?.querySelector('.home-deck__slide')?.getBoundingClientRect();
    const chart = active?.querySelector('.home-deck__chart');
    const art = chart?.getBoundingClientRect();
    const claim = active?.querySelector('.home-deck__claim')?.getBoundingClientRect();
    const canvas = chart?.querySelector('[role="img"]');
    const label = canvas?.getAttribute('aria-label')?.trim() ?? '';
    return {
      art: Boolean(art && art.width > 0 && art.height > 0),
      within: Boolean(art && plate && art.left >= plate.left - 1 && art.right <= plate.right + 1
        && art.top >= plate.top - 1 && art.bottom <= plate.bottom + 1),
      clear: Boolean(art && claim && art.top >= claim.bottom - 1),
      named: Boolean(label),
      label,
      size: art ? [Math.round(art.width), Math.round(art.height)] : null,
    };
  })()`;
  const kinds = ['Line graph', 'Bar chart', 'Pie chart'];
  try {
    for (const width of [1440, 390, 320]) {
      await setViewport(width, 900);
      await navigate('/');
      await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
      const first = await evaluate<Record<string, number[] | null>>(rects);
      assert.ok(first.card && first.stage && first.plate && first.controls, `${width}: deck parts render`);
      if (width === 1440) assert.ok(first.plate[2] > first.plate[3], '1440: the slide plate is landscape');
      let chartWidth: number | null = null;
      const assertChart = async (step: number): Promise<void> => {
        const probe = await evaluate<{
          art: boolean; within: boolean; clear: boolean; named: boolean; label: string; size: [number, number] | null;
        }>(layout);
        assert.equal(probe.art, true, `${width}: slide ${step} shows its chart`);
        assert.equal(probe.within, true, `${width}: slide ${step} keeps its chart inside the plate`);
        assert.equal(probe.clear, true, `${width}: slide ${step} keeps its chart clear of the claim`);
        assert.equal(probe.named, true, `${width}: slide ${step} names its chart`);
        assert.ok(probe.label.startsWith(kinds[step - 1] ?? ''), `${width}: slide ${step} names its chart kind`);
        const currentWidth = probe.size?.[0] ?? null;
        if (chartWidth === null) chartWidth = currentWidth;
        else assert.equal(currentWidth, chartWidth, `${width}: slide ${step} keeps the chart width`);
      };
      await assertChart(1);
      let previous = await evaluate<string>(activeText);
      for (let step = 2; step <= 3; step += 1) {
        await evaluate(`document.querySelector('[aria-label="Next slide"]').click()`);
        const current = await waitFor(async () => {
          const text = await evaluate<string>(activeText);
          return text !== previous ? text : null;
        }, 3000, `${width}: slide ${step}`);
        previous = current;
        const next = await evaluate<Record<string, number[] | null>>(rects);
        assert.deepEqual(next, first, `${width}: slide ${step} keeps the card, plate, and controls in place`);
        await assertChart(step);
        const exposed = await evaluate<number>(`document.querySelectorAll('[data-example="deck"] .home-deck__panel:not([aria-hidden="true"])').length`);
        assert.equal(exposed, 1, `${width}: one slide is exposed to the accessibility tree`);
      }
    }
  } finally {
    await setViewport(1440, 900);
  }
});

test('law: a surface is one box that centres its own content', async () => {
  /* A painted pseudo cannot hold the label it describes, so its content lives
     in a second box and every relation between the two becomes a literal.
     A pill is the shape where that drift is visible first: the cap reaches
     past the inline pad and the icon loses the caption line. */
  await setViewport(1440, 900);
  const surfaces = [
    ...routes
      .filter((route) => route.kind === 'catalog-component')
      .map((route) => ({ path: route.path, selector: '.ds-demo > *' })),
  ];
  for (const { path: routePath, selector } of surfaces) {
    await navigate(routePath);
    /* The home boot can repaint once under a stored brand, so the read polls the
       whole surface list instead of sampling a live document between frames. */
    const found = await waitFor(() => evaluate<SurfaceProbe[] | null>(`(() => {
      const roots = [...document.querySelectorAll(${JSON.stringify(selector)})];
      if (roots.length === 0) return null;
      return roots.map((root) => {
      const box = root.getBoundingClientRect();
      const cs = getComputedStyle(root);
      const before = getComputedStyle(root, '::before');
      const border = parseFloat(cs.borderTopWidth) || 0;
      return {
        tag: root.tagName,
        classes: root.className,
        height: box.height,
        radius: parseFloat(cs.borderTopLeftRadius) || 0,
        inline: (parseFloat(cs.paddingInlineStart) || 0) + (parseFloat(cs.borderInlineStartWidth) || 0),
        paintedPseudo: before.content !== 'none'
          && before.backgroundImage !== 'none'
          && parseFloat(before.borderTopWidth) > 0,
        centre: (box.top + box.bottom) / 2,
        contentTop: box.top + border,
        contentBottom: box.bottom - (parseFloat(cs.borderBottomWidth) || 0),
        kids: [...root.children].map((kid) => {
          const k = kid.getBoundingClientRect();
          return { height: k.height, centre: (k.top + k.bottom) / 2 };
        }),
      };
      });
    })()`), 5000, `${routePath} surface (${selector})`);
    for (const surface of found) {
      const label = `${routePath} ${surface.classes || surface.tag}`;
      assert.equal(surface.paintedPseudo, false, `${label}: a surface is an element, not a painted pseudo`);
      /* A bordered capsule is one hairline less than half its height: the plate
         adds its ring outside the radius. 1.5px still excludes a rounded rect. */
      if (!(surface.height > 0 && surface.radius >= surface.height / 2 - 1.5)) continue;
      assert.ok(surface.inline >= surface.height / 2 - 1.5,
        `${label}: a pill's inline pad clears its cap (${surface.inline} of ${surface.height / 2})`);
      const centre = (surface.contentTop + surface.contentBottom) / 2;
      for (const kid of surface.kids) {
        if (kid.height === 0) continue;
        assert.ok(Math.abs(kid.centre - centre) <= 0.5,
          `${label}: content centres on the paint box (${kid.centre} of ${centre})`);
      }
    }
  }
  await setViewport(1280, 900);
});

test('design system: the story previews four tiers and hydrates the lab', async () => {
  await navigate('/design-system/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  await waitFor(() => evaluate('document.querySelectorAll("#kit a[href^=\\"/design-system/components/\\"]:not([href=\\"/design-system/components/\\"])").length === 4'), 5000, 'tier previews');
  const page = await evaluate<StoryProbe>(`({
    title: document.title,
    h1: document.querySelector('h1')?.textContent,
    tiers: [...document.querySelectorAll('#kit [data-component="Card"] h3')]
      .map((n) => n.textContent)
      .filter((label) => ${JSON.stringify(TIERS.map((tier) => tier.label))}.includes(label)),
    badges: document.querySelectorAll('#top [data-component="Badge"]').length,
    lab: Boolean(document.querySelector('[data-island="lab"]'))
  })`);
  assert.match(page.title, /design system/i);
  assert.equal(page.h1, 'A design system agents can change safely.');
  assert.deepEqual(page.tiers, TIERS.map((tier) => tier.label));
  assert.equal(page.badges, 3);
  assert.equal(page.lab, true);
  assert.deepEqual(errors, []);
});

test('design system components: the catalog groups every piece into four tiers', async () => {
  await navigate('/design-system/components/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  const catalog = await evaluate<CatalogProbe>(`({
    h1: document.querySelector('h1')?.textContent,
    tiers: [...document.querySelectorAll('#main h2:not(.docs-search-title)')].map((n) => n.textContent),
    cards: [...document.querySelectorAll('#main .surface-card-link h3')].map((n) => n.textContent),
    hrefs: [...document.querySelectorAll('#main .page-section__body a.surface-card-link')].map((a) => a.getAttribute('href')),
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
    const page = await evaluate<TierPageProbe>(`({
      h1: document.querySelector('h1')?.textContent,
      cards: [...document.querySelectorAll('#main .surface-card-link')].map((a) => a.getAttribute('href')),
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
  const button = await evaluate<ButtonPageProbe>(`({
    h1: document.querySelector('h1')?.textContent,
    specimen: document.querySelectorAll('.ds-demo').length,
    sections: [...document.querySelectorAll('#main .surface-doc-block > h2')].map((n) => n.textContent),
    trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent)
  })`);
  assert.equal(button.h1, 'Button');
  assert.equal(button.specimen, 1, 'the component page renders its specimen');
  assert.deepEqual(button.sections, ['Specimen', 'Props', 'Parts', 'Seams', 'Accessibility', 'Related']);
  assert.deepEqual(button.trail, ['Docs', 'Design system', 'Components', 'Blocks', 'Button']);
  assert.deepEqual(errors, []);
});

/* The kit's one tabbed view: one selection, one roving focus stop, and an axis
   that follows the declared side. The panel is labelled by the tab that chose
   it, so paint and the accessibility tree cannot disagree. */
test('tabs: one selected tab, the arrow key moves it, and the side sets the axis', async () => {
  await navigate('/design-system/components/tabs/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');

  const read = () => evaluate<{ selected: string[]; selectedId: string; labelledBy: string | null; orientation: string | null; panel: string }>(`(() => {
    const root = document.querySelector('[data-island="tabs-demo"]');
    const list = root.querySelector('[role="tablist"]');
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const panel = root.querySelector('[role="tabpanel"]');
    const on = tabs.filter((tab) => tab.getAttribute('aria-selected') === 'true');
    return {
      selected: on.map((tab) => tab.textContent),
      selectedId: on[0]?.id ?? '',
      labelledBy: panel?.getAttribute('aria-labelledby') ?? null,
      orientation: list.getAttribute('aria-orientation'),
      panel: panel?.textContent ?? ''
    };
  })()`);

  const start = await read();
  assert.deepEqual(start.selected, ['Tokens'], 'one tab starts selected');
  assert.equal(start.labelledBy, start.selectedId, 'the panel is named by the selected tab');
  assert.equal(start.orientation, 'horizontal');
  assert.match(start.panel, /one place/);

  await evaluate(`document.querySelector('[data-island="tabs-demo"] [role="tab"][aria-selected="true"]').focus()`);
  const key = async (name: string) => { await activePage().keyboard.press(name); };
  await key('ArrowRight');
  await waitFor(async () => (await read()).selected[0] === 'Parts', 3000, 'the arrow selected the next tab');
  assert.match((await read()).panel, /One recipe per control/);

  await key('End');
  await waitFor(async () => (await read()).selected[0] === 'Pages', 3000, 'End selected the last tab');
  await key('Home');
  await waitFor(async () => (await read()).selected[0] === 'Tokens', 3000, 'Home selected the first tab');

  await evaluate(`[...document.querySelectorAll('[data-island="tabs-demo"] button[aria-pressed]')].find((b) => b.textContent === 'left').click()`);
  await waitFor(async () => (await read()).orientation === 'vertical', 3000, 'the side sets the orientation');
  assert.deepEqual((await read()).selected, ['Tokens'], 'the side change keeps the selection');

  /* The narrow specimen is inside the same island: it must answer a key too,
     or a docs reader meets a dead strip. */
  await evaluate(`document.querySelector('.ds-tabs-narrow [role="tab"][aria-selected="true"]').focus()`);
  await key('ArrowDown');
  await waitFor(
    async () => (await evaluate(`document.querySelector('.ds-tabs-narrow [role="tab"][aria-selected="true"]')?.textContent`)) === 'Search',
    3000,
    'the narrow instance is live'
  );
  assert.deepEqual(errors, []);
});

/* The story is skimmed by its own headings. Pin the chain, so a later section
   cannot silently break the narrative order. */
test('design system: the story keeps its spine and points to the reference', async () => {
  await navigate('/design-system/');
  const story = await evaluate<StorySpineProbe>(`({
    spine: [...document.querySelectorAll('#main .page-section:not(#next) h2')].map((n) => n.textContent),
    close: document.querySelector('#next h2')?.textContent,
    tree: [...document.querySelectorAll('.docs-tree a')]
      .filter((a) => !a.closest('.docs-tree-sections')).map((a) => a.textContent),
    active: document.querySelector('.docs-tree a[aria-current="page"]')?.textContent,
    reference: document.querySelector('#top a[href="/design-system/reference/"]')?.getAttribute('href'),
    nav: document.querySelector('.nav-links a[aria-current="page"]')?.textContent
  })`);
  assert.deepEqual(story.spine, ['Agent interfaces drift.', 'Six rules, three properties.',
    'Two hues in. One computed sheet out.', 'Blocks, structures, compositions, pages.',
    'Change one owner, not the copy.']);
  assert.equal(story.close, 'Every claim here has a gate.');
  assert.deepEqual(story.tree, ['Surface compiler', 'Design system',
    'Components', 'Reference', 'Brands', 'Diagrams', 'Engine', 'Development process', 'Batch orchestration']);
  assert.equal(story.active, 'Design system');
  assert.equal(story.reference, '/design-system/reference/');
  assert.equal(story.nav, 'Docs');
  assert.deepEqual(errors, []);
});

test('design system reference: six domains and page headings in the tree', async () => {
  await navigate('/design-system/reference/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  const page = await evaluate<ReferencePageProbe>(`({
    h1: document.querySelector('h1')?.textContent,
    domains: [...document.querySelectorAll('#main h2:not(.docs-search-title)')].map((n) => n.textContent),
    links: [...document.querySelectorAll('#main a')].map((a) => a.getAttribute('href')),
    nav: document.querySelector('.nav-links a[aria-current="page"]')?.textContent
  })`);
  assert.equal(page.h1, 'The sheet, unfolded.');
  assert.deepEqual(page.domains, ['Values', 'Rules', 'Seams', 'Customize', 'Agent', 'Operating']);
  assert.ok(page.links.length >= 24, `expected the domain map, got ${page.links.length}`);
  assert.ok(page.links.includes('/design-system/reference/rules/#design-rules'), 'the map reaches a leaf');
  assert.equal(page.nav, 'Docs');

  await navigate('/design-system/reference/values/');
  const values = await evaluate<ValuesPageProbe>(`({
    h1: document.querySelector('h1')?.textContent,
    links: [...document.querySelectorAll('.docs-tree-sections a')].map((a) => a.getAttribute('href')),
    nested: Boolean(document.querySelector('.docs-tree a[aria-current="page"]')
      ?.closest('li')?.querySelector(':scope > .docs-tree-sections a[href="#type"]')),
    extras: document.querySelectorAll('.docs-toc, .document-frame__toc').length,
    tables: document.querySelectorAll('main table').length
  })`);
  assert.equal(values.h1, 'Values');
  assert.ok(values.nested, 'page headings nest under the current tree leaf');
  assert.equal(values.extras, 0, 'the page carries no second TOC block');
  assert.ok(values.links.includes('#type'), 'the tree names the type block');
  assert.ok(values.tables >= 4, `expected value tables, got ${values.tables}`);
  const landed = await evaluate<AnchoredProbe>(`(async () => {
    const link = [...document.querySelectorAll('.docs-tree-sections a')].at(-1);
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

/* The page outline is a second, quieter location state under the route leaf.
   One heading is marked, scrolling never writes the URL, and the route leaf
   keeps its own `page` state. */
test('docs: the tree marks the heading at the reading line', async () => {
  await navigate('/design-system/reference/values/');
  const read = () => evaluate<SectionLocationProbe>(`({
    current: [...document.querySelectorAll('.docs-tree-sections a[aria-current="location"]')]
      .map((a) => a.getAttribute('href')),
    route: document.querySelector('.docs-tree a[aria-current="page"]')?.textContent ?? null,
    hash: location.hash
  })`);
  const scrollTo = async (id: string): Promise<void> => {
    const found = await evaluate<boolean>(`(() => {
      const target = document.getElementById(${JSON.stringify(id)});
      if (!target) return false;
      target.scrollIntoView({ block: 'start' });
      return true;
    })()`);
    assert.ok(found, `missing heading ${id}`);
    await waitFor(() => evaluate<boolean>(`(() => {
      const target = document.getElementById(${JSON.stringify(id)});
      if (!target) return false;
      const top = target.getBoundingClientRect().top;
      const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      return Math.abs(top - pad - margin) <= 2;
    })()`), 4000, `${id} scroll settle`);
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
  };

  await scrollTo('colour');
  const middle = await read();
  assert.deepEqual(middle.current, ['#colour'], 'the scrolled heading is the one location');
  assert.equal(middle.route, 'Values', 'the route leaf keeps page state');
  assert.equal(middle.hash, '', 'scrolling never writes history');

  await scrollTo('surfaces');
  const last = await read();
  assert.deepEqual(last.current, ['#surfaces'], 'the bottom section is current at the bottom');
  assert.equal(last.route, 'Values');

  await evaluate(`document.querySelector('.docs-tree-sections a[href="#tokens"]').click()`);
  await waitFor(
    () => evaluate(`document.querySelector('.docs-tree-sections a[aria-current="location"]')
      ?.getAttribute('href') === '#tokens'`),
    4000, 'clicked heading current',
  );
  const clicked = await read();
  assert.deepEqual(clicked.current, ['#tokens'], 'a clicked heading becomes current');
  assert.equal(clicked.hash, '#tokens');
  assert.deepEqual(errors, []);
});

test('docs: the hub names every document and the header marks Docs', async () => {
  await navigate('/docs/');
  const hub = await evaluate<HubProbe>(`({
    h1: document.querySelector('h1')?.textContent,
    documents: [...document.querySelectorAll('#map [data-component="Card"] h3')].map((n) => n.textContent),
    journeys: [...document.querySelectorAll('#journeys [data-component="Card"] h3')].map((n) => n.textContent),
    doors: [...document.querySelectorAll('#map a')].map((a) => a.getAttribute('href')),
    trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent),
    nav: document.querySelector('.nav-links a[aria-current="page"]')?.textContent,
    current: [...document.querySelectorAll('.docs-tree a[aria-current="page"]')].map((a) => a.textContent)
  })`);
  assert.equal(hub.h1, 'Three layers, one discipline.');
  assert.deepEqual(hub.documents, ['Surface compiler', 'Design system', 'Diagrams', 'Engine', 'Development process', 'Batch orchestration']);
  for (const door of ['/surface/', '/design-system/', '/diagrams/', '/engine/', '/process/', '/batch/']) {
    assert.ok(hub.doors.includes(door), `missing door ${door}`);
  }
  assert.deepEqual(hub.journeys, ['Build a surface', 'Change it safely', 'Read the system', 'Run the build loop', 'Scale agent fleets']);
  assert.deepEqual(hub.trail, [], 'a lone hub crumb is hidden');
  assert.equal(hub.nav, 'Docs');
  assert.deepEqual(hub.current, [], 'the tree does not repeat the docs root');
  assert.deepEqual(errors, []);
});

test('docs: search opens by keyboard, finds results, and closes on a same-page result', async () => {
  await navigate('/design-system/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  assert.notEqual(await evaluate<string>('getComputedStyle(document.querySelector(".docs-search")).display'), 'none',
    'the trigger appears once the island is live');
  /* Keyboard open: meta/ctrl+K must open the dialog and land focus in the input. */
  await evaluate("(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true })); })()");
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog").open'), 3000, 'dialog opened by keyboard');
  assert.equal(
    await evaluate<boolean>('document.activeElement === document.querySelector(".docs-search-input")'),
    true,
    'focus lands in the search input',
  );
  const type = (value: string): Promise<unknown> => evaluate(`(() => {
    const input = document.querySelector('.docs-search-input');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

  await type('Button');
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-results a").length > 0'), 3000, 'page results');
  const pages = await evaluate<string[]>('[...document.querySelectorAll(".docs-search-results a")].map((a) => a.getAttribute("href"))');
  assert.ok(pages.includes('/design-system/components/button/'), 'the component page is a result');

  await type('Design system');
  await waitFor(() => evaluate('[...document.querySelectorAll(".docs-search-results a")].some((a) => a.getAttribute("href") === "/design-system/")'), 3000, 'matching page');
  const ranked = await evaluate<string[]>('[...document.querySelectorAll(".docs-search-results a")].map((a) => a.getAttribute("href"))');
  assert.ok(ranked.includes('/design-system/'), 'sections do not crowd out the matching page');
  assert.ok(ranked.every((href, i) => !href.includes('#') || ranked.slice(i).every((next) => next.includes('#'))),
    'matching pages precede sections');

  await type('Override ladder');
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-results a").length > 0'), 3000, 'section results');
  const sections = await evaluate<string[]>('[...document.querySelectorAll(".docs-search-results a")].map((a) => a.getAttribute("href"))');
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
    const prevented = await evaluate<boolean>(`(() => {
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
  const samePage = await evaluate<{ hash: string; inDialog: boolean }>(`({ hash: location.hash, inDialog: Boolean(document.activeElement?.closest('dialog')) })`);
  assert.equal(samePage.hash, '#principles', 'the page lands on the section anchor');
  assert.equal(samePage.inDialog, false, 'focus leaves the dialog');

  await evaluate('document.querySelector(".docs-search").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog").open'), 5000, 'dialog reopened');
  assert.equal(
    await evaluate<string>('document.querySelector(".docs-search-input").value'),
    '',
    'a fresh open starts with an empty query',
  );
  /* A visible close control dismisses for pointer, touch, and AT readers;
     focus returns to the trigger without scrolling off the anchor. */
  assert.equal(
    await evaluate<string | null>('document.querySelector(".docs-search-close")?.textContent'),
    'Close',
    'a visible close control names its job',
  );
  await evaluate('document.querySelector(".docs-search-close").click()');
  await waitFor(() => evaluate('!document.querySelector(".docs-search-dialog").open'), 3000, 'dialog closed');
  assert.equal(
    await evaluate<boolean>('document.activeElement === document.querySelector(".docs-search")'),
    true,
    'focus returns to the trigger on close',
  );
  assert.deepEqual(errors, []);
});

test('docs: search lives in the top nav, groups results, and recovers from no match', async () => {
  await setViewport(1440, 900);
  await navigate('/design-system/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const trigger = await evaluate<{
    inNav: boolean; inBar: boolean; tag: string; height: number; shortcut: string | null;
    haspopup: string | null; keyshortcuts: string | null; text: string; label: string; name: string | null;
  }>(`(() => {
    const element = document.querySelector('.docs-search');
    const box = element.getBoundingClientRect();
    return {
      inNav: Boolean(document.querySelector('.nav .docs-search')),
      inBar: Boolean(document.querySelector('.docs-bar .docs-search')),
      tag: element.tagName,
      height: box.height,
      shortcut: document.querySelector('.docs-search kbd')?.textContent ?? null,
      haspopup: element.getAttribute('aria-haspopup'),
      keyshortcuts: element.getAttribute('aria-keyshortcuts'),
      text: element.textContent ?? '',
      label: element.querySelector('[data-type-part="label"]')?.textContent ?? '',
      name: element.getAttribute('aria-label'),
    };
  })()`);
  assert.equal(trigger.inNav, true, 'the search trigger lives in the top nav');
  assert.equal(trigger.inBar, false, 'the docs bar no longer owns search');
  assert.equal(trigger.tag, 'BUTTON', 'the trigger is a command button, not an input');
  assert.equal(trigger.name, `${trigger.label} ${trigger.shortcut}`, 'the accessible name contains the visible label and shortcut');
  assert.ok(trigger.height >= 44, `the header trigger meets the touch floor (${trigger.height})`);
  assert.ok(trigger.shortcut === '⌘K' || trigger.shortcut === 'Ctrl K', 'the shortcut names the platform');
  assert.equal(trigger.haspopup, 'dialog', 'the trigger announces the palette');
  assert.match(trigger.keyshortcuts ?? '', /Meta\+K/, 'the shortcut is announced to assistive technology');

  await evaluate('document.querySelector(".docs-search").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog").open'), 3000, 'search dialog');

  const placement = await evaluate<{ top: number; left: number; right: number; nav: number; width: number }>(`(() => {
    const dialog = document.querySelector('.docs-search-dialog').getBoundingClientRect();
    return {
      top: dialog.top,
      left: dialog.left,
      right: dialog.right,
      nav: document.querySelector('.nav').getBoundingClientRect().height,
      width: innerWidth,
    };
  })()`);
  assert.ok(placement.top >= placement.nav, `the palette clears the fixed header (${placement.top} < ${placement.nav})`);
  assert.ok(Math.abs((placement.left + placement.right) / 2 - placement.width / 2) <= 1, 'the palette centers under the header');
  assert.deepEqual(
    await evaluate<string[]>('[...document.querySelectorAll(".docs-search-group-label")].map((node) => node.textContent)'),
    ['Pages'],
    'an empty query offers pages instead of a blank panel',
  );
  assert.ok(await evaluate<boolean>('document.querySelectorAll(".docs-search-results a").length > 0'), 'suggestions paint before typing');

  const type = (value: string): Promise<unknown> => evaluate(`(() => {
    const input = document.querySelector('.docs-search-input');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

  await type('Button');
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-results a").length > 0'), 3000, 'grouped results');
  const grouped = await evaluate<{
    groups: string[]; roles: string[]; selected: number; active: string | null;
    role: string | null; controls: string | null; status: string;
  }>(`(() => {
    const input = document.querySelector('.docs-search-input');
    const options = [...document.querySelectorAll('.docs-search-results a')];
    return {
      groups: [...document.querySelectorAll('.docs-search-group-label')].map((node) => node.textContent),
      roles: [...new Set(options.map((node) => node.getAttribute('role')))],
      selected: options.filter((node) => node.getAttribute('aria-selected') === 'true').length,
      active: input.getAttribute('aria-activedescendant'),
      role: input.getAttribute('role'),
      controls: input.getAttribute('aria-controls'),
      status: document.querySelector('[role="status"]')?.textContent ?? '',
    };
  })()`);
  assert.deepEqual(grouped.groups, ['Pages', 'Sections'], 'results are grouped by kind');
  assert.deepEqual(grouped.roles, ['option'], 'every result exposes the option role');
  assert.equal(grouped.selected, 1, 'one option is active');
  assert.equal(grouped.role, 'combobox', 'the field exposes combobox semantics');
  assert.equal(grouped.controls, 'docs-search-results', 'the field names its listbox');
  assert.match(grouped.status, /\d+ results/, 'the live region announces the count');
  assert.equal(grouped.active, 'docs-search-option-0', 'the active option is named on the input');

  await evaluate("document.querySelector('.docs-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))");
  await waitFor(() => evaluate('document.querySelector(".docs-search-input").getAttribute("aria-activedescendant") === "docs-search-option-1"'), 2000, 'arrow moves active option');

  await type('zzzzqqq');
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-actions a, .docs-search-actions button").length >= 2'), 3000, 'recovery actions');
  const recovery = await evaluate<{ text: string; actions: number }>(`({
    text: document.querySelector('.docs-search-empty')?.textContent ?? '',
    actions: document.querySelectorAll('.docs-search-actions a, .docs-search-actions button').length,
  })`);
  assert.match(recovery.text, /No page matches/, 'no-match explains the miss');
  assert.ok(recovery.actions >= 2, 'no-match offers two paths forward');
  await evaluate('document.querySelector(".docs-search-actions button").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-search-input").value === ""'), 2000, 'clear resets the query');
  assert.deepEqual(errors, []);
});

test('docs: one trail, one current leaf, and Docs current on every document route', async () => {
  const pages = ['/surface/', '/surface/architecture/', '/surface/safety/',
    '/design-system/', '/design-system/components/', '/design-system/components/blocks/',
    '/design-system/components/button/',
    '/design-system/components/structures/', '/design-system/components/compositions/',
    '/design-system/reference/', '/design-system/reference/values/',
    '/design-system/reference/operating/', '/design-system/brands/'];
  for (const pathName of pages) {
    await navigate(pathName);
    const doc = await evaluate<DocRouteProbe>(`({
      nav: [...document.querySelectorAll('.nav-links a')].filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent),
      trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent),
      current: [...document.querySelectorAll('.docs-tree a[aria-current="page"]')].map((a) => a.textContent),
      inPath: [...document.querySelectorAll('.docs-tree a[data-in-path]')].map((a) => a.textContent),
      treeVisible: [...document.querySelectorAll('.docs-tree > ul > li > a')].length,
      sticky: getComputedStyle(document.querySelector('.document-frame__aside')).position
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
  const blocks = await evaluate<BlocksProbe>(`({
    trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent),
    current: document.querySelector('.docs-trail [aria-current="page"]')?.textContent,
    inPath: [...document.querySelectorAll('.docs-tree a[data-in-path]')].map((a) => a.textContent)
  })`);
  assert.deepEqual(blocks.trail, ['Docs', 'Design system', 'Components', 'Blocks']);
  assert.equal(blocks.current, 'Blocks', 'the last crumb is the location');
  assert.deepEqual(blocks.inPath, ['Design system', 'Components'], 'the ancestors are on the path');
});

test('docs: the tree is a phone sheet that names the page', async () => {
  await setViewport(375, 812);
  await navigate('/design-system/components/blocks/');
  const closed = await evaluate<MenuClosedProbe>(`({
    open: document.querySelector('.docs-panel')?.matches(':popover-open') ?? false,
    trigger: document.querySelector('.docs-menu-toggle')?.getBoundingClientRect().height,
    search: document.querySelector('.docs-search')?.getBoundingClientRect().height,
    label: document.querySelector('.docs-menu-current')?.textContent,
    visible: document.querySelector('.docs-tree').getClientRects().length > 0,
    nav: [...document.querySelectorAll('.nav-links a')].map((a) => ({
      label: a.textContent.trim() || a.getAttribute('aria-label'),
      current: a.getAttribute('aria-current') === 'page',
      shown: a.getClientRects().length > 0
    }))
  })`);
  assert.equal(closed.open, false, 'the sheet starts closed');
  assert.equal(closed.label, 'Blocks', 'the trigger names the page');
  assert.ok(closed.trigger >= 44, `the trigger is a touch target (${closed.trigger})`);
  assert.ok(closed.search >= 44, `the search trigger is a touch target (${closed.search})`);
  assert.equal(closed.visible, false, 'the closed sheet paints no tree');
  /* The header keeps both doors on a phone. A rule that hides them removes the
     only way to leave a document from a document. */
  assert.deepEqual(closed.nav.map((item) => item.label), ['Docs', 'Merlin on GitHub'],
    'the header carries both doors at phone width');
  assert.ok(closed.nav.every((item) => item.shown), 'every header door is visible');
  assert.deepEqual(closed.nav.filter((item) => item.current).map((item) => item.label), ['Docs'],
    'the header marks the docs door');

  await evaluate('document.querySelector(".docs-menu-toggle").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-panel")?.matches(":popover-open") === true'), 3000, 'docs sheet opens');
  const opened = await evaluate<MenuOpenedProbe>(`({
    open: document.querySelector('.docs-panel').matches(':popover-open'),
    rows: document.querySelectorAll('.docs-tree a').length,
    shortest: Math.min(...[...document.querySelectorAll('.docs-tree a')]
      .filter((a) => a.getClientRects().length > 0)
      .map((a) => a.getBoundingClientRect().height)),
    current: [...document.querySelectorAll('.docs-tree a[aria-current="page"]')].map((a) => a.textContent),
    repeated: document.querySelectorAll('.docs-tree-sections').length,
    close: document.querySelector('.docs-panel-close')?.getBoundingClientRect().height,
    role: document.querySelector('.docs-panel')?.getAttribute('role'),
    expanded: document.querySelector('.docs-menu-toggle')?.getAttribute('aria-expanded')
  })`);
  assert.equal(opened.open, true, 'a tap opens the sheet');
  assert.equal(opened.rows, 13 + TIER_COUNT('blocks'), 'the trail, the sibling tiers, and the block rows');
  assert.ok(opened.shortest >= 44, `every row is a touch target (${opened.shortest})`);
  assert.ok((opened.close ?? 0) >= 44, `the close control is a touch target (${opened.close})`);
  assert.equal(opened.role, 'dialog', 'the open sheet announces itself as a dialog');
  assert.equal(opened.expanded, 'true', 'the trigger reports its state');
  assert.deepEqual(opened.current, ['Blocks']);
  assert.equal(opened.repeated, 0, 'a route child is not repeated as an in-page anchor');

  await evaluate('document.querySelector(".docs-panel-close").click()');
  await waitFor(() => evaluate('!document.querySelector(".docs-panel")?.matches(":popover-open")'), 3000, 'docs sheet closes');
  const closedAgain = await evaluate<{ focus: string; expanded: string | null }>(`({
    focus: document.activeElement?.className ?? '',
    expanded: document.querySelector('.docs-menu-toggle')?.getAttribute('aria-expanded')
  })`);
  assert.equal(closedAgain.focus, 'docs-menu-toggle', 'focus returns to the trigger');
  assert.equal(closedAgain.expanded, 'false', 'the trigger clears its state');
  assert.deepEqual(errors, []);
  await setViewport(1440, 900);
});

test('docs: header and compact bar keep one row of touch targets', async () => {
  const failures: string[] = [];
  for (const [width, height] of [[320, 568], [375, 812], [768, 1024], [1024, 900], [1440, 900]] as const) {
    await setViewport(width, height);
    await navigate('/design-system/components/blocks/');
    await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
    const layout = await evaluate<{
      overflow: number; nav: number; controls: Array<{ name: string; w: number; h: number; top: number; bottom: number; left: number; right: number }>;
      bar: { h: number; top: number }; search: { h: number; top: number } | null; searchInNav: boolean;
      toggle: { h: number; top: number } | null; trail: { h: number }; trailLink: { h: number } | null;
    }>(`(() => {
      const box = (selector) => {
        const el = document.querySelector(selector);
        if (!el || !el.getClientRects().length) return null;
        const r = el.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      };
      const nav = document.querySelector('.nav').getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        nav: Math.round(nav.height),
        controls: [...document.querySelectorAll('.nav a, .nav button')].map((el) => {
          const r = el.getBoundingClientRect();
          return { name: (el.textContent || el.getAttribute('aria-label') || '').trim(), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) };
        }),
        bar: box('.docs-bar'),
        search: box('.docs-search'),
        searchInNav: Boolean(document.querySelector('.nav .docs-search')),
        toggle: box('.docs-menu-toggle'),
        trail: box('.docs-trail'),
        trailLink: box('.docs-trail a'),
      };
    })()`);
    const at = `${width}x${height}`;
    if (layout.overflow > 1) failures.push(`${at}: horizontal overflow ${layout.overflow}`);
    for (const control of layout.controls) {
      const name = control.name.slice(0, 24);
      if (control.w < 44 || control.h < 44) failures.push(`${at}: header ${name} ${control.w}x${control.h}`);
      if (control.top < -1 || control.bottom > layout.nav + 1) failures.push(`${at}: header ${name} clipped (${control.top}-${control.bottom} in ${layout.nav})`);
      if (control.left < -1 || control.right > width + 1) failures.push(`${at}: header ${name} outside width (${control.left}-${control.right} in ${width})`);
    }
    if ((layout.trailLink?.h ?? 0) < 44) failures.push(`${at}: trail link ${layout.trailLink?.h}`);
    if (layout.trailLink && layout.trail.h > layout.trailLink.h + 1) {
      failures.push(`${at}: trail wrapped (${layout.trail.h} vs ${layout.trailLink.h})`);
    }
    if (!layout.search || !layout.searchInNav) failures.push(`${at}: header search trigger missing`);
    if (width <= 1024) {
      if (!layout.toggle) failures.push(`${at}: docs bar control missing`);
      else {
        if (layout.toggle.h < 44) failures.push(`${at}: docs bar control ${layout.toggle.h}`);
        if (layout.bar.h > 49) failures.push(`${at}: docs bar grew to ${layout.bar.h}`);
      }
    }
  }
  assert.deepEqual(failures, [], failures.slice(0, 20).join('\n'));
  await setViewport(1440, 900);
});

test('docs: the search sheet anchors under the phone chrome', async () => {
  await setViewport(375, 812);
  await navigate('/design-system/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  await evaluate('document.querySelector(".docs-search").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog").open'), 3000, 'search dialog');
  await evaluate(`(() => {
    const input = document.querySelector('.docs-search-input');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, 'Button');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-results a").length > 0'), 3000, 'results');
  const sheet = await evaluate<{
    dialog: { top: number; bottom: number; left: number; right: number };
    close: number; input: number; row: number; nav: number; title: number; width: number; height: number;
  }>(`(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    const heading = document.querySelector('.docs-search-title');
    return {
      dialog: box('.docs-search-dialog'),
      close: box('.docs-search-close').h,
      input: box('.docs-search-input').h,
      row: box('.docs-search-results a').h,
      title: heading ? heading.getBoundingClientRect().height : 0,
      nav: document.querySelector('.nav').getBoundingClientRect().height,
      width: innerWidth,
      height: innerHeight,
    };
  })()`);
  assert.ok(sheet.dialog.top >= sheet.nav, `the sheet clears the fixed header (${sheet.dialog.top} < ${sheet.nav})`);
  assert.ok(sheet.dialog.left >= 0 && sheet.dialog.right <= sheet.width + 1, 'the sheet fits the phone width');
  assert.ok(sheet.dialog.bottom <= sheet.height + 1, 'the sheet stays inside the viewport');
  assert.ok(sheet.close >= 44 && sheet.input >= 44 && sheet.row >= 44,
    `search controls are touch targets (${sheet.close}/${sheet.input}/${sheet.row})`);
  assert.ok(sheet.title >= 16, 'the search sheet names itself visibly');
  assert.deepEqual(errors, []);
  await setViewport(1440, 900);
});

test('docs: page headings live in the phone sheet under the current page', async () => {
  await setViewport(375, 812);
  await navigate('/design-system/components/button/');
  const closed = await evaluate<{ open: boolean; extras: number; visible: boolean }>(`({
    open: document.querySelector('.docs-panel')?.matches(':popover-open') ?? false,
    extras: document.querySelectorAll('.docs-toc, .document-frame__toc').length,
    visible: document.querySelector('.docs-tree-sections')?.getClientRects().length > 0
  })`);
  assert.equal(closed.open, false, 'the sheet starts closed');
  assert.equal(closed.extras, 0, 'the page carries no second TOC block');
  assert.equal(closed.visible, false, 'the closed sheet paints no headings');
  await evaluate('document.querySelector(".docs-menu-toggle").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-panel")?.matches(":popover-open") === true'), 3000, 'docs sheet opens');
  const opened = await evaluate<{ open: boolean; links: string[]; nested: boolean; shortest: number }>(`({
    open: document.querySelector('.docs-panel').matches(':popover-open'),
    links: [...document.querySelectorAll('.docs-tree-sections a')].map((a) => a.getAttribute('href')),
    nested: Boolean(document.querySelector('.docs-tree a[aria-current="page"]')
      ?.closest('li')?.querySelector(':scope > .docs-tree-sections a')),
    shortest: Math.min(...[...document.querySelectorAll('.docs-tree-sections a')]
      .filter((a) => a.getClientRects().length > 0)
      .map((a) => a.getBoundingClientRect().height))
  })`);
  assert.equal(opened.open, true, 'a tap opens the sheet');
  assert.ok(opened.links.length >= 2, `the sheet names the page headings (${opened.links.length})`);
  assert.ok(opened.nested, 'page headings nest under the current tree leaf');
  assert.ok(opened.shortest >= 44, `every heading row is a touch target (${opened.shortest})`);
  assert.deepEqual(errors, []);
  await setViewport(1440, 900);
});

test('docs: page headings and child routes share one text column', async () => {
  await setViewport(1440, 900);
  await navigate('/design-system/components/');
  const tree = await evaluate<{
    currentText: number;
    sectionText: number;
    routeText: number;
    guide: number;
    sectionIndent: number;
    routeIndent: number;
  }>(`(() => {
    const box = (el) => el.getBoundingClientRect();
    const textLeft = (el) => box(el).left + parseFloat(getComputedStyle(el).paddingLeft);
    const current = document.querySelector('.docs-tree a[aria-current="page"]');
    const item = current.closest('li');
    const sectionGroup = item.querySelector(':scope > .docs-tree-sections');
    const routeGroup = [...item.children].find((el) => el.tagName === 'UL' && el !== sectionGroup);
    const sectionLink = sectionGroup.querySelector('a');
    const routeLink = routeGroup.querySelector('a');
    return {
      currentText: textLeft(current),
      sectionText: textLeft(sectionLink),
      routeText: textLeft(routeLink),
      guide: box(sectionGroup).left,
      sectionIndent: parseFloat(getComputedStyle(sectionGroup).paddingLeft),
      routeIndent: parseFloat(getComputedStyle(routeGroup).paddingLeft),
    };
  })()`);
  assert.ok(Math.abs(tree.sectionText - tree.routeText) <= 0.5,
    `page headings and child routes share one text column (${tree.sectionText} of ${tree.routeText})`);
  assert.ok(tree.routeText > tree.currentText, 'a child row advances by one indent step');
  assert.ok(Math.abs(tree.guide - tree.currentText) <= 1,
    `the guide line sits on the parent text edge (${tree.guide} of ${tree.currentText})`);
  assert.ok(tree.sectionIndent > 0 && tree.routeIndent > 0, 'both child groups own an inline indent');
  assert.deepEqual(errors, []);
  await setViewport(1280, 900);
});

test('theme boot: a stored light preference paints light before JS islands', async () => {
  await navigate('/', { storedTheme: 'light', waitForReady: false });
  const boot = await evaluate<BootProbe>(`({
    theme: document.documentElement.dataset.theme,
    pref: document.documentElement.dataset.themePref
  })`);
  assert.deepEqual(boot, { theme: 'light', pref: 'light' });
});

test('brand mark: the contour is the darkest ink in both themes', async () => {
  for (const theme of ['light', 'dark']) {
    await navigate('/', { storedTheme: theme });
    const inks = await evaluate<InkProbe>(`(() => {
      const paint = (prop, role) => {
        const el = document.querySelector('#merlin-mark [' + prop + '="var(--brand-' + role + ')"]');
        return el ? getComputedStyle(el)[prop] : null;
      };
      return { outline: paint('stroke', 'outline'), shadow: paint('fill', 'shadow'), body: paint('fill', 'body') };
    })()`);
    for (const [role, value] of Object.entries(inks)) {
      assert.match(value || '', /^rgb\(/, `${theme}: ${role} resolves`);
    }
    assert.ok(luminance(inks.outline) < luminance(inks.shadow),
      `${theme}: contour must be darker than shadow`);
    assert.ok(luminance(inks.shadow) < luminance(inks.body),
      `${theme}: shadow must be darker than body`);
  }
  const parts = await evaluate(`({
    brim: Boolean(document.querySelector('#merlin-mark-hat-brim [fill="var(--brand-body)"]')),
    m: Boolean(document.querySelector('#merlin-mark-m [fill="var(--brand-emboss)"]')),
    ornament: Boolean(document.querySelector('#merlin-mark-star-1 [fill="var(--brand-accent)"]'))
  })`);
  assert.deepEqual(parts, { brim: true, m: true, ornament: true }, 'addressable mark parts keep the brand inks');
});

test('theme toggle: keyboard activation advances the preference', async () => {
  await navigate('/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'toggle');
  await evaluate('document.querySelector("#themeToggle").focus()');
  const beforePref = await evaluate<string | null>('document.documentElement.dataset.themePref');
  await activePage().keyboard.press('Enter');
  await waitFor(async () => (await evaluate<string | null>('document.documentElement.dataset.themePref')) !== beforePref, 3000, 'preference change');
  const afterPref = await evaluate<string | null>('document.documentElement.dataset.themePref');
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
    await waitFor(async () => (await evaluate<string | null>('document.documentElement.dataset.themePref')) === mode.pref,
      3000, `${mode.pref} preference`);
    const paint = await evaluate<IconPaintProbe>(`(() => {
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

test('theme lab: a slider updates its output and the page tokens', async () => {
  await navigate('/design-system/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#primary-hue"))'), 5000, 'lab');
  await evaluate(`(() => {
    const slider = document.querySelector('#primary-hue');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(slider, '200');
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitFor(async () => (await evaluate<string | null>('document.querySelector("#primary-hue-value").textContent')) === '200°', 3000, 'output');
  const background = await waitFor(async () => {
    const value = await evaluate<string>('getComputedStyle(document.body).backgroundColor');
    return value !== 'rgb(243, 244, 255)' ? value : null;
  }, 3000, 'token update');
  assert.ok(background);
  assert.deepEqual(errors, []);
});

/* The studio control and the rail read one token layer: a corner click must
   reshape the dots on this page, not only after a reload. */
const RAIL_SHAPES = Object.fromEntries(
  Object.entries(RADIUS_STYLES).map(([key, preset]) => [key, preset.dot === '0' ? '0px' : preset.dot])
);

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
  const previews = await evaluate<string[]>(`(() =>
    [...document.querySelectorAll('.ds-rail-presets > div')].map((preset) => {
      const rail = preset.lastElementChild.firstElementChild;
      return getComputedStyle(rail.children[1]).borderRadius;
    })
  )()`);
  assert.deepEqual(previews, Object.values(RAIL_SHAPES), 'the tier previews all three shapes');
  assert.deepEqual(errors, []);
});

test('brand: a stored kit paints document pages', async () => {
  await setViewport(1440, 900);
  await navigate('/');
  const brand: BrandState = {
    ...DEFAULT_BRAND,
    primaryHue: 135,
    accentHue: 330,
    families: { preset: 'geist' },
    iconKit: 'lucide',
    radius: 'round',
  };
  const theme = computeTheme(toThemeConfig(brand)).semanticLight;
  const toRgb = (hex: string): string =>
    `rgb(${(hex.match(/[0-9a-f]{2}/gi) ?? []).map((part) => parseInt(part, 16)).join(', ')})`;
  const expected = toRgb(theme['--color-primary']);
  const expectedBg = toRgb(theme['--surface-1']);
  await evaluate(`localStorage.setItem('merlin-brand', ${JSON.stringify(writeBrand(brand))})`);
  /* This test navigates with the stored brand in place, so it cannot use the
     helper that clears localStorage between routes. */
  const go = async (pathName: string): Promise<void> => {
    errors = [];
    await activePage().goto(baseUrl + pathName, { waitUntil: 'load' });
    await waitFor(() => evaluate('document.readyState === "complete"'), 10000, `${pathName} ready`);
    await waitForStyles();
  };
  await go('/design-system/');
  await waitForStyles();
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'A design system agents can change safely.');
  await waitFor(() => evaluate('document.documentElement.dataset.iconKit === "lucide"'), 3000, 'stored kit');
  await waitFor(
    () => evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() === ${JSON.stringify(expected)}`),
    3000,
    'stored hue'
  );
  assert.equal(await evaluate<string>('getComputedStyle(document.documentElement).getPropertyValue("--radius-xl").trim()'), '28px');
  assert.match(await evaluate<string>('getComputedStyle(document.body).fontFamily'), /^Geist/);
  await waitFor(
    () => evaluate(`getComputedStyle(document.body).backgroundColor === ${JSON.stringify(expectedBg)}`),
    3000,
    'stored page colour'
  );
  assert.deepEqual(errors, []);
});

test('no JS: every route keeps its content', async () => {
  await navigate('/', { scripts: false });
  assert.ok(await evaluate<string | null>('document.querySelector("main h1")?.textContent'), 'the home heading renders without JS');
  assert.ok(await evaluate<number>('document.querySelectorAll("main a[href]").length') > 0,
    'the home page offers a next step without JS');
  await navigate('/design-system/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'A design system agents can change safely.');
  assert.equal(await evaluate<number>('document.querySelectorAll("#kit a[href^=\\"/design-system/components/\\"]:not([href=\\"/design-system/components/\\"])").length'), 4);
  await navigate('/design-system/components/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'Every piece, one level at a time.');
  assert.equal(await evaluate<number>('document.querySelectorAll("#main .page-section__body a.surface-card-link").length'), CATALOG_COUNT);
  const blocks = TIERS.find((tier) => tier.id === 'blocks');
  if (!blocks) throw new Error('blocks tier missing');
  await navigate('/design-system/components/blocks/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), blocks.label);
  assert.equal(await evaluate<number>('document.querySelectorAll("#main a.surface-card-link").length'), TIER_COUNT(blocks.id));
  await navigate('/design-system/reference/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'The sheet, unfolded.');
  assert.equal(await evaluate<number>('document.querySelectorAll("#main [data-component=\'Card\']").length'), 6);
  await navigate('/design-system/reference/values/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'Values');
  assert.ok(await evaluate<boolean>('document.querySelectorAll("main table").length >= 4'),
    'the reference renders its tables without JS');
  await navigate('/design-system/components/button/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'Button');
  assert.ok(await evaluate<boolean>('document.querySelectorAll("#props table").length >= 1'),
    'the contract renders without JS');
  await navigate('/docs/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'Three layers, one discipline.');
  assert.equal(await evaluate<number>('document.querySelectorAll("#map [data-component=\'Card\']").length'), 6);
});

test('built HTML: local assets exist and no undefined/NaN leaked', { skip: DIST_ONLY }, () => {
  for (const route of routes) {
    if (route.ssr === false) continue;
    const file = route.out;
    const html = fs.readFileSync(path.join(DIST, file), 'utf8');
    /* Symbols in code blocks are data, not leaked values. */
    const text = html.replace(/<(code|pre)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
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
  assert.match(sitemap, /https:\/\/agentmerlin\.ai\/surface\//);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/docs\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/blocks\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/structures\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/compositions\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/reference\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/surface\/architecture\/<\/loc>/);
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

/* ── Type conformance ──────────────────────────────────────────────────────
   The rendered proof of the sheet law. A pack declares a role; the component
   must paint exactly that role, in every ancestor context. These read public
   DOM state only: no screenshots, no per-component hand-written expectations,
   so a new component joins by existing and a new pack joins by being in
   PACK_KEYS. */

/* A load with page scripting on. `navigate()` can parse with scripting
   disabled for the no-JS gate; a document parsed that way ignores author CSS
   added after parse, so the probes below use a scripted load. */
async function goto(pathName: string): Promise<void> {
  await clearStorage();
  errors = [];
  await activePage().goto(baseUrl + pathName, { waitUntil: 'load' });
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


/* The rendered proof of the sheet law: every box that paints text must resolve
   a leading the theme declares. An inherited page leading (the page uses 1.65,
   no role does) therefore fails, which is the defect that shipped. */
const ROLE_NAMES = ['display', 'title', 'heading', 'subhead', 'lede', 'body', 'prose', 'code-block', 'control', 'label', 'caption', 'meta'];

const READ_LEADINGS = `(() => {
  const root = getComputedStyle(document.documentElement);
  return ${JSON.stringify(ROLE_NAMES)}.map((role) => parseFloat(root.getPropertyValue('--font-leading-' + role)))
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
    const declared = await evaluate<number[]>(READ_LEADINGS);
    assert.ok(declared.length === ROLE_NAMES.length, `${pathName}: the role leadings resolve`);
    const boxes = await evaluate<TextBoxProbe[]>(`(${READ_BOXES})()`);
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
const MANIFEST: KitManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/ui/kit-manifest.json'), 'utf8'));
const BUTTON_ENTRY = MANIFEST.components.find((component) => component.name === 'Button');
if (!BUTTON_ENTRY) throw new Error('manifest: Button entry missing');
/* The generated manifest types a size map as unknown values; the contract
   guarantees a role name per size. */
const CONTROL_ROLES = BUTTON_ENTRY.contract.typography?.sizes as Record<string, string> | undefined;
if (!CONTROL_ROLES) throw new Error('manifest: Button typography sizes missing');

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
async function gotoApplied(pathName: string, brand: BrandState): Promise<void> {
  const target = activePage();
  await clearStorage();
  const css = generateCSS(toThemeConfig(brand));
  errors = [];
  const init = await target.addInitScript({
    content: `try { localStorage.setItem('merlin-brand', ${JSON.stringify(writeBrand(brand, css))}); } catch (e) {}`,
  });
  try {
    await target.goto(baseUrl + pathName, { waitUntil: 'load' });
  } finally {
    await init.dispose();
  }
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
  const readGrid = () => evaluate<GridProbe>(`(() => {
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
  await setViewport(600, 900);
  assert.deepEqual((await readGrid()).slice(0, 2), [6, 'span 1']);
});

test('type: every pack owns the control leading it declares', async () => {
  await setViewport(1440, 900);
  for (const pack of PACK_KEYS) {
    const brand = { pack };
    await gotoApplied('/design-system/components/button/', brand);
    const leadings = await evaluate<Record<string, number>>(READ_ROLE_LEADINGS);
    for (const role of Object.values(CONTROL_ROLES)) {
      assert.ok(Number.isFinite(leadings[role]), `${pack}: ${role} leading is a number`);
    }
    const controls = await evaluate<ControlProbe[]>(READ_CONTROLS);
    const action = await evaluate<ActionProbe>(READ_ACTION);
    assert.ok(controls.length >= 6, `${pack}: the control specimens render`);
    for (const control of controls) {
      const role = control.size ? CONTROL_ROLES[control.size] : undefined;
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

/* ── Runtime page law ─────────────────────────────────────────────────────
   One law for every route in the manifest, at every guarded viewport. The
   stylesheet gate can prove a rule reads a token; only the rendered document
   can prove the box reads one role tuple. Size, leading, weight, and tracking
   must all resolve the same declared role: a mobile size override that keeps
   the display weight, or a note that borrows the label size but body weight,
   is the defect that shipped (h1 44/700, h2 700 with -0.03em).

   A style is one composite token. The tuple is read from `--text-<style>`, so
   the family is part of the comparison: a page that keeps the size and weight
   but swaps the face is the defect this catches. Every painted part must name
   a style the component's contract declares. The art and the brand specimen
   stay out of scope (each paints its own scale on purpose).

   The panel fit and the running-head clearance are the same law at the other
   end: a fixed panel never grows its own box, its content never escapes it,
   and the floating head keeps the elevation footprint below its chip. */
const readLaw = ({ styles, parts }: TypeContract): string => `(() => {
  const STYLES = ${JSON.stringify(styles)};
  const PARTS = ${JSON.stringify(parts)};
  const root = getComputedStyle(document.documentElement);
  const ratio = (cs) => (parseFloat(cs.letterSpacing) || 0) / parseFloat(cs.fontSize);
  const firstFamily = (value) => (value.split(',')[0] || '').trim().replace(/^['"]|['"]$/g, '');
  /* A fresh element per style. Reusing one probe reads a stale computed style
     after the first write in the CI browser, so every style would compare
     against the display tuple. */
  const measure = (style) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
    probe.style.font = root.getPropertyValue('--text-' + style).trim();
    probe.style.letterSpacing = root.getPropertyValue('--text-' + style + '-tracking').trim();
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    const box = {
      style,
      size: parseFloat(cs.fontSize),
      leading: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize),
      weight: cs.fontWeight,
      track: ratio(cs),
      family: firstFamily(cs.fontFamily),
    };
    probe.remove();
    return box;
  };
  const length = (value) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;height:' + value;
    document.body.append(probe);
    const box = probe.getBoundingClientRect().height;
    probe.remove();
    return box;
  };
  const tuples = STYLES.map(measure);
  /* A box inside a component with no part is page content in a slot. It must
     still ride a style, but the component does not own it. */
  const placement = (el) => {
    const component = el.closest('[data-component]')?.dataset.component ?? null;
    const part = el.closest('[data-type-part]')?.dataset.typePart ?? null;
    if (!component) return { component: null, part, allowed: null, why: null };
    if (!part) return { component, part: null, allowed: null, why: null };
    const allowed = PARTS[component]?.[part];
    return { component, part, allowed: allowed ?? [], why: allowed ? null : 'undeclared part' };
  };
  const owned = (el) => !el.closest('[data-art]')
    && !el.closest('.ds-demo')
    && !el.closest('.brand-specimen')
    && el.checkVisibility({ visibilityProperty: true })
    && el.getBoundingClientRect().width > 0;
  const boxes = [...document.querySelectorAll('h1, h2, h3, .eyebrow, p, [data-type-part]')]
    .filter(owned)
    .map((el) => {
      const cs = getComputedStyle(el);
      const where = placement(el);
      return {
        tag: el.matches('.eyebrow') ? '.eyebrow' : el.tagName.toLowerCase(),
        cls: typeof el.className === 'string' ? el.className.slice(0, 48) : '',
        text: el.textContent.trim().slice(0, 32),
        ...where,
        size: parseFloat(cs.fontSize),
        leading: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize),
        weight: cs.fontWeight,
        track: ratio(cs),
        family: firstFamily(cs.fontFamily),
      };
    });
  const panels = [...document.querySelectorAll('.section:not(.section--flow), .page-section')].map((panel) => {
    const wrap = panel.querySelector(':scope > .wrap');
    const p = panel.getBoundingClientRect();
    const w = wrap?.getBoundingClientRect();
    return {
      id: panel.id || panel.className,
      overflow: panel.scrollHeight - panel.clientHeight,
      wrapOutside: w ? Math.max(p.top - w.top, w.bottom - p.bottom, p.left - w.left, w.right - p.right, 0) : 0,
    };
  });
  return {
    scrollWidth: document.documentElement.scrollWidth,
    inner: innerWidth,
    tuples,
    boxes,
    panels,
  };
})()`;

const familyOf = (value = '') => (value.split(',')[0] || '').trim().replace(/^['"]|['"]$/g, '');

const sameTuple = (box: LawBox, role: LawTuple): boolean => Math.abs(box.size - role.size) < 0.5
  && Math.abs(box.leading - role.leading) < 0.01
  && (box.part === null || box.weight === role.weight)
  && Math.abs(box.track - role.track) < 0.001
  && familyOf(box.family) === familyOf(role.family);

const tupleOf = (box: LawBox, tuples: LawTuple[]): LawTuple | undefined => tuples
  .filter((role) => box.allowed === null || box.allowed.includes(role.style))
  .find((role) => sameTuple(box, role));

const styleOf = (box: InspectorBox, tuples: LawTuple[]): string | null => tuples
  .find((role) => sameTuple({ ...box, cls: '', component: null, part: null, allowed: null, why: null }, role))
  ?.style ?? null;

/* The generated catalog is the one contract source: the parts a component
   declares and the styles each part may paint. Fetch it once per run. */
async function readTypeContract(): Promise<TypeContract> {
  const catalog: CatalogJson =
    await (await fetch(`${baseUrl}/design-system/components.json`)).json();
  const parts: TypeContract['parts'] = {};
  for (const component of catalog.components) {
    const byPart: Record<string, Set<string>> = {};
    for (const entry of component.typeParts ?? []) {
      (byPart[entry.part] ??= new Set()).add(entry.style);
    }
    parts[component.name] = Object.fromEntries(
      Object.entries(byPart).map(([part, styles]) => [part, [...styles]])
    );
  }
  return { styles: Object.keys(catalog.typography.styles), parts };
}

test('law: every route holds the type, panel, and chrome law at every viewport', async () => {
  const failures = [];
  const lawScript = readLaw(await readTypeContract());
  for (const viewport of LAW_VIEWPORTS) {
    await setViewport(viewport.width, viewport.height);
    for (const route of routes) {
      if (route.ssr === false) continue;
      const at = `${route.id} ${viewport.width}x${viewport.height}`;
      await goto(route.path);
      await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, `${at} fonts`);
      await waitForFonts();
      const law = await evaluate<LawProbe>(lawScript);
      const surfaces = await evaluate<SurfaceViolation[]>(SURFACE_PROBE);
      for (const violation of surfaces) {
        failures.push(`${at}: ${violation.why} (${violation.chain.join(' > ')})`);
      }
      const inspectors = await evaluate<InspectorRail[]>(INSPECTOR_PROBE);
      inspectors.forEach((inspector, index) => {
        if (inspector.sticky && inspector.overflow > 1) {
          failures.push(`${at}: inspector ${String(index + 1)} hides ${String(inspector.overflow)}px inside its rail`);
        }
        for (const box of inspector.boxes) {
          const style = styleOf(box, law.tuples);
          if (style !== 'note') {
            failures.push(`${at}: inspector body "${box.text}" reads ${style ?? 'no declared style'}; expected note`);
          }
          if (box.measure < 30) {
            failures.push(`${at}: inspector body "${box.text}" measures ${box.measure.toFixed(1)}ch; minimum 30ch`);
          }
        }
      });
      /* Art is outside the overlap law, so a node whose label grows past its
         fixed box needs its own reading. */
      const overflow = await evaluate<DiagramOverflow[]>(DIAGRAM_PROBE);
      for (const found of overflow) failures.push(formatDiagramOverflow(found, at));
      const scale = await evaluate<DiagramScale[]>(DIAGRAM_SCALE_PROBE);
      for (const found of scale) failures.push(formatDiagramScale(found, at));
      /* One reading per slot, and the reading the slot's own measure asks for. */
      const reading = await evaluate<DiagramReading[]>(DIAGRAM_READING_PROBE);
      for (const found of reading) failures.push(formatDiagramReading(found, at));
      /* Every diagram frame is centred in its slot. */
      const placement = await evaluate<DiagramPlacement[]>(DIAGRAM_PLACEMENT_PROBE);
      for (const found of placement) failures.push(formatDiagramPlacement(found, at));
      /* A labelled edge is a box: it must miss every tile, wire, stop, label,
         and band frame the browser actually paints. */
      const labels = await evaluate<DiagramLabelIssue[]>(DIAGRAM_LABEL_PROBE);
      for (const found of labels) failures.push(formatDiagramLabel(found, at));
      const copy = await evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE);
      for (const found of copy) failures.push(formatDiagramCopy(found, at));
      const spacing = await evaluate<SpacingProbe>(SPACING_PROBE);
      for (const found of spacing.perimeter) failures.push(formatPerimeter(found, at));
      const iconSamples = await evaluate<PrefixIconSample[]>(PREFIX_ICON_PROBE);
      const iconAt = { page: route.id, viewport: `${viewport.width}x${viewport.height}` };
      failures.push(...prefixIconFailures(iconSamples, iconAt));
      if (law.scrollWidth > law.inner + 1) {
        failures.push(`${at}: horizontal overflow (${law.scrollWidth} of ${law.inner})`);
      }
      for (const panel of law.panels) {
        if (panel.overflow > 1) failures.push(`${at}: ${panel.id} grows ${panel.overflow}px past its panel`);
        if (panel.wrapOutside > 0.5) failures.push(`${at}: ${panel.id} content escapes by ${panel.wrapOutside.toFixed(1)}px`);
      }
      if (law.clearance && law.clearance.gap < law.clearance.floor - 0.5) {
        failures.push(`${at}: running head clears ${law.clearance.gap.toFixed(1)}px, below ${law.clearance.floor}px`);
      }
      const offRole = law.boxes.filter((box) => !tupleOf(box, law.tuples));
      if (offRole.length > 0) {
        const first = offRole.slice(0, 3).map((box) =>
          `${box.tag}${box.cls ? '.' + box.cls.split(' ')[0] : ''} "${box.text}" ${box.size}/${box.leading.toFixed(2)} w${box.weight} t${box.track.toFixed(3)} ${box.family}${box.why ? ` [${box.why}]` : ''}`);
        failures.push(`${at}: ${offRole.length} of ${law.boxes.length} text boxes leave the role scale (${first.join('; ')})`);
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 25).join('\n'));
});

/* The painted overlap law. A role names what a box may cover; the matrix and
   the z order come from the one engine table. The subject is a role root, so
   the law reads boxes and the hit test, never a selector list. */
test('law: roles do not overlap an undeclared role', async () => {
  const failures = [];
  for (const viewport of LAW_VIEWPORTS) {
    await setViewport(viewport.width, viewport.height);
    for (const route of routes) {
      if (route.ssr === false) continue;
      const at = { page: route.id, viewport: `${viewport.width}x${viewport.height}` };
      await goto(route.path);
      await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, `${at.page} fonts`);
      const found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
      for (const violation of found) failures.push(formatOverlap(violation, at));
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
});

/* The painted boundary law. A boundary is one line: a child that reaches its
   container's inner border edge may not paint a band on the container's edge,
   because the two bands touch and read as a heavier stroke. The probe reads
   boxes and computed borders, so no component list can hide the geometry. */
/* The warning tier is a ratchet, not a law. The corpus has one known band
   case: a code block flush inside a disclosure well. A new route that adds a
   warning fails until the edge is fixed or this list is extended on purpose. */
const EDGE_WARNED_ROUTES = new Set<string>();

test('law: one physical edge paints one line', async (t) => {
  const failures = [];
  const warnings: Array<{ violation: EdgeViolation; at: { page: string; viewport: string } }> = [];
  for (const viewport of LAW_VIEWPORTS) {
    await setViewport(viewport.width, viewport.height);
    for (const route of routes) {
      if (route.ssr === false) continue;
      const at = { page: route.id, viewport: `${viewport.width}x${viewport.height}` };
      await goto(route.path);
      await waitForFonts();
      const found = await evaluate<EdgeViolation[]>(EDGE_PROBE);
      for (const violation of found) {
        if (violation.severity === 'error') failures.push(formatEdge(violation, at));
        else warnings.push({ violation, at });
      }
    }
  }
  /* A full-width band that doubles one edge is not yet the fill case, so it
     does not fail the law. It stays visible: the count and the first five
     reports are the ratchet's input. */
  t.diagnostic(`boundary warnings: ${String(warnings.length)}`);
  for (const { violation, at } of warnings.slice(0, 5)) t.diagnostic(formatEdge(violation, at));
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
  /* The ratchet keeps a known band visible without hardening it into a law:
     the route set must match exactly, so a fix and a regression both land as
     an edit to this list. */
  const warned = new Set(warnings.map(({ at }) => at.page));
  assert.deepEqual([...warned].sort(), [...EDGE_WARNED_ROUTES].sort(),
    `boundary warning routes changed: ${[...warned].join(', ') || 'none'}`);
});

/* The boundary gate must fail on a doubled edge. A fill is four errors; a
   filled sheet that adds one rule is one error; a full-width band that doubles
   one side is a warning; a child that paints no border is silent. */
/* The heading prefix gate must fail on a fixed small icon and on an icon that
   centres across a wrapped block, and pass on a first-line prefix. */
test('law canary: the heading icon gate catches a small or block-centred icon', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const box = +((ICON_OPTICAL_KEYLINE / ICON_CANVAS.activeFraction) * 30 * 0.693).toFixed(2);
  const sheet = 'html,body{margin:0}h2{font:600 30px/37.5px Georgia,serif;margin:0;display:flex;width:260px}'
    + '.text{display:block;min-inline-size:0}.bad{align-items:center}.bad svg{width:16px;height:16px}'
    + `.good{align-items:flex-start}.good .icon{display:inline-flex;align-items:center;block-size:37.5px}.good svg{width:${box}px;height:${box}px}`;
  const glyph = icons['ph-notebook'];
  assert.ok(glyph, 'the canary needs the normalized notebook glyph');
  const sprite = `<svg style="position:absolute;width:0;height:0"><symbol id="ph-notebook" viewBox="${glyph.viewBox}">${glyph.content}</symbol></svg>`;
  const draw = (variant: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style>${sprite}<h2 data-type-part="title" class="${variant}">`
    + `<span class="icon" aria-hidden="true"><svg><use href="#ph-notebook"></use></svg></span><span class="text">Each entry carries its own history and its own place in the ledger.</span></h2>`));
  const context = { page: 'canary', viewport: 'static' };
  try {
    await draw('bad');
    const broken = prefixIconFailures(await page.evaluate<PrefixIconSample[]>(PREFIX_ICON_PROBE), context);
    assert.equal(broken.length, 1, 'a 16px icon centred across two lines is a violation');
    await draw('good');
    const samples = await page.evaluate<PrefixIconSample[]>(PREFIX_ICON_PROBE);
    assert.deepEqual(prefixIconFailures(samples, context), [], 'a first-line scaled icon is clean');
  } finally {
    await browser.close();
  }
});

test('law: every icon kit keeps the heading prefix optical size', async () => {
  await setViewport(1440, 900);
  await navigate('/design-system/components/header/');
  for (const kit of Object.keys(ICON_KITS)) {
    await evaluate(`document.documentElement.dataset.iconKit = ${JSON.stringify(kit)}`);
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const samples = await evaluate<PrefixIconSample[]>(PREFIX_ICON_PROBE);
    const failures = prefixIconFailures(samples, { page: 'header', viewport: `1440x900 ${kit}` });
    assert.deepEqual(failures, [], `${kit}: heading icons drifted from the shared canvas`);
  }
});

test('law canary: the surface gate catches a nested painted surface', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const probe = (markup: string): Promise<SurfaceViolation[]> =>
    page.setContent(`<!doctype html><body>${markup}</body>`).then(() => page.evaluate<SurfaceViolation[]>(SURFACE_PROBE));
  try {
    const nested = await probe('<div data-surface-role="panel"><div data-surface-role="well"><div data-surface-role="plate"></div></div></div>');
    assert.equal(nested.length, 1, 'a third painted surface is a violation');
    assert.deepEqual(nested[0]?.chain, ['panel', 'well', 'plate']);
    const lifted = await probe('<div data-surface-role="well"><div data-surface-role="panel"></div></div>');
    assert.equal(lifted.length, 1, 'a panel lifts only off the page');
    const clean = await probe('<div data-surface-role="panel"><div data-surface-role="plate"></div></div>');
    assert.deepEqual(clean, [], 'two painted surfaces are the bound');
  } finally {
    await browser.close();
  }
});

test('law canary: the boundary gate catches a doubled edge', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const base = '.frame{position:absolute;left:20px;top:20px;width:200px;height:100px;border:1px solid #888;box-sizing:border-box}';
  try {
    await page.goto('data:text/html,' + encodeURIComponent(
      `<!doctype html><style>html,body{margin:0}${base}.child{position:absolute;inset:0;border:1px solid #888;box-sizing:border-box}</style><div class="frame"><div class="child"></div></div>`));
    const fill = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
    assert.equal(fill.filter((v) => v.severity === 'error').length, 4, 'a fill doubles every side');

    /* A sheet that fills the stack and adds one bottom rule: the defect the
       law was written for. It fills, so it is an error even though it paints
       one side. */
    await page.goto('data:text/html,' + encodeURIComponent(
      `<!doctype html><style>html,body{margin:0}${base}.child{position:absolute;inset:0;border-bottom:1px solid #888;box-sizing:border-box}</style><div class="frame"><div class="child"></div></div>`));
    const sheet = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
    assert.deepEqual(sheet.filter((v) => v.severity === 'error').map((v) => v.side), ['bottom'],
      'a filled sheet that adds one rule is an error on that side');

    /* A band that spans the edge but does not fill the box is the warning
       tier: it still doubles the line, but it is not the fill defect. */
    await page.goto('data:text/html,' + encodeURIComponent(
      `<!doctype html><style>html,body{margin:0}${base}.child{position:absolute;left:0;right:0;bottom:0;height:20px;border-bottom:1px solid #888;box-sizing:border-box}</style><div class="frame"><div class="child"></div></div>`));
    const band = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
    assert.equal(band.filter((v) => v.severity === 'error').length, 0, 'a partial band is not a fill');
    assert.ok(band.some((v) => v.severity === 'warning' && v.side === 'bottom'), 'the doubling band is a warning');

    await page.goto('data:text/html,' + encodeURIComponent(
      `<!doctype html><style>html,body{margin:0}${base}.child{position:absolute;inset:0;box-sizing:border-box}</style><div class="frame"><div class="child"></div></div>`));
    const clean = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
    assert.deepEqual(clean, [], 'a borderless child adds no stroke');
  } finally {
    await browser.close();
  }
});

/* The placement gate must fail when a drawing is pinned to the inline start,
   in either orientation. */
test('law canary: the placement gate catches a start-pinned diagram', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const draw = (centered: boolean): Promise<unknown> => page.setContent(
    `<!doctype html><style>html,body{margin:0}[data-diagram-figure]{width:400px}[data-diagram-canvas]{height:10px}.shot{width:200px;height:40px${centered ? ';margin-inline:auto' : ''}}</style>`
    + '<div data-diagram-figure="canary"><div data-diagram-reading="0"><div class="shot"><div data-diagram-canvas></div></div></div></div>');
  try {
    await draw(false);
    const found = await page.evaluate<DiagramPlacement[]>(DIAGRAM_PLACEMENT_PROBE);
    assert.deepEqual(found.map((entry) => entry.diagram), ['canary'], 'a start-pinned frame is a violation');

    await draw(true);
    assert.deepEqual(await page.evaluate<DiagramPlacement[]>(DIAGRAM_PLACEMENT_PROBE), [], 'a centred frame is clean');
  } finally {
    await browser.close();
  }
});

/* The diagram gate must fail when a label leaves its fixed node. A clean node
   stays silent, so the probe cannot pass everything. */
test('law canary: the diagram gate catches text past its node', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const sheet = '.canvas{position:relative;width:300px;height:160px}.node{position:absolute;left:0;top:0;width:120px;height:40px}.node span{display:block;font:16px/1.2 sans-serif}';
  const draw = (label: string, wrap: boolean): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>html,body{margin:0}${sheet}.node span{white-space:${wrap ? 'normal' : 'nowrap'}}</style><div class="canvas" data-diagram="canary"><div class="node" data-diagram-node="one"><span>${label}</span></div></div>`));
  try {
    await draw('A label that cannot fit', false);
    const found = await page.evaluate<DiagramOverflow[]>(DIAGRAM_PROBE);
    assert.deepEqual(found.map((entry) => entry.node), ['one'], 'a label past its node is a violation');

    await draw('Short', true);
    assert.deepEqual(await page.evaluate<DiagramOverflow[]>(DIAGRAM_PROBE), [], 'a label inside its node is clean');
  } finally {
    await browser.close();
  }
});

/* A wrapped label can stay inside the node border while breaking the tile
   rhythm. The gate also reads the content box and the painted line count. */
test('law canary: the diagram gate catches wrapped and padded text', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const sheet = '.canvas{position:relative;width:300px;height:160px}.node{position:absolute;left:0;top:0;width:120px;height:60px}.card{box-sizing:border-box;width:100%;height:100%;padding:10px;border:1px solid #000}.card span{display:block;font:11px/1.4 sans-serif}';
  const draw = (content: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>html,body{margin:0}${sheet}</style><div class="canvas" data-diagram="canary"><div class="node" data-diagram-node="one"><div class="card" data-component="Card">${content}</div></div></div>`));
  try {
    await draw('<span data-diagram-text="meta" style="white-space:normal;overflow-wrap:anywhere">human behavior architecture</span>');
    const wrapped = await page.evaluate<DiagramOverflow[]>(DIAGRAM_PROBE);
    assert.ok((wrapped[0]?.lines ?? 1) > 1, 'a wrapped label is a violation');

    await draw('<span data-diagram-text="meta" style="white-space:nowrap;letter-spacing:1px">123456789012345</span>');
    const padded = await page.evaluate<DiagramOverflow[]>(DIAGRAM_PROBE);
    assert.ok(padded.some((entry) => entry.over.right > 1), 'text inside the border but past the padding is a violation');
  } finally {
    await browser.close();
  }
});

/* The copy gate must fail when the key, footer, and caption leave one column
   or the key items drift off the column start edge. A clean stack stays silent,
   so the probe cannot pass everything. */
test('law canary: the diagram copy gate catches split origins', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const sheet = 'body{margin:0}.figure{width:400px}[data-art-slot]{box-sizing:border-box;height:20px}';
  const draw = (offset: number): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style><div data-diagram-figure="canary"><div data-diagram-slot><div data-component="Diagram"><div role="group" style="width:300px;height:80px"></div><div data-art-slot="legend" style="width:300px;margin-left:${offset}px"></div><div data-art-slot="caption" style="width:300px;margin-left:0"></div></div></div></div>`));
  try {
    await draw(40);
    const found = await page.evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE);
    assert.equal(found[0]?.problem, 'column', 'split copy edges are a violation');

    await draw(0);
    assert.deepEqual(await page.evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE), [], 'one copy column is clean');
  } finally {
    await browser.close();
  }
});

test('law canary: the diagram copy gate catches an off-start key', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const sheet = 'body{margin:0}[data-art-copy]{width:300px}[data-art-slot]{box-sizing:border-box;width:100%}'
    + '[data-diagram-legend]{display:flex}[data-diagram-legend]>span{width:100px}';
  const draw = (align: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style><div data-diagram-figure="canary"><div data-diagram-slot><div data-component="Diagram"><div role="group" style="width:300px;height:80px"></div><div data-art-copy><div data-art-slot="legend"><div data-diagram-legend style="justify-content:${align}"><span>A</span><span>B</span></div></div></div></div></div></div>`));
  try {
    await draw('center');
    const found = await page.evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE);
    assert.equal(found[0]?.problem, 'key', 'a centred key is a violation');

    await draw('flex-start');
    assert.deepEqual(await page.evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE), [], 'a start-aligned key is clean');
  } finally {
    await browser.close();
  }
});

/* The reading gate must fail on a narrow rail with oversized copy, flush
   content, and on a sticky inspector that hides content inside its viewport. */
test('law canary: the reading gate catches a narrow rail or oversized inspector', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const body = `<!doctype html><style>html,body{margin:0}:root{--inspector-pad:16px}.rail{position:sticky;padding:16px;box-sizing:border-box;overflow:auto}.text{margin:0}</style><div data-diagram-inspector class="rail"><p data-type-part="body" class="text">${'word '.repeat(80)}</p></div>`;
  try {
    await page.setContent(body.replace('.rail{', '.rail{width:224px;max-height:120px;'));
    await page.addStyleTag({ content: '.text{font:17px/1.6 sans-serif}' });
    const bad = await page.evaluate<InspectorRail[]>(INSPECTOR_PROBE);
    assert.ok((bad[0]?.boxes[0]?.measure ?? 99) < 30, 'a 224px rail at body size falls below 30ch');
    assert.ok((bad[0]?.overflow ?? 0) > 1, 'a sticky rail that hides content reports overflow');

    await page.setContent(body.replace('.rail{', '.rail{width:320px;max-height:400px;'));
    await page.addStyleTag({ content: '.text{font:14px/1.6 sans-serif}' });
    const clean = await page.evaluate<InspectorRail[]>(INSPECTOR_PROBE);
    assert.ok((clean[0]?.boxes[0]?.measure ?? 0) >= 30, 'a 320px note voice keeps a readable measure');
    assert.ok((clean[0]?.overflow ?? 1) <= 1, 'a panel that fits reports no hidden content');
  } finally {
    await browser.close();
  }
});

/* The generic inset law must see an outline-only frame and flush text. A
   padded frame stays clean, so the probe cannot pass everything. */
test('law canary: the inset gate catches content touching a painted frame', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const sheet = 'html,body{margin:0}.frame{box-sizing:border-box;width:220px;margin:8px}';
  const draw = (style: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style><div class="frame" style="${style}">Flush copy</div>`));
  try {
    await draw('outline:1px solid #000;outline-offset:-1px;padding:0');
    const flush = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.ok(flush.perimeter.some((entry) => entry.side === 'top' || entry.side === 'left' || entry.side === 'bottom'),
      'outline-only flush content is a violation');

    await draw('border:1px solid #000;padding:0');
    const bordered = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.ok(bordered.perimeter.length > 0, 'border-only flush content is a violation');

    await draw('border:1px solid #000;padding:8px');
    const clean = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.deepEqual(clean.perimeter, [], 'padded content clears the frame');
  } finally {
    await browser.close();
  }
});

/* The spacing model canary proves the role check sees a raw gap and a child
   margin, while a token gap and a margin-free child stay clean. */
test('law canary: the spacing model gate catches a non-role gap', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const sheet = 'html,body{margin:0}:root{--space-stack-md:16px;--space-inline-md:12px;--space-seam-lg:40px;--grid-gap:20px}';
  const draw = (gap: string, child: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style><div data-spacing="gap" data-layout="Test" style="display:flex;flex-direction:column;gap:${gap};width:300px"><div style="${child}">one</div><div>two</div></div>`));
  try {
    await draw('16px', 'margin:0');
    const clean = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.deepEqual(spacingModelFailures(clean, 'canary'), [], 'a declared stack role gap is clean');

    await draw('7px', 'margin:0');
    const badGap = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.ok(spacingModelFailures(badGap, 'canary').some((failure) => failure.includes('row gap')),
      'a raw gap is a violation');

    await draw('16px', 'margin:4px 0');
    const badMargin = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.ok(spacingModelFailures(badMargin, 'canary').some((failure) => failure.includes('block margin')),
      'a gap-layout child margin is a violation');
  } finally {
    await browser.close();
  }
});

/* The illustration composition law: every marked cell stays inside the scene,
   holds the graphics grid, shares one axis, and clears every other cell. */
test('law: every illustration keeps its grid, lanes, and axis', async () => {
  const failures: string[] = [];
  const widths = [...LAW_VIEWPORTS, { width: 1024, height: 900 }, { width: 1025, height: 900 }];
  for (const viewport of widths) {
    await setViewport(viewport.width, viewport.height);
    for (const route of routes) {
      if (route.ssr === false) continue;
      await goto(route.path);
      await waitForFonts();
      const found = await evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
      const at = { page: route.id, viewport: `${viewport.width}x${viewport.height}` };
      for (const violation of found) failures.push(formatIllustrationViolation(violation, at));
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
});

test('law canary: the illustration gate catches overlap, rotation, grid drift, tiny icons, link scale, type rank, copy wrap, unowned details, and bypass paint, drift, gap, and border penetration', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const style = 'html,body{margin:0}'
    + '.scene{--graphics-unit:1px;--illustration-grid:4px;--text-subhead:600 20px/1.4 serif;position:relative;width:400px;height:180px}'
    + '.layout{width:400px;height:180px}.track{display:grid;width:400px;height:180px}'
    + '.figure{position:relative;grid-column:1;grid-row:1}'
    + '.body{position:absolute;left:10px;top:40px;width:100px;height:60px}'
    + '.badge{position:absolute;left:10px;top:10px;width:60px;height:20px}'
    + '.glyph{position:absolute;left:10px;top:100px;width:40px;height:40px}'
    + '.link{position:relative;width:80px;height:100px}.mark{position:absolute;left:0;top:10px}';
  const draw = (markup: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${style}</style>${markup}`));
  const base = '<figure><div class="scene" data-art role="img" aria-label="canary"><div class="layout" data-illustration-layout="focus"><div class="stage" data-illustration-stage><div class="track" data-illustration-track>'
    + '<div class="figure" data-art-part="hero" data-illustration-kind="hero"><div class="paint" data-art-paint><div class="body" data-art-body>Hero</div></div></div>'
    + '</div></div></div></div></figure>';
  try {
    await draw(base);
    assert.deepEqual(await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE), [], 'a clean illustration passes');

    await draw(base.replace('<div class="body" data-art-body>', '<div class="body" data-art-body style="transform:rotate(4deg)">'));
    const rotated = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(rotated.some((entry) => entry.rule === 'illustration.orientation'), 'a rotated body is caught');

    await draw(base.replace('<div class="body" data-art-body>Hero</div>', '<div class="body" data-art-body style="width:300px"><span>Hero</span></div>'));
    const stretched = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(stretched.some((entry) => entry.rule === 'illustration.balance'), 'a stretched body is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<div class="badge" data-art-badge style="position:absolute;left:20px;top:50px">Badge</div></div></div></div></div></figure>'));
    const overlapped = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(overlapped.some((entry) => entry.rule === 'illustration.overlap' || entry.rule === 'illustration.axis'), 'an overlapping badge is caught');

    await draw(base.replace('Hero</div>', 'Hero<svg class="icon" width="4" height="4"></svg></div>').replace('<div class="body" data-art-body>', '<div class="body" data-art-body><span data-art-glyph><svg width="4" height="4"></svg></span>'));
    const tiny = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(tiny.some((entry) => entry.rule === 'illustration.icon'), 'a tiny glyph is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<div class="link" data-art-link="link"><svg class="mark" data-art-link-mark="horizontal" viewBox="0 0 48 24" style="width:60px;height:24px"></svg></div></div></div></div></div></figure>'));
    const scaled = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(scaled.some((entry) => entry.rule === 'illustration.link'), 'a drifted link viewBox scale is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<div class="body" data-art-body data-art-detail="horizon" style="position:absolute;left:10px;top:40px;width:100px;height:60px">Horizon</div></div></div></div></div></figure>'));
    const misplaced = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(misplaced.some((entry) => entry.rule === 'illustration.detail'), 'a detail outside its owner is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<div class="body" data-art-body data-art-detail="sparkle" style="position:absolute;left:10px;top:40px;width:100px;height:60px">Sparkle</div></div></div></div></div></figure>'));
    const unknown = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(unknown.some((entry) => entry.rule === 'illustration.detail'), 'an unknown detail role is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<span data-art-ornament="dot" style="display:inline-block;position:absolute;left:10px;top:120px;width:6px;height:6px"></span></div></div></div></div></figure>'));
    const ornament = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(ornament.some((entry) => entry.rule === 'illustration.detail'), 'a free-floating ornament is caught');

    await draw('<figure><div class="scene" data-art role="img" aria-label="rank"><div class="layout" data-illustration-layout="focus"><div class="stage" data-illustration-stage><div class="track" data-illustration-track>'
      + '<div class="figure" data-art-part="hero" data-illustration-kind="hero"><div class="paint" data-art-paint><div class="body" data-art-body><span data-art-text data-art-role="title" style="font-size:30px">Hero</span></div></div></div>'
      + '</div></div></div></div></figure>');
    const rank = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(rank.some((entry) => entry.rule === 'illustration.rank'), 'a figure title above the heading cap is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<div class="link" data-art-link="link" style="width:80px;height:160px"><svg class="mark" data-art-link-mark="horizontal" viewBox="0 0 48 24" style="width:48px;height:24px;position:absolute;left:0;top:0"></svg><span data-art-link-copy style="position:absolute;left:0;top:30px;width:18px;display:flex;flex-direction:column"><span data-art-text data-art-role="link-label" style="display:block">Compact validated record</span></span></div></div></div></div></div></figure>'));
    const wrapped = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(wrapped.some((entry) => entry.rule === 'illustration.copy'), 'link copy beyond two lines is caught');

    const bypassStyle = style
      + '.bypass{position:relative;width:300px;height:80px}'
      + '.bridge{display:block;position:relative;width:300px;height:80px}'
      + '.paint{position:absolute;inset:0}'
      + '.route{--w:3px;--ahalf:6px;--ah:10px;color:#111}'
      + '.bar{position:absolute;left:60px;right:60px;top:10px;height:var(--w);background:currentColor}'
      + '.start{position:absolute;left:20px;top:10px;width:40px;height:60px;border-left:var(--w) solid currentColor}'
      + '.end{position:absolute;right:20px;top:10px;width:40px;height:60px;border-right:var(--w) solid currentColor}'
      + '.arrow{position:absolute;right:calc(-1 * var(--ahalf) - var(--w) / 2);bottom:-12px;width:calc(2 * var(--ahalf));height:var(--ah);background:currentColor;clip-path:polygon(50% 100%,0 0,100% 0)}'
      + '.mismatch .arrow{color:#777}'
      + '.shifted .arrow{right:calc(-1 * var(--ahalf) - var(--w) / 2 - 30px)}'
      + '.body{position:absolute;width:2px;height:2px}';
    const bypassMarkup = '<figure><div class="scene" data-art role="img" aria-label="bypass canary"><div class="layout" data-illustration-layout="focus"><div class="stage" data-illustration-stage><div class="track" data-illustration-track>'
      + '<div class="figure" data-art-part="left"><div class="body" data-art-body style="left:19px;top:20px"></div></div>'
      + '<div class="figure" data-art-part="right"><div class="body" data-art-body style="left:279px;top:20px"></div></div>'
      + '<div class="bypass" data-art-link="bad" data-art-link-bypass=""><span class="bridge" data-art-bridge data-art-detail="bypass">'
      + '<span class="paint route" data-art-bypass-paint="route">'
      + '<span class="bar" data-art-drop="bar"></span><span class="start" data-art-drop="start"></span>'
      + '<span class="end" data-art-drop="end"><span class="arrow" data-art-bypass-arrow=""></span></span>'
      + '</span></span></div></div></div></div></div></figure>';
    await page.goto('data:text/html,' + encodeURIComponent('<!doctype html><style>' + bypassStyle + '</style>' + bypassMarkup.replace('class="bypass"', 'class="bypass mismatch"')));
    const mismatched = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(mismatched.some((entry) => entry.rule === 'illustration.link' && entry.detail.includes('paint different colors')),
      'bypass parts with different paint colors are caught');

    await page.goto('data:text/html,' + encodeURIComponent('<!doctype html><style>' + bypassStyle + '</style>' + bypassMarkup.replace('class="bypass"', 'class="bypass shifted"')));
    const shifted = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(shifted.some((entry) => entry.rule === 'illustration.link' && entry.detail.includes('off its route')),
      'an arrowhead off its drop centreline is caught');

    const anchored = bypassMarkup
      .replace('data-art-part="left"', 'data-art-part="left" data-art-bypass-anchor=""')
      .replace('data-art-part="right"', 'data-art-part="right" data-art-bypass-anchor=""')
      .replace('style="left:279px;top:20px"', 'style="left:279px;top:120px;width:20px;height:20px;border:3px solid #111;box-sizing:border-box"')
      .replace('class="bypass"', 'class="bypass detached"');
    await page.goto('data:text/html,' + encodeURIComponent('<!doctype html><style>' + bypassStyle + '.detached .arrow{bottom:60px}' + '</style>' + anchored));
    const detached = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(detached.some((entry) => entry.rule === 'illustration.link' && entry.detail.includes('arrow does not reach')),
      'an arrow that stops above its target figure is caught');

    const overshot = anchored.replace('class="bypass detached"', 'class="bypass overshot"');
    await page.goto('data:text/html,' + encodeURIComponent('<!doctype html><style>' + bypassStyle + '.overshot .arrow{bottom:-60px}' + '</style>' + overshot));
    const penetrating = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(penetrating.some((entry) => entry.rule === 'illustration.link' && entry.detail.includes('enters its figure border')),
      'an arrowhead that enters the target border band is caught');
  } finally {
    await browser.close();
  }
});

/* The art scene law: every declared part stays inside its scene and clear of
   every declared occluder, in the still pose and sampled motion. */
test('law: every art scene keeps its parts inside and clear', async () => {
  const failures: string[] = [];
  for (const viewport of LAW_VIEWPORTS) {
    await setViewport(viewport.width, viewport.height);
    for (const route of routes) {
      if (route.ssr === false) continue;
      const at = { page: route.id, viewport: `${viewport.width}x${viewport.height}` };
      await goto(route.path);
      await waitForFonts();
      const reduced = await evaluate<ArtViolation[]>(ART_SCENE_PROBE);
      for (const violation of reduced) failures.push(formatArtViolation(violation, at));
      await activePage().emulateMedia({ reducedMotion: 'no-preference' });
      const moving = await evaluate<ArtViolation[]>(ART_SCENE_PROBE);
      for (const violation of moving) failures.push(formatArtViolation(violation, at));
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
});

test('law canary: the art gate catches occlusion, escape, and bad names', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const sheet = 'html,body{margin:0}.scene{position:relative;width:300px;height:200px}.occluder{position:absolute;left:100px;top:60px;width:60px;height:60px}.part{position:absolute;width:40px;height:40px}@keyframes slide{from{left:10px}to{left:120px}}';
  const draw = (markup: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style>${markup}`));
  try {
    await draw('<figure><div class="scene" data-art role="img" aria-label="canary"><div class="occluder" data-art-occluder="core"></div><div class="part" data-art-part="ok" style="left:10px;top:10px"></div><div class="part" data-art-part="under" style="left:120px;top:70px"></div><div class="part" data-art-part="escape" style="left:270px;top:10px"></div></div></figure>');
    const found = await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE);
    assert.ok(found.some((entry) => entry.rule === 'art.occluded' && entry.part === 'under'), 'a part under the occluder is caught');
    assert.ok(found.some((entry) => entry.rule === 'art.escape' && entry.part === 'escape'), 'a part outside the scene is caught');

    await draw('<figure><div class="scene" data-art role="img" aria-label="moving"><div class="occluder" data-art-occluder="core"></div><div class="part" data-art-part="mover" style="left:10px;top:70px;animation:slide 2s linear infinite"></div></div></figure>');
    const moving = await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE);
    assert.ok(moving.some((entry) => entry.rule === 'art.occluded' && entry.part === 'mover'), 'a moving part crossing the occluder is caught');

    await draw('<figure><div class="scene" data-art role="img" aria-label="clean"><div class="occluder" data-art-occluder="core"></div><div class="part" data-art-part="ok" style="left:10px;top:10px"></div></div></figure>');
    assert.deepEqual(await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE), [], 'a clean scene passes');

    await draw('<figure><div class="scene" data-art></div></figure>');
    const unnamed = await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE);
    assert.ok(unnamed.some((entry) => entry.rule === 'art.unnamed'), 'an unnamed scene is caught');
  } finally {
    await browser.close();
  }
});

test('law canary: the label gate catches a box over a tile', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const sheet = 'html,body{margin:0}.canvas{position:relative;width:300px;height:160px}.tile{position:absolute;left:100px;top:0;width:60px;height:40px}.label{position:absolute;top:5px;width:40px;height:15px;font:12px/15px sans-serif;white-space:nowrap}';
  const draw = (left: number): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style><div class="canvas" data-diagram="canary"><svg style="position:absolute;inset:0"></svg><div class="tile" data-diagram-node="fix"></div><span class="label" style="left:${left}px" data-diagram-edge-label="edge-0">ok</span></div>`));
  try {
    await draw(90);
    const found = await page.evaluate<DiagramLabelIssue[]>(DIAGRAM_LABEL_PROBE);
    assert.ok(found.some((entry) => entry.problem === 'node' && entry.detail === 'fix'), 'a label over a tile is a violation');

    await draw(0);
    assert.deepEqual(await page.evaluate<DiagramLabelIssue[]>(DIAGRAM_LABEL_PROBE), [], 'a label clear of the tile is clean');
  } finally {
    await browser.close();
  }
});

/* The live token sheet is appended after the authored sheets. The role law
   must hold in that document too: the stored-brand state is the reader's
   returning visit, not a test fixture. */
test('law: a stored brand keeps the desktop composition', async () => {
  await setViewport(1440, 900);
  const failures = [];
  for (const pathName of ['/', '/surface/']) {
    await gotoApplied(pathName, DEFAULT_BRAND);
    await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, `${pathName} fonts`);
    const found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
    for (const violation of found) failures.push(formatOverlap(violation, { page: pathName, viewport: '1440x900' }));
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
});

test('law canary: the overlap gate catches every declared role rule', async () => {
  const inject = (html: string): Promise<unknown> => evaluate(`(() => { document.body.insertAdjacentHTML('beforeend', ${JSON.stringify(html)}); return true; })()`);
  const clear = () => evaluate(`(() => { document.querySelectorAll('[data-canary]').forEach((el) => el.remove()); return true; })()`);
  const slot = (found: OverlapViolation[], rule: string, name: string): boolean =>
    (found as SlotViolation[]).some((v) =>
    v.rule === rule &&
    [v.a?.slot, v.b?.slot, v.owner?.slot, v.target?.slot, v.covering?.slot, v.top?.slot, v.low?.slot].includes(name));
  await setViewport(1440, 900);
  await goto('/');
  await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, 'canary fonts');

  await inject(`<div data-canary data-role="flow" data-slot="a" style="position:fixed;left:100px;top:100px;width:200px;height:100px"></div>
    <div data-canary data-role="flow" data-slot="b" style="position:fixed;left:150px;top:120px;width:200px;height:100px"></div>`);
  let found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(slot(found, 'layout.overlap', 'a') && slot(found, 'layout.overlap', 'b'), 'two flow boxes overlap');
  await clear();

  await inject(`<div data-canary data-role="flow" data-slot="c" style="position:fixed;left:100px;top:300px;width:120px;height:80px"></div>
    <div data-canary data-role="floating" data-slot="d" style="position:fixed;left:120px;top:320px;width:60px;height:60px;z-index:20"></div>`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(!slot(found, 'layout.overlap', 'd'), 'floating may cross flow');
  assert.ok(slot(found, 'layout.inset', 'd'), 'a floating box declares its inset');
  await clear();

  await inject(`<div data-canary data-role="flow" data-slot="under" style="position:fixed;left:100px;top:300px;width:120px;height:80px;z-index:10"></div>
    <div data-canary data-role="floating" data-slot="below" style="position:fixed;left:120px;top:320px;width:60px;height:60px;z-index:0"></div>`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(slot(found, 'layout.layer', 'below'), 'the higher role must be the hit');
  await clear();

  await inject(`<div data-canary data-role="floating" data-slot="e" style="position:fixed;left:0;top:0;width:60px;height:60px;z-index:20"></div>`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(found.some((v) => v.rule === 'layout.overlap' && [v.a?.slot, v.b?.slot].includes('e')), 'floating may not cross chrome');
  await clear();

  await inject(`<div data-canary data-role="flow" data-slot="esc" style="position:fixed;left:400px;top:100px;width:100px;height:100px">
      <div style="width:220px;height:20px"></div>
    </div>`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(slot(found, 'layout.escape', 'esc'), 'a flow child may not escape its slot');
  await clear();

  const target = await evaluate<TargetProbe>(`(() => {
    const el = [...document.querySelectorAll('main a[href]')].find((n) => n.getClientRects().length);
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  })()`);
  await inject(`<div data-canary data-role="floating" data-slot="cover" style="position:fixed;left:${target.left}px;top:${target.top}px;width:${Math.max(24, target.width)}px;height:${Math.max(24, target.height)}px;z-index:20"></div>`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(slot(found, 'layout.occluded', 'cover'), 'a floating box may not take a target');
  await clear();

  await evaluate(`document.documentElement.style.scrollPaddingTop = '0px'`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(found.some((v) => v.rule === 'chrome.focus-hidden'), 'the scroll reserve is checked');
  await evaluate(`document.documentElement.style.removeProperty('scroll-padding-top')`);
});


/* The composition law: one content container, one page grid, and one measure
   that all opening and body boxes share. The legacy document pages keep their
   own inner grids until the L2 ratchet; the frame edges are still checked. */
const READ_GEOMETRY = `(() => {
  const box = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { l: b.left, r: b.right, w: b.width };
  };
  const wraps = [...document.querySelectorAll('main .wrap')];
  const section = document.querySelector('.page-section');
  const active = document.querySelector('.docs-tree a[aria-current="page"]');
  const proseEl = section?.querySelector('.page-section__body [data-measure="prose"]');
  const rootStyle = getComputedStyle(document.documentElement);
  const headerContentEl = document.querySelector('.page-header__content') || section?.querySelector('.page-section__header');
  const mainEl = document.querySelector('.document-frame__main');
  return {
    wraps: wraps.length,
    nested: wraps.some((el) => el.parentElement?.closest('.wrap')),
    mainTracks: mainEl ? getComputedStyle(mainEl).gridTemplateColumns : null,
    main: box(mainEl),
    aside: box(document.querySelector('.document-frame__aside')),
    pill: active ? box(active) : null,
    headerContent: box(headerContentEl),
    section: box(section),
    sectionHeader: box(section?.querySelector('.page-section__header')),
    proseChild: box(proseEl),
    proseAvailable: proseEl?.parentElement ? proseEl.parentElement.getBoundingClientRect().width : Number.NaN,
    band: box(section?.querySelector('.page-section__body > *:not(.layout-grid):not([data-measure="prose"])')),
    proseMeasure: rootStyle.getPropertyValue('--measure-prose').trim(),
    proseMax: proseEl ? getComputedStyle(proseEl).maxInlineSize : '',
    headerCaps: [...(headerContentEl?.querySelectorAll('[data-measure]') ?? [])]
      .map((el) => getComputedStyle(el).maxInlineSize),
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  };
})()`;

const STRICT_GEOMETRY = ['/', '/surface/', '/surface/architecture/', '/process/'];
/* The docs set carries every seam kind: hero, section, close, and pager. */
const SEAM_ROUTES = ['/', '/surface/', '/process/execution/'];
const FRAME_GEOMETRY = ['/design-system/', '/design-system/reference/'];

test('geometry: one wrap, one grid, and one measure on the frame routes', async () => {
  const failures = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  for (const [width, height] of BOUNDARY_VIEWPORTS) {
    await setViewport(width, height);
    for (const pathName of [...STRICT_GEOMETRY, ...FRAME_GEOMETRY]) {
      await goto(pathName);
      await waitForStyles();
      await waitForFonts();
      const g = await evaluate<GeometryProbe>(READ_GEOMETRY);
      const at = `${pathName} ${width}`;
      const strict = STRICT_GEOMETRY.includes(pathName);
      if (strict && g.wraps !== 1) failures.push(`${at}: ${g.wraps} content wraps`);
      if (strict && g.nested) failures.push(`${at}: nested wrap`);
      if (strict && g.mainTracks !== null && g.mainTracks === 'none') failures.push(`${at}: document main lost its inherited tracks`);
      if (g.scrollWidth > g.width + 1) failures.push(`${at}: horizontal overflow`);
      if (g.main && g.aside) {
        if (width > 1024) {
          if (g.aside.r > g.main.l + 1) failures.push(`${at}: aside overlaps main`);
          if (g.pill) {
            const gutter = g.main.l - g.aside.r;
            if (g.main.l - g.pill.r < gutter - 1) failures.push(`${at}: docs tree eats the frame gutter`);
          }
        } else if (!near(g.aside.l, g.main.l) || !near(g.aside.r, g.main.r)) {
          failures.push(`${at}: frame does not stack`);
        }
      }
      if (strict && g.headerContent && g.sectionHeader) {
        if (!near(g.headerContent.l, g.sectionHeader.l) || !near(g.headerContent.r, g.sectionHeader.r)) {
          failures.push(`${at}: page and section headers do not share the band edge`);
        }
        if (g.main && g.headerContent.w > g.main.w + 1) failures.push(`${at}: header exceeds the main slot`);
      }
      if (strict && g.headerContent && g.section) {
        if (!near(g.headerContent.l, g.section.l) || !near(g.headerContent.r, g.section.r)) {
          failures.push(`${at}: header does not fill the band`);
        }
      }
      if (strict && g.headerContent && g.sectionHeader && g.proseChild) {
        if (!near(g.sectionHeader.l, g.proseChild.l)) {
          failures.push(`${at}: header and prose do not share a left edge`);
        }
        if (g.proseMeasure === 'none') {
          if (g.proseMax !== 'none') failures.push(`${at}: default prose carries a cap (${g.proseMax})`);
          if (Number.isFinite(g.proseAvailable) && !near(g.proseChild.w, g.proseAvailable)) {
            failures.push(`${at}: prose ${g.proseChild.w.toFixed(1)} does not fill its ${g.proseAvailable.toFixed(1)} slot`);
          }
          for (const cap of g.headerCaps) {
            if (cap !== 'none') failures.push(`${at}: default header text carries a cap (${cap})`);
          }
        }
      }
      if (g.band && g.section) {
        if (!near(g.band.l, g.section.l) || !near(g.band.r, g.section.r)) {
          failures.push(`${at}: band object leaves the section band`);
        }
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n'));
});

/* A pack may still opt into a reading cap. The cap then narrows the text part
   without changing the header or band placement. */
test('geometry: a pack can opt into a reading cap', async () => {
  await setViewport(1440, 900);
  await gotoApplied('/process/', { ...DEFAULT_BRAND, measure: { prose: '30ch' } } as BrandState);
  const cap = await evaluate<{ max: string; w: number; parent: number; header: number; section: number }>(`(() => {
    const prose = document.querySelector('.page-section__body [data-measure="prose"]');
    const header = document.querySelector('.page-header__content');
    const section = document.querySelector('.page-section');
    const box = (el) => el.getBoundingClientRect();
    return {
      max: getComputedStyle(prose).maxInlineSize,
      w: box(prose).width,
      parent: box(prose.parentElement).width,
      header: box(header).width,
      section: box(section).width,
    };
  })()`);
  assert.notEqual(cap.max, 'none', 'the opt-in cap resolves on the text part');
  assert.ok(cap.w < cap.parent - 1, `prose ${cap.w.toFixed(1)} stays narrower than its ${cap.parent.toFixed(1)} slot`);
  assert.ok(Math.abs(cap.header - cap.section) <= 1, 'the header still fills the band under a reading cap');
});

/* Both halves of the band law can fail: the probe sees a band object narrowed
   by a literal span, so a future stylesheet regression cannot pass silently. */
test('geometry: a narrowed band object fails the band law', async () => {
  await setViewport(1440, 900);
  await goto('/surface/architecture/');
  await waitForStyles();
  const before = await evaluate<GeometryProbe>(READ_GEOMETRY);
  await evaluate(`document.querySelector('.page-section__body > *:not([data-measure="prose"]):not(.layout-grid)')?.style.setProperty('grid-column', 'span 7')`);
  const after = await evaluate<GeometryProbe>(READ_GEOMETRY);
  assert.ok(before.band && after.band && before.section && after.section);
  assert.ok(Math.abs(before.band.l - before.section.l) <= 1, 'the untouched band fills the section');
  assert.ok(after.band.w < before.band.w - 1, 'the canary narrows the band');
  assert.ok(after.band.w < after.section.w - 1, 'the band law can see the narrowed band');
});

/* A tile group is a band object. It fills the section slot at every rung, so
   the cards keep equal air on both sides whatever the frame column count. */
const GRID_GEOMETRY = ['/docs/', '/design-system/', '/design-system/components/'];

test('geometry: a tile group fills the section band', async () => {
  const failures: string[] = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  for (const [width, height] of [[1440, 900], [900, 900], [375, 812]] as const) {
    await setViewport(width, height);
    for (const pathName of GRID_GEOMETRY) {
      await goto(pathName);
      await waitForStyles();
      const pairs = await evaluate<{ id: string; section: { l: number; r: number }; grid: { l: number; r: number } }[]>(`(() => {
        const read = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right }; };
        return [...document.querySelectorAll('.page-section__body > .layout-grid')].map((grid) => ({
          id: grid.id,
          section: read(grid.closest('.page-section')),
          grid: read(grid),
        }));
      })()`);
      if (pairs.length === 0) failures.push(`${pathName} ${width}: no tile group`);
      for (const pair of pairs) {
        if (!near(pair.section.l, pair.grid.l) || !near(pair.section.r, pair.grid.r)) {
          failures.push(`${pathName} ${width}: ${pair.id || 'grid'} leaves the band (${pair.grid.l}-${pair.grid.r} vs ${pair.section.l}-${pair.section.r})`);
        }
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n'));
});


/* Every pack must resolve the semantic roles inside its own column count. The
   shell keeps two slots on one row, the internal grids match the pack count,
   and no pack creates implicit tracks or horizontal overflow. */
test('geometry: every pack resolves its roles within the grid', async () => {
  const failures: string[] = [];
  for (const pack of PACK_KEYS) {
    await setViewport(1440, 900);
    await gotoApplied('/surface/architecture/', { pack } as BrandState);
    const probe = await evaluate<{
      cols: number; tracks: number; overflow: number; aside: { x: number; y: number; w: number };
      main: { x: number; y: number; w: number }; section: number; child: number; spans: Record<string, string>;
    }>(`(() => {
      const root = getComputedStyle(document.documentElement);
      const frame = document.querySelector('.document-frame');
      const aside = document.querySelector('.document-frame__aside').getBoundingClientRect();
      const main = document.querySelector('.document-frame__main').getBoundingClientRect();
      const section = document.querySelector('.page-section').getBoundingClientRect();
      const child = document.querySelector('.page-section__body > *').getBoundingClientRect();
      return {
        cols: Number(root.getPropertyValue('--grid-columns')),
        tracks: getComputedStyle(frame).gridTemplateColumns.split(' ').length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        aside: { x: aside.x, y: aside.y, w: aside.width },
        main: { x: main.x, y: main.y, w: main.width },
        section: section.width,
        child: child.width,
        spans: {
          aside: root.getPropertyValue('--layout-span-document-aside').trim(),
          main: root.getPropertyValue('--layout-span-document-main').trim(),
        },
      };
    })()`);
    const at = `${pack}:`;
    if (probe.tracks !== probe.cols) failures.push(`${at} implicit tracks ${probe.tracks} for ${probe.cols} columns`);
    if (probe.overflow > 1) failures.push(`${at} horizontal overflow ${probe.overflow}px`);
    if (Math.abs(probe.aside.y - probe.main.y) > 1) failures.push(`${at} aside/main wrapped (${probe.aside.y} vs ${probe.main.y})`);
    if (probe.main.x <= probe.aside.x) failures.push(`${at} aside/main ordered wrong`);
    if (probe.child <= 0 || probe.child > probe.section + 1) failures.push(`${at} measure ${probe.child} outside section ${probe.section}`);
    for (const [role, span] of Object.entries(probe.spans)) {
      const n = Number(span);
      if (!Number.isInteger(n) || n < 1 || n > probe.cols) failures.push(`${at} ${role} span ${span} for ${probe.cols} columns`);
    }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});

/* A long linear flow keeps a folded landscape reading for the docs column.
   The full row stays unreachable there, so falling back to the column would
   waste the page width. */
test('diagrams: doc-roles paints the wrapped landscape reading in the docs column', async () => {
  for (const width of [1084, 1440] as const) {
    await setViewport(width, 900);
    await navigate('/diagrams/');
    const found = await evaluate<{
      reading: number;
      slot: number;
      canvas: { width: number; height: number };
      scroll: number;
      client: number;
    }>(`(() => {
      const figure = document.querySelector('[data-diagram-figure="doc-roles"]');
      const frames = [...figure.querySelectorAll('[data-component="Diagram"]')];
      const painted = frames.find((frame) => frame.getClientRects().length > 0);
      const canvas = painted.querySelector('[data-diagram-canvas]');
      const port = canvas.parentElement;
      const slot = figure.querySelector('[data-diagram-slot]');
      const box = canvas.getBoundingClientRect();
      return {
        reading: Number(painted.getAttribute('data-diagram-reading')),
        slot: slot.clientWidth,
        canvas: { width: box.width, height: box.height },
        scroll: port.scrollWidth,
        client: port.clientWidth,
      };
    })()`);
    assert.ok(!Number.isNaN(Number(found.reading)), `@${width}: the docs column paints a reading (${found.slot}px slot)`);
    assert.ok(found.canvas.width <= found.slot + 0.5, `@${width}: the wrapped reading fits its slot`);
    assert.ok(found.canvas.height < found.slot, `@${width}: the wrapped reading stays compact`);
    assert.ok(found.scroll <= found.client + 1, `@${width}: the wrapped frame holds its drawing`);
  }
});

/* Each diagram owns its detail state. The role, shape, repeat, and truth
   figures live on one page and must select, mark, and link independently. */
test('diagrams: tiles open scoped detail panels independently', async () => {
  await setViewport(1440, 900);
  await navigate('/diagrams/');
  await waitFor(
    () => evaluate(`document.querySelectorAll('[data-diagram-figure][data-detail="ready"]').length >= 4`),
    10000,
    'detail switches',
  );
  const read = () => evaluate<{
    roles: string[]; shapes: string[]; repeats: string[]; truth: string[];
    hash: string; focus: string; marked: string | null; text: string;
  }>(`(() => {
    const figure = (id) => document.querySelector('[data-diagram-figure="' + id + '"]');
    const visible = (id) => [...figure(id).querySelectorAll('[data-detail-panel]')]
      .filter((panel) => panel.getClientRects().length > 0)
      .map((panel) => panel.id);
    const open = figure('doc-roles').querySelector('[data-detail-panel]:not([hidden])');
    const link = [...figure('doc-roles').querySelectorAll('[data-diagram-node="classifier"] a')]
      .find((node) => node.getClientRects().length > 0);
    return {
      roles: visible('doc-roles'),
      shapes: visible('doc-flows'),
      repeats: visible('doc-repeats'),
      truth: visible('doc-inspector'),
      hash: location.hash,
      focus: document.activeElement ? document.activeElement.textContent : '',
      marked: link ? link.getAttribute('aria-current') : null,
      text: open ? open.textContent : '',
    };
  })()`);
  const start = await read();
  assert.deepEqual(start.roles, [], 'no role panel opens before selection');
  assert.deepEqual(start.shapes, [], 'no shape panel opens before selection');
  assert.deepEqual(start.repeats, [], 'no repeat panel opens before selection');
  assert.deepEqual(start.truth, [], 'no truth panel opens before selection');
  assert.equal(start.marked, null, 'no tile is marked before selection');
  await evaluate(`(() => {
    const tile = [...document.querySelectorAll('[data-diagram-figure="doc-roles"] [data-diagram-node="classifier"] a')]
      .find((node) => node.getClientRects().length > 0);
    tile.click();
  })()`);
  const roles = await read();
  assert.deepEqual(roles.roles, ['vocabulary-figure-detail-classifier'], 'the classifier tile opens its role panel');
  assert.deepEqual(roles.truth, [], 'the other diagram keeps its empty rail');
  assert.equal(roles.hash, '#vocabulary-figure-detail-classifier', 'the scoped panel is linkable');
  assert.match(roles.focus, /Classifier/, 'focus lands on the panel heading');
  assert.equal(roles.marked, 'location', 'the chosen tile carries the selection');
  assert.match(roles.text, /Model classifier/, 'the panel carries the role label');
  assert.match(roles.text, /Dotted/, 'the panel carries the channel');
  assert.match(roles.text, /Strong/, 'the panel carries the weight');
  await evaluate(`(() => {
    const tile = [...document.querySelectorAll('[data-diagram-figure="doc-flows"] [data-diagram-node="prepare"] a')]
      .find((node) => node.getClientRects().length > 0);
    tile.click();
  })()`);
  const shapes = await read();
  assert.deepEqual(shapes.shapes, ['rendering-flows-detail-hexagon'], 'the prepare tile opens its shape panel');
  assert.deepEqual(shapes.roles, ['vocabulary-figure-detail-classifier'], 'the roles panel stays selected');
  assert.deepEqual(shapes.repeats, [], 'the repeat panel keeps its empty rail');
  assert.equal(shapes.hash, '#rendering-flows-detail-hexagon', 'the shape panel is linkable');
  assert.match(shapes.focus, /Prepare/, 'focus lands on the shape panel heading');
  const shapeText = await evaluate<string>(`document.querySelector('#rendering-flows-detail-hexagon').textContent`);
  assert.match(shapeText, /Preparation/, 'the shape panel carries the shape label');
  assert.match(shapeText, /notation/, 'the shape panel carries the shape kind');
  assert.match(shapeText, /4/, 'the shape panel carries the key order');
  await evaluate(`(() => {
    const tile = [...document.querySelectorAll('[data-diagram-figure="doc-inspector"] [data-diagram-node="compile"] a')]
      .find((node) => node.getClientRects().length > 0);
    tile.click();
  })()`);
  const both = await read();
  assert.deepEqual(both.roles, ['vocabulary-figure-detail-classifier'], 'the roles panel stays selected');
  assert.deepEqual(both.shapes, ['rendering-flows-detail-hexagon'], 'the shape panel stays selected');
  assert.deepEqual(both.truth, ['truth-figure-detail-compile'], 'the truth panel selects its own target');
  assert.equal(await evaluate('document.querySelectorAll("#vocabulary-roles, #vocabulary-shapes, #vocabulary-kinds").length'), 0, 'the tables are gone');
  assert.deepEqual(errors, []);
});

/* The drawing is the page, so it must keep its four-row wide reading in a
   desktop slot and fall back to the column when the slot is narrower. */
test('precommit: the map paints the widest reading that fits the slot', async () => {
  for (const [width, height] of [[1440, 900], [1216, 900], [1024, 900], [375, 812]] as const) {
    await setViewport(width, height);
    await navigate('/process/precommit-review/');
    const reading = await evaluate<{ reading: number; widths: number[]; slot: number; scroll: number; client: number; portrait: boolean }>(`(() => {
      const measure = (canvas) => {
        const style = getComputedStyle(canvas);
        const w = parseFloat(style.getPropertyValue('--diagram-w')) || 0;
        const h = parseFloat(style.getPropertyValue('--diagram-h')) || 0;
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:calc(' + w
          + ' * var(--graphics-unit));block-size:calc(' + h + ' * var(--graphics-unit))';
        document.body.append(probe);
        const box = probe.getBoundingClientRect().width;
        probe.remove();
        return box;
      };
      const figure = document.querySelector('#map [data-diagram-figure]');
      const slotEl = figure.querySelector('[data-diagram-slot]');
      const slot = slotEl ? slotEl.clientWidth : figure.clientWidth;
      const frames = [...figure.querySelectorAll('[data-diagram-reading]')];
      const painted = frames.find((frame) => frame.getClientRects().length > 0);
      const canvas = painted ? painted.querySelector('[data-diagram-canvas]') : null;
      const port = canvas ? canvas.parentElement : null;
      return {
        reading: painted ? Number(painted.getAttribute('data-diagram-reading')) : -1,
        widths: frames.map((frame) => measure(frame.querySelector('[data-diagram-canvas]'))),
        slot,
        scroll: port ? port.scrollWidth : 0,
        client: port ? port.clientWidth : 0,
        portrait: window.matchMedia('(orientation: portrait)').matches,
      };
    })()`);
    const fitting = reading.widths
      .map((widthPx, index) => ({ index, widthPx }))
      .filter((candidate) => candidate.widthPx <= reading.slot + 0.5);
    const expected = reading.portrait || fitting.length === 0
      ? 0
      : fitting.reduce((best, candidate) => candidate.widthPx > best.widthPx ? candidate : best).index;
    assert.equal(reading.reading, expected, `@${width}: the map paints the widest reading that fits (${reading.widths.join('/')} in ${reading.slot})`);
    if ((reading.widths[reading.reading] || 0) <= reading.slot + 0.5) {
      assert.ok(reading.scroll <= reading.client + 1, `@${width}: the selected frame holds its drawing (${reading.scroll} of ${reading.client})`);
    }
    const copy = await evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE);
    assert.deepEqual(copy.map((entry) => formatDiagramCopy(entry, `@${width}`)), [], `@${width}: the map copy shares one column`);
  }
});

/* The tile is the index. One panel opens, the tile states the choice, and the
   choice is linkable, so the page needs no second list of its own. */
test('precommit: a tile opens its step detail beside the drawing', async () => {
  await setViewport(1440, 900);
  await navigate('/process/precommit-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
  const read = () => evaluate<{ visible: string[]; hash: string; focus: string; marked: string | null; rail: boolean }>(`(() => {
    const panels = [...document.querySelectorAll('[data-detail-panel]')];
    const set = document.querySelector('[data-detail-set]');
    const canvas = [...document.querySelectorAll('#map [data-diagram]')].find((node) => node.getClientRects().length);
    const inspector = document.querySelector('[data-diagram-inspector]');
    return {
      visible: panels.filter((panel) => panel.getClientRects().length > 0).map((panel) => panel.id),
      hash: location.hash,
      focus: document.activeElement ? document.activeElement.textContent : '',
      marked: [...document.querySelectorAll('[data-diagram-node="stage"] a')]
        .find((node) => node.getClientRects().length > 0)?.getAttribute('aria-current') ?? null,
      rail: Boolean(set && canvas && inspector
        && inspector.getBoundingClientRect().left > canvas.getBoundingClientRect().right),
    };
  })()`);
  const start = await read();
  assert.deepEqual(start.visible, [], 'no panel opens before selection');
  assert.equal(start.hash, '', 'the page starts without a panel hash');
  assert.equal(start.rail, true, 'the rail sits beside the drawing');
  await evaluate('[...document.querySelectorAll(\'[data-diagram-node="stage"] a\')].find((node) => node.getClientRects().length > 0).click()');
  const opened = await read();
  assert.deepEqual(opened.visible, ['map-diagram-detail-step-stage'], 'the chosen panel replaces the open one');
  assert.equal(opened.hash, '#map-diagram-detail-step-stage', 'the choice is linkable');
  assert.match(opened.focus, /Stage diff/, 'focus lands on the panel heading');
  assert.equal(opened.marked, 'location', 'the chosen tile carries the selection');
  assert.deepEqual(errors, []);
});

test('precommit: the detail panel reads as part of the diagram frame', async () => {
  await setViewport(1440, 900);
  await navigate('/process/precommit-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
  await evaluate('[...document.querySelectorAll(\'[data-diagram-node="detect"] a\')].find((node) => node.getClientRects().length > 0).click()');
  await waitFor(() => evaluate(`(() => {
    const figure = document.querySelector('#map [data-diagram-figure]');
    const inspector = figure.querySelector('[data-diagram-inspector]');
    const body = figure.querySelector('[data-diagram-body]');
    return Math.abs(inspector.getBoundingClientRect().top - body.getBoundingClientRect().top) <= 2;
  })()`), 2000, 'panel rail alignment');
  const read = await evaluate<{
    panelBorder: string; panelBg: string; panelLeft: number; panelRight: number;
    frameLeft: number; frameRight: number; frameBg: string; seam: number;
    inspectorTop: number; bodyTop: number; current: boolean;
    tileRole: string | null; panelRole: string | null;
  }>(`(() => {
    const figure = document.querySelector('#map [data-diagram-figure]');
    const panel = figure.querySelector('[data-detail-panel]:not([hidden])');
    const inspector = figure.querySelector('[data-diagram-inspector]');
    const body = figure.querySelector('[data-diagram-body]');
    const rail = figure.querySelector('[data-diagram-rail]');
    const tile = [...figure.querySelectorAll('[data-diagram-node="detect"] a')]
      .find((node) => node.getClientRects().length > 0);
    const node = tile.closest('[data-diagram-node]');
    const panelBox = panel.getBoundingClientRect();
    const frameBox = body.getBoundingClientRect();
    return {
      panelBorder: getComputedStyle(panel).borderTopWidth,
      panelBg: getComputedStyle(panel).backgroundColor,
      panelLeft: panelBox.left, panelRight: panelBox.right,
      frameLeft: frameBox.left, frameRight: frameBox.right,
      frameBg: getComputedStyle(body).backgroundColor,
      seam: parseFloat(getComputedStyle(rail).borderLeftWidth),
      inspectorTop: inspector.getBoundingClientRect().top,
      bodyTop: body.getBoundingClientRect().top,
      current: panel.hasAttribute('data-current'),
      tileRole: node.getAttribute('data-diagram-role'),
      panelRole: panel.getAttribute('data-diagram-role'),
    };
  })()`);
  assert.equal(read.panelBorder, '0px', 'the rail panel paints no independent border');
  assert.equal(read.panelBg, 'rgba(0, 0, 0, 0)', 'the rail panel paints no independent fill');
  assert.notEqual(read.frameBg, 'rgba(0, 0, 0, 0)', 'the shared diagram frame owns the surface');
  assert.ok(read.seam > 0, 'the shared frame owns one seam between drawing and rail');
  assert.ok(read.panelLeft >= read.frameLeft && read.panelRight <= read.frameRight + 0.5,
    'the panel sits inside the shared frame');
  assert.equal(read.current, true, 'the panel carries the selected state');
  assert.equal(read.panelRole, read.tileRole, 'the panel and its tile carry one role');
  assert.ok(Math.abs(read.inspectorTop - read.bodyTop) <= 2,
    `the rail starts at the diagram body top (${read.inspectorTop} vs ${read.bodyTop})`);
  assert.deepEqual(errors, []);
});

test('precommit: ledger schema pairs copy and code as a hero band', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/process/precommit-review/');
    const probe = await evaluate<{
      overflow: number;
      section: { left: number; right: number };
      header: { left: number; right: number; top: number; bottom: number; width: number };
      code: { left: number; right: number; top: number; bottom: number; width: number };
    } | null>(`(() => {
      const section = document.querySelector('#ledger');
      const header = section ? section.querySelector('[data-component="Header"]') : null;
      const code = section ? section.querySelector('[data-code-block]') : null;
      if (!section || !header || !code) return null;
      const box = (el) => {
        const rect = el.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width };
      };
      return { overflow: document.documentElement.scrollWidth - innerWidth, section: box(section), header: box(header), code: box(code) };
    })()`);
    assert.ok(probe, `@${width}: the ledger section renders its header and code`);
    assert.ok(probe.overflow <= 1, `@${width}: the page has no horizontal overflow`);
    assert.ok(probe.code.left >= probe.section.left - 1 && probe.code.right <= probe.section.right + 1,
      `@${width}: the code stays inside the section`);
    if (width === 1440) {
      assert.ok(Math.abs(probe.header.top - probe.code.top) <= 1,
        `@${width}: copy and code share one top line (${probe.header.top} / ${probe.code.top})`);
      assert.ok(probe.header.right < probe.code.left,
        `@${width}: copy sits left of the code (${probe.header.right} / ${probe.code.left})`);
    } else {
      assert.ok(probe.code.top >= probe.header.bottom - 1,
        `@${width}: code stacks below the copy (${probe.code.top} / ${probe.header.bottom})`);
      assert.ok(Math.abs(probe.code.left - probe.header.left) <= 1,
        `@${width}: stacked copy and code share a left edge`);
    }
  }
  assert.deepEqual(errors, []);
});

test('precommit: the ledger panel links to the schema section', async () => {
  for (const width of [1440, 390]) {
    await setViewport(width, 900);
    await navigate('/process/precommit-review/');
    await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
    await evaluate('[...document.querySelectorAll(\'[data-diagram-node="create-ledger"] a\')].find((node) => node.getClientRects().length > 0).click()');
    const panel = await evaluate<{ code: number; link: string }>(`(() => {
      const open = document.querySelector('#map-diagram-detail-step-create-ledger');
      const link = open ? open.querySelector('a[href="#ledger"]') : null;
      return { code: open ? open.querySelectorAll('pre').length : -1, link: link && link.getClientRects().length ? link.textContent : '' };
    })()`);
    assert.equal(panel.code, 0, `@${width}: the panel carries no code block`);
    assert.match(panel.link, /ledger entry shape/i, `@${width}: the panel links to the schema`);
    await evaluate('document.querySelector(\'#map-diagram-detail-step-create-ledger a[href="#ledger"]\').click()');
    await waitFor(() => evaluate('location.hash === "#ledger"'), 5000, 'ledger anchor');
    await waitFor(() => evaluate(`(() => {
      const ledger = document.querySelector('#ledger');
      if (!ledger) return false;
      const rect = ledger.getBoundingClientRect();
      return rect.top < innerHeight && rect.bottom > 0;
    })()`), 5000, 'ledger section in view');
    const target = await evaluate<{ code: string; sheet: boolean }>(`(() => {
      const block = document.querySelector('#ledger pre');
      const set = document.querySelector('[data-detail-set]');
      return {
        code: block ? block.textContent : '',
        sheet: Boolean(set && set.hasAttribute('data-open')),
      };
    })()`);
    assert.match(target.code, /interface LedgerEntry/, `@${width}: ledger interface is in the schema section`);
    assert.match(target.code, /actionFiles: string\[\] \| null/, `@${width}: the interface includes claimed files`);
    assert.equal(target.sheet, false, `@${width}: the sheet closes before the jump`);
  }
  assert.deepEqual(errors, []);
});

test('precommit: the routing figure stays inside the page column', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/process/precommit-review/');
    const probe = await evaluate<{
      overflow: number;
      section: { left: number; right: number } | null;
      header: { bottom: number } | null;
      figure: { left: number; right: number; top: number } | null;
      scene: { left: number; right: number } | null;
    }>(`(() => {
      const box = (el) => {
        const rect = el.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      };
      const section = document.querySelector('#routing');
      const header = section ? section.querySelector('[data-component="Header"]') : null;
      const figure = section ? section.querySelector('[data-component="ArtScene"]') : null;
      const scene = section ? section.querySelector('[data-art]') : null;
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        section: section ? box(section) : null,
        header: header ? box(header) : null,
        figure: figure ? box(figure) : null,
        scene: scene ? box(scene) : null,
      };
    })()`);
    assert.ok(probe.section && probe.header && probe.figure && probe.scene,
      `@${width}: the routing section, header, and figure render`);
    assert.ok(probe.overflow <= 1, `@${width}: the page has no horizontal overflow`);
    assert.ok(probe.figure.left >= probe.section.left - 1 && probe.figure.right <= probe.section.right + 1,
      `@${width}: the routing figure stays inside the section`);
    assert.ok(probe.figure.top >= probe.header.bottom - 1, `@${width}: the figure sits below the section header`);
    assert.ok(probe.scene.left >= probe.figure.left - 1 && probe.scene.right <= probe.figure.right + 1,
      `@${width}: the scene stays inside its frame`);
  }
  assert.deepEqual(errors, []);
});

test('precommit: the routing figure holds one grid, axis, and scene order', async () => {
  for (const width of [1440, 1025, 1024, 768, 390]) {
    await setViewport(width, 900);
    await navigate('/process/precommit-review/');
    const probe = await evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    const at = { page: 'process-precommit-review', viewport: `${width}x900` };
    assert.equal(probe.length, 0, probe.map((found) => formatIllustrationViolation(found, at)).join('\n'));
    const ids = await evaluate<string[]>(
      `[...document.querySelectorAll('#routing [data-art-part]')].map((el) => el.getAttribute('data-art-part') || '')`
    );
    assert.deepEqual(ids, ['classifier', 'review', 'gate', 'fast', 'code'],
      `@${width}: figures keep scene order`);
    assert.ok(await evaluate<boolean>(`Boolean(document.querySelector('#routing [data-illustration-rail]'))`),
      `@${width}: the code rail anchors the scene`);
  }
  assert.deepEqual(errors, []);
});

test('precommit: the routing story is visible after the illustration', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/process/precommit-review/');
    const story = await evaluate<{ visible: boolean[]; ordered: boolean; link: string; overflow: number }>(`(() => {
      const section = document.querySelector('#routing');
      const figure = section?.querySelector('[data-component="ArtScene"]');
      const headings = [...(section?.querySelectorAll('h2, h3, h4') || [])];
      const paragraphs = [...(section?.querySelectorAll('p') || [])];
      const titles = ['Choose where judgment matters.', 'Check the evidence, not the claim.', 'Bound the run.'];
      const excerpts = ['A classifier selects', 'Reviewers return structured findings', 'The run stops after'];
      const parts = titles.flatMap((title, i) => [headings.find((el) => el.textContent.trim() === title),
        paragraphs.find((el) => el.textContent.includes(excerpts[i]))]);
      const link = section?.querySelector('a[href="/process/gates/"]');
      const nodes = [figure, ...parts, link];
      return {
        visible: nodes.map((el) => Boolean(el && el.getClientRects().length &&
          getComputedStyle(el).visibility === 'visible' && !el.closest('details:not([open])'))),
        ordered: nodes.every((el, i) => i === 0 || Boolean(nodes[i - 1] && el &&
          (nodes[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))),
        link: link?.textContent || '',
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    })()`);
    assert.ok(story.visible.every(Boolean), `@${width}: the figure, story and gates link are visible`);
    assert.ok(story.ordered, `@${width}: the narrative follows the figure in reading order`);
    assert.match(story.link, /review gates page/i, `@${width}: the story links to the shared gates`);
    assert.ok(story.overflow <= 1, `@${width}: the story does not widen the page`);
  }
  assert.deepEqual(errors, []);
});

/* A code block fills its slot; a wide line scrolls inside the pre. */
test('code block: fills its slot and wide code scrolls inside the column', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/design-system/components/code-block/');
    const probe = await evaluate<{
      pageOverflow: number;
      abstractLeft: number;
      blocks: Array<{ id: string; width: number; slot: number; overflow: number; leftGap: number; rightGap: number }>;
    }>(`(() => {
      const gap = (root) => {
        const rect = root.getBoundingClientRect();
        const parent = root.parentElement?.getBoundingClientRect();
        return parent ? { leftGap: rect.left - parent.left, rightGap: parent.right - rect.right } : { leftGap: 0, rightGap: 0 };
      };
      const blocks = [...document.querySelectorAll('[data-code-block][data-code-presentation="standard"]')].map((root) => {
        const meta = root.querySelector('[data-type-part="meta"]');
        const pre = root.querySelector('pre');
        const parent = root.parentElement;
        return {
          id: meta ? meta.textContent : '',
          width: root.getBoundingClientRect().width,
          slot: parent ? parent.getBoundingClientRect().width : 0,
          overflow: pre ? pre.scrollWidth - pre.clientWidth : 0,
          ...gap(root),
        };
      });
      const abstract = document.querySelector('[data-code-block][data-code-presentation="abstract"]');
      return {
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        abstractLeft: abstract ? gap(abstract).leftGap : -1,
        blocks,
      };
    })()`);
    assert.ok(probe.pageOverflow <= 1, `@${width}: the page has no horizontal overflow`);
    const short = probe.blocks.find((block) => block.id.includes('pricing.surface.ts'));
    const wide = probe.blocks.find((block) => block.id.includes('pipeline.surface.ts'));
    assert.ok(short && wide, `@${width}: both standard code blocks render`);
    assert.ok(Math.abs(short.width - short.slot) <= 1, `@${width}: short code fills its slot (${short.width} of ${short.slot})`);
    assert.ok(Math.abs(wide.width - wide.slot) <= 1, `@${width}: wide code fills its slot (${wide.width} of ${wide.slot})`);
    assert.ok(wide.overflow > 1, `@${width}: wide code scrolls inside the pre`);
    if (width === 1440) {
      assert.ok(probe.abstractLeft >= 0 && probe.abstractLeft <= 1.5, `@${width}: abstract motif stays start-aligned (${probe.abstractLeft})`);
    }
    await evaluate(`(() => {
      const root = [...document.querySelectorAll('[data-code-block]')].find((el) =>
        (el.querySelector('[data-type-part="meta"]')?.textContent ?? '').includes('pipeline.surface.ts'));
      root?.querySelector('[data-code-action="wrap"]')?.click();
    })()`);
    const wrapped = await evaluate<{ wrap: string | null; width: number; slot: number; overflow: number }>(`(() => {
      const root = [...document.querySelectorAll('[data-code-block]')].find((el) =>
        (el.querySelector('[data-type-part="meta"]')?.textContent ?? '').includes('pipeline.surface.ts'));
      const pre = root?.querySelector('pre');
      const parent = root?.parentElement;
      return {
        wrap: root?.getAttribute('data-wrap') ?? null,
        width: root ? root.getBoundingClientRect().width : 0,
        slot: parent ? parent.getBoundingClientRect().width : 0,
        overflow: pre ? pre.scrollWidth - pre.clientWidth : 0,
      };
    })()`);
    assert.equal(wrapped.wrap, 'true', `@${width}: wrap toggles on`);
    assert.ok(wrapped.width <= wrapped.slot + 1, `@${width}: wrapped code stays inside the column`);
    assert.ok(wrapped.overflow <= 1, `@${width}: wrapped code has no horizontal overflow`);
    assert.ok(await evaluate<number>('document.documentElement.scrollWidth - innerWidth') <= 1, `@${width}: wrap keeps the page width`);
  }
  assert.deepEqual(errors, []);
});

/* The drawing is taller than the viewport. A reader who reaches the proof band
   must still see the detail for that tile without losing the tile itself. */
test('precommit: a bottom tile keeps its detail in view', async () => {
  await setViewport(1440, 900);
  await navigate('/process/precommit-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
  const before = await evaluate<{ scrolled: number; top: number }>(`(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length > 0);
    tile.scrollIntoView({ block: 'center', behavior: 'instant' });
    return { scrolled: window.scrollY, top: tile.getBoundingClientRect().top };
  })()`);
  assert.ok(before.scrolled > 0, 'the bottom tile is reached by scrolling');
  await evaluate('[...document.querySelectorAll(\'[data-diagram-node="tests"] a\')].find((node) => node.getClientRects().length > 0).click()');
  const after = await evaluate<{ visible: string[]; top: number; bottom: number; pin: number; tileTop: number; sticky: string }>(`(() => {
    const inspector = document.querySelector('[data-diagram-inspector]');
    const panel = [...document.querySelectorAll('[data-detail-panel]')].find((node) => node.getClientRects().length);
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length > 0);
    return {
      visible: [panel?.id ?? ''],
      top: Math.round(inspector.getBoundingClientRect().top),
      bottom: Math.round(inspector.getBoundingClientRect().bottom),
      pin: parseFloat(getComputedStyle(inspector).top),
      tileTop: Math.round(tile.getBoundingClientRect().top),
      sticky: getComputedStyle(inspector).position,
    };
  })()`);
  assert.deepEqual(after.visible, ['map-diagram-detail-step-tests'], 'the proof tile opens its panel');
  assert.equal(after.sticky, 'sticky', 'the inspector stays pinned in its column');
  assert.ok(Math.abs(after.top - after.pin) <= 2, `the inspector starts at its sticky top (${after.top} vs ${after.pin})`);
  assert.ok(after.bottom <= 900, `the inspector stays inside the viewport (${after.bottom})`);
  assert.ok(after.tileTop >= 0, `the chosen tile stays visible (${after.tileTop})`);
  assert.deepEqual(errors, []);
});

/* The tile states are one interaction language: hover and press wash the role
   fill, selection adds a hairline keyline, and a shape paints the state on its
   contour instead of its bounding box. */
test('precommit: diagram tiles paint distinct pointer and selection states', async () => {
  await setViewport(1440, 900);
  const target = activePage();
  await target.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await navigate('/process/precommit-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');

  const read = (nodeId: string) => evaluate<{
    bg: string; border: string; fill: string; stroke: string; strokeWidth: string; outline: string;
    transition: string; box: number[]; current: string | null;
  }>(`(() => {
    const link = [...document.querySelectorAll('[data-diagram-node="${nodeId}"] a')]
      .find((node) => node.getClientRects().length > 0);
    const surface = link.querySelector('[data-surface]');
    const linkStyle = getComputedStyle(link);
    const style = getComputedStyle(surface);
    const box = link.getBoundingClientRect();
    return {
      bg: style.backgroundImage,
      border: style.borderTopColor,
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth,
      outline: linkStyle.outlineStyle,
      transition: style.transitionProperty,
      box: [box.left, box.top, box.width, box.height],
      current: link.getAttribute('aria-current'),
    };
  })()`);

  const pointOf = (nodeId: string) => evaluate<{ x: number; y: number }>(`(() => {
    const link = [...document.querySelectorAll('[data-diagram-node="${nodeId}"] a')]
      .find((node) => node.getClientRects().length > 0);
    link.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = link.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  })()`);

  const cardRest = await read('prove');
  assert.match(cardRest.transition, /--_state|border-color/, 'the card state rides the motion timeline');
  const cardPoint = await pointOf('prove');
  await target.mouse.move(cardPoint.x, cardPoint.y);
  await delay(250);
  const cardHover = await read('prove');
  assert.notEqual(cardHover.bg, cardRest.bg, 'hover washes the card fill');
  await target.mouse.down();
  await delay(250);
  const cardPress = await read('prove');
  assert.notEqual(cardPress.bg, cardHover.bg, 'press deepens the card wash');
  await target.mouse.up();
  await target.mouse.move(1, 1);
  await delay(250);

  const shapeRest = await read('gate');
  assert.match(shapeRest.transition, /fill/, 'the shape state rides the motion timeline');
  assert.equal(shapeRest.outline, 'none', 'a contour owns no rectangular outline at rest');
  const shapePoint = await pointOf('gate');
  await target.mouse.move(shapePoint.x, shapePoint.y);
  await delay(250);
  const shapeHover = await read('gate');
  assert.notEqual(shapeHover.fill, shapeRest.fill, 'hover washes the contour fill');
  await target.mouse.down();
  await delay(250);
  const shapePress = await read('gate');
  assert.notEqual(shapePress.fill, shapeHover.fill, 'press deepens the contour wash');
  await target.mouse.up();
  await waitFor(() => evaluate(`[...document.querySelectorAll('[data-diagram-node="gate"] a')]
    .find((node) => node.getClientRects().length > 0)?.getAttribute('aria-current') === 'location'`), 5000, 'shape selection');
  await delay(250);
  const shapeSelected = await read('gate');
  assert.notEqual(shapeSelected.stroke, shapeRest.stroke, 'selection moves the contour keyline');
  assert.notEqual(shapeSelected.fill, shapeRest.fill, 'selection washes the contour fill');
  assert.equal(shapeSelected.outline, 'none', 'a contour selection paints no rectangular outline');
  assert.deepEqual(shapeSelected.box.slice(2), shapeRest.box.slice(2), 'state paint does not move the tile');
  assert.deepEqual(errors, []);
});

/* A narrow diagram block cannot hold a rail beside the drawing, so the detail
   becomes a dismissible sheet. It opens on a tap, keeps the chosen tile visible,
   and returns focus to that tile when closed. */
test('precommit: a narrow block opens the step sheet', async () => {
  await setViewport(375, 812);
  await navigate('/process/precommit-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
  const closed = await evaluate<{ display: string; fixed: string }>(`(() => {
    const set = document.querySelector('[data-detail-set]');
    return { display: getComputedStyle(set).display, fixed: getComputedStyle(set).position };
  })()`);
  assert.equal(closed.display, 'none', 'the sheet starts closed');
  assert.equal(closed.fixed, 'fixed', 'the narrow detail is the sheet pose');
  const targets = await evaluate<{ tile: number; close: number; touch: string }>(`(() => {
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length);
    const close = document.querySelector('[data-detail-panel] [data-detail-close]');
    return {
      tile: tile ? Math.min(tile.getBoundingClientRect().width, tile.getBoundingClientRect().height) : 0,
      close: close ? Math.min(close.getBoundingClientRect().width, close.getBoundingClientRect().height) : 0,
      touch: tile ? getComputedStyle(tile).touchAction : '',
    };
  })()`);
  assert.ok(targets.tile >= 44, `the tile is a touch target (${targets.tile})`);
  assert.equal(targets.touch, 'manipulation', 'the tile removes the double-tap delay');
  await evaluate(`(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length > 0);
    tile.scrollIntoView({ block: 'center', behavior: 'instant' });
    tile.click();
  })()`);
  const opened = await evaluate<{ open: boolean; role: string | null; sheetTop: number; tileBottom: number; close: number; focus: string }>(`(() => {
    const set = document.querySelector('[data-detail-set]');
    const panel = [...document.querySelectorAll('[data-detail-panel]')].find((node) => node.getClientRects().length);
    const close = panel.querySelector('[data-detail-close]');
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length);
    return {
      open: set.hasAttribute('data-open'),
      role: set.getAttribute('data-role'),
      sheetTop: Math.round(set.getBoundingClientRect().top),
      tileBottom: Math.round(tile.getBoundingClientRect().bottom),
      close: Math.min(close.getBoundingClientRect().width, close.getBoundingClientRect().height),
      focus: document.activeElement ? document.activeElement.textContent : '',
    };
  })()`);
  assert.equal(opened.open, true, 'the tap opens the sheet');
  assert.equal(opened.role, 'transient', 'the sheet declares its transient role');
  assert.ok(opened.close >= 44, `the close control is a touch target (${opened.close})`);
  assert.ok(opened.tileBottom <= opened.sheetTop, `the chosen tile stays above the sheet (${opened.tileBottom} > ${opened.sheetTop})`);
  assert.match(opened.focus, /Run tests/, 'focus lands on the panel heading');
  await evaluate(`document.querySelector('[data-detail-panel]:not([hidden]) [data-detail-close]').click()`);
  const restored = await evaluate<{ open: boolean; display: string; focus: string; current: string | null }>(`(() => {
    const set = document.querySelector('[data-detail-set]');
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length);
    return {
      open: set.hasAttribute('data-open'),
      display: getComputedStyle(set).display,
      focus: document.activeElement ? document.activeElement.textContent : '',
      current: tile?.getAttribute('aria-current') ?? null,
    };
  })()`);
  assert.equal(restored.open, false, 'the close control dismisses the sheet');
  assert.equal(restored.display, 'none', 'the closed sheet paints nothing');
  assert.match(restored.focus, /Run tests/, 'focus returns to the chosen tile');
  assert.equal(restored.current, 'location', 'the chosen tile keeps its selection');
  assert.deepEqual(errors, []);
});

/* Without script the page is the whole document: every panel reads in order,
   and every tile link resolves to one of them. */
test('precommit: every step detail reads without script', async () => {
  await setViewport(1440, 900);
  await navigate('/process/precommit-review/', { scripts: false });
  const page = await evaluate<{ visible: number; total: number; unresolved: string[]; phrases: string; code: string; link: string }>(`(() => {
    const map = document.querySelector('#map');
    const panels = [...document.querySelectorAll('[data-detail-panel]')];
    const anchors = [...document.querySelectorAll('[data-diagram-node] a, #map-diagram-detail-step-create-ledger a[href^="#"]')];
    const ledgerLink = document.querySelector('#map-diagram-detail-step-create-ledger a[href="#ledger"]');
    const code = document.querySelector('#ledger pre');
    return {
      total: panels.length,
      visible: panels.filter((panel) => panel.getClientRects().length > 0).length,
      unresolved: anchors
        .map((link) => link.getAttribute('href'))
        .filter((hash) => !document.querySelector(hash)),
      phrases: map ? map.textContent : '',
      link: ledgerLink ? ledgerLink.textContent : '',
      code: code ? code.textContent : '',
    };
  })()`);
  assert.ok(page.total > 0, 'step panels exist');
  assert.equal(page.visible, page.total, 'every panel reads without script');
  assert.deepEqual(page.unresolved, [], 'every tile and panel link resolves');
  assert.match(page.link, /ledger entry shape/i, 'the ledger link reads without script');
  assert.match(page.code, /interface LedgerEntry/, 'the ledger structure reads without script');
  for (const phrase of [/baseline/i, /sweep/i, /ledger/i, /out-of-scope/i, /full suite/i, /approved/i, /stopped/i]) {
    assert.match(page.phrases, phrase, `the map explains ${phrase}`);
  }
  assert.deepEqual(errors, []);
});

test('pr review: a tile opens its step detail beside the drawing', async () => {
  await setViewport(1440, 900);
  await navigate('/process/pr-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
  const read = () => evaluate<{ visible: string[]; hash: string; focus: string; marked: string | null; rail: boolean }>(`(() => {
    const panels = [...document.querySelectorAll('[data-detail-panel]')];
    const set = document.querySelector('[data-detail-set]');
    const canvas = [...document.querySelectorAll('#map [data-diagram]')].find((node) => node.getClientRects().length);
    const inspector = document.querySelector('[data-diagram-inspector]');
    return {
      visible: panels.filter((panel) => panel.getClientRects().length > 0).map((panel) => panel.id),
      hash: location.hash,
      focus: document.activeElement ? document.activeElement.textContent : '',
      marked: [...document.querySelectorAll('[data-diagram-node="select"] a')]
        .find((node) => node.getClientRects().length > 0)?.getAttribute('aria-current') ?? null,
      rail: Boolean(set && canvas && inspector
        && inspector.getBoundingClientRect().left > canvas.getBoundingClientRect().right),
    };
  })()`);
  const start = await read();
  assert.deepEqual(start.visible, [], 'no panel opens before selection');
  assert.equal(start.hash, '', 'the page starts without a panel hash');
  assert.equal(start.rail, true, 'the rail sits beside the drawing');
  await evaluate('[...document.querySelectorAll(\'[data-diagram-node="select"] a\')].find((node) => node.getClientRects().length > 0).click()');
  const opened = await read();
  assert.deepEqual(opened.visible, ['map-diagram-detail-step-select'], 'the chosen panel replaces the open one');
  assert.equal(opened.hash, '#map-diagram-detail-step-select', 'the choice is linkable');
  assert.match(opened.focus, /Select gates/, 'focus lands on the panel heading');
  assert.equal(opened.marked, 'location', 'the chosen tile carries the selection');
  assert.deepEqual(errors, []);
});

test('pr review: every step detail reads without script', async () => {
  await setViewport(1440, 900);
  await navigate('/process/pr-review/', { scripts: false });
  const page = await evaluate<{ visible: number; unresolved: string[]; phrases: string }>(`(() => {
    const map = document.querySelector('#map');
    return {
      visible: [...document.querySelectorAll('[data-detail-panel]')]
        .filter((panel) => panel.getClientRects().length > 0).length,
      unresolved: [...document.querySelectorAll('[data-diagram-node] a')]
        .map((link) => link.getAttribute('href'))
        .filter((hash) => !document.querySelector(hash)),
      phrases: map ? map.textContent : '',
    };
  })()`);
  assert.equal(page.visible, 17, 'every panel reads without script');
  assert.deepEqual(page.unresolved, [], 'every tile link resolves');
  for (const phrase of [/classifier/i, /parallel/i, /unify/i, /report/i, /Critical/i, /intent/i]) {
    assert.match(page.phrases, phrase, `the map explains ${phrase}`);
  }
  assert.deepEqual(errors, []);
});

test('pr review: the harness scene labels both stances and stays inside its column', async () => {
  for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/process/pr-review/');
    const probe = await evaluate<{
      parts: Array<{ name: string; text: string; inside: boolean }>;
      sides: Array<{
        top: number;
        left: number;
        rows: number[];
        nodes: Array<{ width: number; height: number }>;
      }>;
      width: number;
      column: number;
      overflow: number;
    }>(`(() => {
      const scene = document.querySelector('#harness [data-art]');
      const section = document.querySelector('#harness');
      if (!scene || !section) return { parts: [], sides: [], width: 0, column: 0, overflow: 0 };
      const box = scene.getBoundingClientRect();
      const column = section.getBoundingClientRect();
      const parts = [...scene.querySelectorAll('[data-art-part]')].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: el.getAttribute('data-art-part') || '',
          text: (el.textContent || '').trim(),
          inside: r.width > 0 && r.height > 0
            && r.left >= box.left - 1 && r.right <= box.right + 1
            && r.top >= box.top - 1 && r.bottom <= box.bottom + 1,
        };
      });
      const sides = [...scene.querySelectorAll('.harness-side')].map((side) => {
        const rect = side.getBoundingClientRect();
        const rows = [
          side.querySelector('.harness-side__head'),
          side.querySelector('.harness-flow'),
          ...[...side.querySelectorAll('.harness-fact')],
        ].map((row) => row ? row.getBoundingClientRect().top : NaN);
        const nodes = [...side.querySelectorAll('.harness-node')].map((node) => {
          const r = node.getBoundingClientRect();
          return { width: r.width, height: r.height };
        });
        return { top: rect.top, left: rect.left, rows, nodes };
      });
      return { parts, sides, width: box.width, column: column.width, overflow: scene.scrollWidth - scene.clientWidth };
    })()`);
    assert.ok(probe.parts.length >= 7, `${width}: harness declares its labeled parts`);
    for (const part of probe.parts) {
      assert.ok(part.text.length > 0, `${width}: part "${part.name}" carries visible text`);
      assert.ok(part.inside, `${width}: part "${part.name}" stays inside the scene`);
    }
    assert.ok(probe.width <= probe.column + 1, `${width}: the scene stays inside its section column`);
    assert.ok(probe.overflow <= 1, `${width}: the scene does not overflow its slot`);
    const [left, right] = probe.sides;
    if (left && right && Math.abs(left.top - right.top) < 1 && right.left > left.left) {
      for (let i = 0; i < left.rows.length; i++) {
        assert.ok(Math.abs(left.rows[i] - right.rows[i]) < 1,
          `${width}: row ${i} starts at the same height in both sides`);
      }
      for (const side of [left, right]) {
        assert.ok(Math.abs(side.nodes[0].height - side.nodes[1].height) < 1,
          `${width}: flow nodes share one height`);
      }
      assert.ok(Math.abs(left.nodes[0].width - right.nodes[0].width) < 1
        && Math.abs(left.nodes[1].width - right.nodes[1].width) < 1,
        `${width}: matching flow nodes share one width across sides`);
    }
  }
  assert.deepEqual(errors, []);
});

type ChainOrderProbe = { present: boolean; dom: boolean; visual: boolean };

const CHAIN_ORDER_PROBE = `(() => {
  const section = document.querySelector('#chain');
  const diagram = section?.querySelector('[data-diagram-figure]');
  const steps = section?.querySelector('ol');
  if (!diagram || !steps) return { present: false, dom: false, visual: false };
  return {
    present: true,
    dom: Boolean(diagram.compareDocumentPosition(steps) & Node.DOCUMENT_POSITION_FOLLOWING),
    visual: diagram.getBoundingClientRect().bottom <= steps.getBoundingClientRect().top + 1,
  };
})()`;

/* The design chain opens with its diagram, then the steps it names. */
test('process: the design chain diagram leads the steps', async () => {
  for (const [width, height] of [[1280, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await goto('/process/design/');
    const order = await evaluate<ChainOrderProbe>(CHAIN_ORDER_PROBE);
    assert.equal(order.present, true, `${width}: the chain paints a diagram and steps`);
    assert.equal(order.dom, true, `${width}: the diagram precedes the steps in reading order`);
    assert.equal(order.visual, true, `${width}: the diagram paints above the steps`);
  }
});

/* The chain-order law must fail when the diagram moves below the steps. */
test('process: the chain order law catches a diagram below the steps', async () => {
  await setViewport(1280, 900);
  await goto('/process/design/');
  await evaluate(`(() => {
    const section = document.querySelector('#chain');
    const diagram = section?.querySelector('[data-diagram-figure]');
    const steps = section?.querySelector('ol');
    const wide = diagram?.closest('.section-wide');
    if (wide && steps) steps.after(wide);
  })()`);
  const order = await evaluate<ChainOrderProbe>(CHAIN_ORDER_PROBE);
  assert.equal(order.dom, false, 'the law catches the diagram after the steps');
  assert.equal(order.visual, false, 'the law catches the diagram below the steps');
});

/* The closing quote and the steps read on one measure. */
test('process: prose keeps the measure', async () => {
  await setViewport(1280, 900);
  await goto('/process/design/');
  const box = await evaluate<{
    steps: [number, number] | null; quote: [number, number] | null;
  }>(`(() => {
    const read = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return [b.left, b.right];
    };
    const section = document.querySelector('#sheets');
    return {
      steps: read(document.querySelector('#chain ol')),
      quote: read(section?.querySelector('blockquote')),
    };
  })()`);
  assert.ok(box.steps && box.quote, 'the page paints the steps and the quote');
  const [stepsLeft, stepsRight] = box.steps;
  const [quoteLeft, quoteRight] = box.quote;
  assert.ok(Math.abs(quoteLeft - stepsLeft) <= 1,
    `the quote keyline sits ${quoteLeft - stepsLeft}px off the section text edge`);
  assert.ok(Math.abs(quoteRight - stepsRight) <= 1,
    `the quote measure ends ${quoteRight - stepsRight}px off the steps measure`);
});

const SHEET_PAGES = [
  ['/process/design/', '#sheets'],
  ['/process/execution/', '#gates'],
] as const;

const READ_SHEETS = `(() => {
  const rect = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return [b.left, b.top, b.right, b.bottom];
  };
  const section = document.querySelector(window.__sheetSection);
  const grid = section?.querySelector('.page-section__body > .layout-grid');
  const sheets = grid ? [...grid.children] : [];
  return {
    section: rect(section),
    grid: rect(grid),
    sheets: sheets.map(rect),
    ledgers: sheets.map((sheet) => rect(sheet.querySelector('dl'))),
  };
})()`;

type SheetRect = [number, number, number, number];
type SheetBox = {
  section: SheetRect | null; grid: SheetRect | null;
  sheets: Array<SheetRect | null>; ledgers: Array<SheetRect | null>;
};

function sheetProblems(box: SheetBox, paired: boolean): string[] {
  const failures: string[] = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  if (!box.section || !box.grid || box.sheets.length !== 2 || box.ledgers.length !== 2) {
    return ['the section paints a sheet grid with two sheets and two ledgers'];
  }
  const [sectionLeft, , sectionRight] = box.section;
  const [gridLeft, , gridRight] = box.grid;
  if (!near(gridLeft, sectionLeft) || !near(gridRight, sectionRight)) {
    failures.push('the sheet grid leaves the section band');
  }
  const sheets = box.sheets as SheetRect[];
  const ledgers = box.ledgers as SheetRect[];
  if (paired) {
    if (!near(sheets[0][1], sheets[1][1])) failures.push('paired sheets do not share a row');
    if (sheets[0][2] >= sheets[1][0]) failures.push('paired sheets do not sit side by side');
    if (!near(sheets[0][2] - sheets[0][0], sheets[1][2] - sheets[1][0])) {
      failures.push('paired sheets do not have equal columns');
    }
  } else if (sheets[1][1] < sheets[0][3] - 1) {
    failures.push('sheets do not stack on the narrow rung');
  }
  ledgers.forEach((ledger, index) => {
    if (!near(ledger[0], sheets[index][0]) || !near(ledger[2], sheets[index][2])) {
      failures.push(`ledger ${String(index + 1)} leaves its sheet column`);
    }
  });
  return failures;
}

/* Paired field ledgers share the section band as measured columns. Below the
   stack rung they become one column. */
test('process: paired sheets use measured columns', async () => {
  for (const [width, height] of [[1440, 900], [768, 1024], [720, 900], [375, 812]] as const) {
    await setViewport(width, height);
    for (const [pathName, sectionId] of SHEET_PAGES) {
      await goto(pathName);
      await waitForFonts();
      await evaluate(`window.__sheetSection = ${JSON.stringify(sectionId)}`);
      const box = await evaluate<SheetBox>(READ_SHEETS);
      const problems = sheetProblems(box, width > 720);
      assert.deepEqual(problems, [], `${pathName} ${width}: ${problems.join('; ')}`);
    }
  }
  assert.deepEqual(errors, []);
});

/* The law must see a single-column stretch: the paired sheets stop sharing a
   row and equal columns. */
test('process: the sheet-column law catches a stretched ledger', async () => {
  await setViewport(1440, 900);
  await goto('/process/design/');
  await evaluate(`window.__sheetSection = '#sheets'`);
  await evaluate(`document.querySelector('#sheets .layout-grid')?.style.setProperty('grid-template-columns', '1fr')`);
  const stretched = await evaluate<SheetBox>(READ_SHEETS);
  assert.ok(sheetProblems(stretched, true).some((failure) => failure.includes('do not share a row')),
    'the law catches a ledger stretched into one column');
});

const READ_SHARED_GATES = `(() => {
  const rect = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return [b.left, b.top, b.right, b.bottom];
  };
  const section = document.querySelector('#shared');
  const band = section?.querySelector('[data-surface-el="shared-band"]');
  const marker = section?.querySelector('[data-surface-el="shared-marker-badge"]');
  const grid = band?.querySelector('.layout-grid');
  const sheets = grid ? [...grid.children] : [];
  const style = band ? getComputedStyle(band) : null;
  const borderLeft = style ? parseFloat(style.borderLeftWidth) || 0 : 0;
  const borderRight = style ? parseFloat(style.borderRightWidth) || 0 : 0;
  const padLeft = style ? parseFloat(style.paddingLeft) || 0 : 0;
  const padRight = style ? parseFloat(style.paddingRight) || 0 : 0;
  const bandRect = band ? band.getBoundingClientRect() : null;
  return {
    section: rect(section),
    band: rect(band),
    bandSurface: band?.getAttribute('data-surface-role') ?? null,
    bandContent: bandRect ? [bandRect.left + borderLeft + padLeft, bandRect.right - borderRight - padRight] : null,
    keyline: [borderLeft, borderRight],
    marker: rect(marker),
    grid: rect(grid),
    sheets: sheets.map(rect),
    heads: sheets.map((sheet) => rect(sheet.querySelector(':scope > .layout-cluster'))),
    ledgers: sheets.map((sheet) => rect(sheet.querySelector('dl'))),
  };
})()`;

type SharedGatesBox = {
  section: SheetRect | null; band: SheetRect | null; bandSurface: string | null;
  bandContent: [number, number] | null; keyline: [number, number];
  marker: SheetRect | null; grid: SheetRect | null;
  sheets: Array<SheetRect | null>; heads: Array<SheetRect | null>; ledgers: Array<SheetRect | null>;
};

function sharedGateProblems(box: SharedGatesBox, paired: boolean): string[] {
  const failures: string[] = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  if (!box.section || !box.band || !box.grid || !box.marker || !box.bandContent
    || box.sheets.length !== 2 || box.heads.length !== 2 || box.ledgers.length !== 2) {
    return ['the shared section paints one band with a marker, a grid, and two gates'];
  }
  if (box.bandSurface !== 'plate') failures.push('the shared gates do not sit on one plate surface');
  if (box.keyline[0] <= box.keyline[1]) failures.push('the shared band has no start keyline');
  if (!near(box.band[0], box.section[0]) || !near(box.band[2], box.section[2])) {
    failures.push('the shared band leaves the section band');
  }
  const [contentLeft, contentRight] = box.bandContent;
  const marker = box.marker;
  const grid = box.grid;
  if (!near(marker[0], contentLeft)) failures.push('the shared marker leaves the band content edge');
  if (grid[0] < contentLeft - 1 || grid[2] > contentRight + 1) failures.push('the shared grid leaves the band content box');
  const sheets = box.sheets as SheetRect[];
  const heads = box.heads as SheetRect[];
  const ledgers = box.ledgers as SheetRect[];
  if (paired) {
    if (!near(sheets[0][1], sheets[1][1])) failures.push('shared gates do not share a row');
    if (sheets[0][2] >= sheets[1][0]) failures.push('shared gates do not sit side by side');
    if (!near(sheets[0][2] - sheets[0][0], sheets[1][2] - sheets[1][0])) {
      failures.push('shared gates do not have equal columns');
    }
  } else if (sheets[1][1] < sheets[0][3] - 1) {
    failures.push('shared gates do not stack on the narrow rung');
  }
  heads.forEach((head, index) => {
    if (!near(head[0], sheets[index][0]) || !near(head[0], ledgers[index][0])) {
      failures.push(`gate ${String(index + 1)} heading leaves its ledger edge`);
    }
  });
  ledgers.forEach((ledger, index) => {
    if (!near(ledger[0], sheets[index][0]) || !near(ledger[2], sheets[index][2])) {
      failures.push(`gate ${String(index + 1)} ledger leaves its column`);
    }
  });
  return failures;
}

/* The shared gates are one cross-cutting band, not a third pair of angles.
   Both gates share a plate, a start keyline, a marker on the band content
   edge, and equal columns that stack on the narrow rung. */
test('process: shared gates form one aligned band', async () => {
  for (const [width, height] of [[1440, 900], [768, 1024], [720, 900], [375, 812]] as const) {
    await setViewport(width, height);
    await goto('/process/gates/');
    await waitForFonts();
    const box = await evaluate<SharedGatesBox>(READ_SHARED_GATES);
    const problems = sharedGateProblems(box, width > 720);
    assert.deepEqual(problems, [], `/process/gates/ ${width}: ${problems.join('; ')}`);
  }
  assert.deepEqual(errors, []);
});

/* The shared-gate law must see a stretched pair, a drifting heading, and a
   band that loses its shared keyline. */
test('process: the shared-gate law catches drift', async () => {
  await setViewport(1440, 900);
  await goto('/process/gates/');
  await waitForFonts();
  await evaluate(`document.querySelector('#shared .layout-grid')?.style.setProperty('grid-template-columns', '1fr')`);
  assert.ok(sharedGateProblems(await evaluate<SharedGatesBox>(READ_SHARED_GATES), true)
    .some((failure) => failure.includes('do not share a row')), 'the law catches a stretched shared band');
  await evaluate(`(() => {
    document.querySelector('[data-surface-el="shared-band"]')?.style.setProperty('border-inline-start-width', '1px');
    document.querySelector('#shared .layout-grid > .layout-stack:first-child > .layout-cluster')?.style.setProperty('margin-inline-start', '24px');
  })()`);
  /* Reduced-motion gives every property a 0.01ms transition; settle a frame so
     computed style reflects the mutation. */
  await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
  const drifted = sharedGateProblems(await evaluate<SharedGatesBox>(READ_SHARED_GATES), true);
  assert.ok(drifted.some((failure) => failure.includes('no start keyline')), `the law catches a lost keyline: ${drifted.join('; ')}`);
  assert.ok(drifted.some((failure) => failure.includes('heading leaves its ledger edge')), `the law catches a drifting gate head: ${drifted.join('; ')}`);
});

/* The frame's seam is 1024: at that width the shell stacks. A sticky aside
   would leave its stacked row and paint over the main while the page scrolls. */
test('geometry: a stacked frame keeps the aside out of the content', async () => {
  await setViewport(1024, 900);
  await goto('/surface/architecture/');
  await evaluate('document.querySelector(\'.document-frame__main\')?.scrollIntoView({ block: \'start\' })');
  await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
  const probe = await evaluate<{ scroll: number; overlap: number }>(`(() => {
    const aside = document.querySelector('.document-frame__aside')?.getBoundingClientRect();
    const main = document.querySelector('.document-frame__main')?.getBoundingClientRect();
    if (!aside || !main) return { scroll: window.scrollY, overlap: -1 };
    const w = Math.min(aside.right, main.right) - Math.max(aside.left, main.left);
    const h = Math.min(aside.bottom, main.bottom) - Math.max(aside.top, main.top);
    return { scroll: window.scrollY, overlap: w > 0 && h > 0 ? w * h : 0 };
  })()`);
  assert.ok(probe.scroll > 0, 'the page scrolls to the main');
  assert.notEqual(probe.overlap, -1, 'the frame paints the aside and the main');
  assert.equal(probe.overlap, 0, `the stacked aside covers ${probe.overlap}px² of the main`);
});

/* The rhythm law reads the two spacing models the layout contract declares.
   Gap layouts own inter-item space with gap and their items carry no block
   margin. Collapse layouts own block rhythm; adjacent margins collapse and
   `flow-root` keeps the first and last margins inside. Roles resolve inside
   each container, so a scoped pack or density change moves the expectation. */
test('rhythm: model, clearance, boundary, and the model seam', async () => {
  const failures: string[] = [];
  for (const [width, height] of BOUNDARY_VIEWPORTS) {
    await setViewport(width, height);
    for (const pathName of STRICT_GEOMETRY) {
      await goto(pathName);
      await waitForStyles();
      const spacing = await evaluate<SpacingProbe>(SPACING_PROBE);
      failures.push(...spacingModelFailures(spacing, `${pathName} ${width}`));
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
});

/* The shell trail leads into content with no band line between them. Its box
   gap and its ink gap must both read the relationship token; the 44px target
   may not hide dead space below the text. `composition.spacing-relationship`. */
const READ_LEADING = `(() => {
  const value = (name) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;height:1px;width:var(' + name + ');';
    document.body.append(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return width;
  };
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, height: r.height };
  };
  const main = document.querySelector('.document-frame__main');
  const flow = document.querySelector('.document-frame__flow');
  const current = document.querySelector('.docs-trail [aria-current="page"]');
  let ink = null;
  if (current) {
    const range = document.createRange();
    range.selectNodeContents(current);
    const rects = [...range.getClientRects()];
    if (rects.length) ink = {
      top: Math.min(...rects.map((r) => r.top)),
      bottom: Math.max(...rects.map((r) => r.bottom)),
    };
  }
  return {
    trailGap: value('--space-trail-gap'),
    seam: value('--space-seam-lg'),
    mainGap: main ? parseFloat(getComputedStyle(main).rowGap) : null,
    flowGap: flow ? parseFloat(getComputedStyle(flow).rowGap) : null,
    trail: rect(document.querySelector('.docs-trail')),
    link: rect(document.querySelector('.docs-trail a') || current),
    ink,
    flowTop: flow ? flow.getBoundingClientRect().top : null,
    firstTop: flow?.firstElementChild ? flow.firstElementChild.getBoundingClientRect().top : null,
  };
})()`;

test('leading: shell trail meets page content at a stack step', async () => {
  const failures = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  const LEADING_ROUTES = ['/surface/', '/surface/architecture/', '/design-system/components/blocks/'];
  for (const [width, height] of [[1440, 900], [1024, 900], [375, 812]] as const) {
    await setViewport(width, height);
    for (const pathName of LEADING_ROUTES) {
      await goto(pathName);
      await waitForStyles();
      const leading = await evaluate<{
        trailGap: number; seam: number; mainGap: number | null; flowGap: number | null;
        trail: { top: number; bottom: number; height: number } | null;
        link: { top: number; bottom: number; height: number } | null;
        ink: { top: number; bottom: number } | null;
        flowTop: number | null; firstTop: number | null;
      }>(READ_LEADING);
      const at = `${pathName} ${width}`;
      if (!leading.trail) {
        failures.push(`${at}: trail missing`);
        continue;
      }
      if (leading.mainGap === null || !near(leading.mainGap, leading.trailGap)) {
        failures.push(`${at}: main row gap ${leading.mainGap} is not the trail relationship ${leading.trailGap}`);
      }
      if (leading.flowGap === null || !near(leading.flowGap, leading.seam)) {
        failures.push(`${at}: flow row gap ${leading.flowGap} is not the seam ${leading.seam}`);
      }
      if (leading.mainGap === null || leading.flowTop === null || !near(leading.flowTop - leading.trail.bottom, leading.mainGap)) {
        failures.push(`${at}: trail-to-flow gap ${leading.flowTop === null ? 'missing' : (leading.flowTop - leading.trail.bottom).toFixed(1)} is not ${leading.mainGap}`);
      }
      if (leading.ink === null || leading.firstTop === null || leading.mainGap === null) {
        failures.push(`${at}: trail ink or first band is missing`);
      } else {
        const inkGap = leading.firstTop - leading.ink.bottom;
        if (Math.abs(inkGap - leading.mainGap) > 2) {
          failures.push(`${at}: trail ink gap ${inkGap.toFixed(1)} drifts from ${leading.mainGap.toFixed(1)}`);
        }
      }
      if (!leading.link || leading.link.height < 44) {
        failures.push(`${at}: trail target ${leading.link?.height ?? 0} is under 44`);
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
  await setViewport(1440, 900);
});

/* Header owns its inner rhythm: eyebrow, title, and lead sit one
   `--header-gap` apart, and no page or global heading rule adds margin to the
   title. `composition.spacing-relationship`. */
const READ_HEADER_GAPS = `(() => {
  const value = (name) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;height:1px;width:var(' + name + ');';
    document.body.append(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return width;
  };
  const headers = [...document.querySelectorAll('[data-component="Header"]')];
  return {
    headerGap: value('--header-gap'),
    items: headers.map((header) => {
      const eyebrow = header.querySelector('[data-type-part="eyebrow"]');
      const title = header.querySelector('[data-type-part="title"]');
      const lead = header.querySelector('[data-type-part="lead"]');
      const row = title ? title.parentElement : null;
      const style = title ? getComputedStyle(title) : null;
      return {
        title: title ? title.textContent.trim().slice(0, 60) : '',
        marginTop: style ? parseFloat(style.marginTop) : 0,
        marginBottom: style ? parseFloat(style.marginBottom) : 0,
        eyebrowGap: eyebrow && row ? row.getBoundingClientRect().top - eyebrow.getBoundingClientRect().bottom : null,
        leadGap: row && lead ? lead.getBoundingClientRect().top - row.getBoundingClientRect().bottom : null,
      };
    }),
  };
})()`;

test('header: inner parts sit one gap apart with no title margin', async () => {
  const failures = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  const HEADER_ROUTES = ['/diagrams/', '/surface/', '/design-system/components/blocks/'];
  for (const [width, height] of [[1440, 900], [375, 812]] as const) {
    await setViewport(width, height);
    for (const pathName of HEADER_ROUTES) {
      await goto(pathName);
      await waitForStyles();
      const probe = await evaluate<{
        headerGap: number;
        items: Array<{
          title: string; marginTop: number; marginBottom: number;
          eyebrowGap: number | null; leadGap: number | null;
        }>;
      }>(READ_HEADER_GAPS);
      const at = `${pathName} ${width}`;
      if (!probe.items.length) {
        failures.push(`${at}: no Header found`);
        continue;
      }
      for (const item of probe.items) {
        if (!near(item.marginTop, 0) || !near(item.marginBottom, 0)) {
          failures.push(`${at}: "${item.title}" title margin ${item.marginTop}/${item.marginBottom} is not zero`);
        }
        if (item.eyebrowGap !== null && !near(item.eyebrowGap, probe.headerGap)) {
          failures.push(`${at}: "${item.title}" eyebrow gap ${item.eyebrowGap.toFixed(1)} is not ${probe.headerGap}`);
        }
        if (item.leadGap !== null && !near(item.leadGap, probe.headerGap)) {
          failures.push(`${at}: "${item.title}" lead gap ${item.leadGap.toFixed(1)} is not ${probe.headerGap}`);
        }
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
  await setViewport(1440, 900);
});

/* A band line owns one seam. The air above it is the frame's row gap and the
   air below it is the band's leading inset; both read one step, so the line is
   centred. `composition.seam`. The close and pager seams exist only on a docs
   route, so the set carries one. */
test('seam: one token, equal air on both sides', async () => {
  const failures = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  for (const [width, height] of [[1440, 900], [768, 900]] as const) {
    await setViewport(width, height);
    for (const pathName of SEAM_ROUTES) {
      await goto(pathName);
      await waitForStyles();
      const spacing = await evaluate<SpacingProbe>(SPACING_PROBE);
      const at = `${pathName} ${width}`;
      for (const container of spacing.containers) {
        if (container.layout !== 'PageFrame' && container.layout !== 'DocumentFrame') continue;
        for (let index = 1; index < container.children.length; index += 1) {
          const line = container.children[index];
          if (line.borderTop <= 0) continue;
          const above = line.top - container.children[index - 1].bottom;
          if (!near(above, line.paddingTop)) {
            failures.push(`${at}: ${line.cls} line has ${above.toFixed(1)}px above and ${line.paddingTop}px below`);
          }
          if (!near(line.paddingTop, container.roles.seam)) {
            failures.push(`${at}: ${line.cls} seam ${line.paddingTop}px is not the seam step ${container.roles.seam}px`);
          }
          if (!near(line.paddingBottom, 0)) {
            failures.push(`${at}: ${line.cls} adds ${line.paddingBottom}px of trailing air behind the line`);
          }
        }
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
});

/* The pager is a flow child without a page-band class. The frame must place it
   across the flow grid; one-column placement narrows its own container and
   stacks the two doors. */
test('pager: occupies the flow band and pairs doors on wide screens', async () => {
  const route = '/process/execution/';
  const failures: string[] = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  const read = `(() => {
    const box = (el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, r: b.right, t: b.top, w: b.width, h: b.height };
    };
    const flow = document.querySelector('.document-frame__flow');
    const pager = document.querySelector('nav[data-component="Pager"]');
    const doors = [...(pager?.querySelectorAll('[data-direction]') ?? [])].map(box);
    return { flow: flow ? box(flow) : null, pager: pager ? box(pager) : null, doors };
  })()`;

  for (const [width, height, paired] of [[1440, 900, true], [768, 900, true], [375, 812, false]] as const) {
    await setViewport(width, height);
    await goto(route);
    await waitForStyles();
    const probe = await evaluate<{ flow: { l: number; r: number; w: number } | null; pager: { l: number; r: number; w: number } | null; doors: { l: number; r: number; t: number; w: number; h: number }[] }>(read);
    const at = `${route} ${width}`;
    if (!probe.flow || !probe.pager) {
      failures.push(`${at}: pager or flow missing`);
      continue;
    }
    if (!near(probe.pager.l, probe.flow.l) || !near(probe.pager.r, probe.flow.r)) {
      failures.push(`${at}: pager leaves the flow band (${probe.pager.l}-${probe.pager.r} vs ${probe.flow.l}-${probe.flow.r})`);
    }
    if (probe.doors.length !== 2) {
      failures.push(`${at}: expected two doors, got ${probe.doors.length}`);
      continue;
    }
    const [prev, next] = probe.doors;
    if (paired) {
      if (!near(prev.t, next.t)) failures.push(`${at}: doors do not pair on one row`);
      if (prev.w < 1 || next.w < 1) failures.push(`${at}: a door has no width`);
    } else {
      if (next.t <= prev.t) failures.push(`${at}: doors do not stack on a narrow screen`);
      if (!near(prev.l, next.l) || !near(prev.r, next.r)) failures.push(`${at}: stacked doors do not share the band edge`);
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n'));
});

/* An empty slot array is a page with no actions. The support box used to spend
   one measure gap on a zero-height node; `Children.count` keeps it out. */
test('page header: a support box holds a node', async () => {
  const failures = [];
  await setViewport(1440, 900);
  for (const pathName of SEAM_ROUTES) {
    await goto(pathName);
    await waitForStyles();
    const empty = await evaluate<number>(
      `[...document.querySelectorAll('.page-header__support')].filter((el) => el.textContent.trim() === '' && el.childElementCount === 0).length`,
    );
    if (empty > 0) failures.push(`${pathName}: ${empty} empty support boxes`);
  }
  assert.equal(failures.length, 0, failures.join('\n'));
});

/* A control the browser cannot hit is not a control. The rest pass probes every
   interactive element on every route at every guarded viewport. The overlay
   pass opens every popover with a real pointer and probes the controls it
   reveals. The pager is the regression that proved a top-layer row can paint
   above the page and still pass every click through: `element.click()` and the
   fixed strip's inherited `pointer-events: none` made a dead menu green. */
test('law: every interactive target is reachable', async () => {
  const failures = [];
  /* Reachability is structural, not width-specific: the sheet and the fixed
     strip are the two breakpoint poses. The six-viewport layout law owns the
     intermediate sizes; this gate reads the two ends. */
  const viewports = LAW_VIEWPORTS.filter((viewport) => viewport.width === 390 || viewport.width === 1440);
  /* A fresh page keeps top-layer pointer state from one route out of the next;
     the law reads real hit-test geometry at both breakpoint ends. */
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  const session = await page.context().newCDPSession(page);
  const lawUi = interaction({ cdp: asCdp(session), evaluate: (expression) => page.evaluate(expression) });
  const lawSettle = () => page.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const lawEscape = async () => {
    await session.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  };
  try {
    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
      for (const route of routes) {
        if (route.ssr === false) continue;
        const at = `${route.id} ${viewport.width}x${viewport.height}`;
        await page.goto(`${baseUrl}${route.path}?law=${viewport.width}`, { waitUntil: 'networkidle' });
        await lawSettle();

        const rest = await lawUi.probeAll(INTERACTIVE_SELECTOR);
        for (const failure of rest.failures) {
          failures.push(`${at}: ${failure.label} "${failure.text}" ${JSON.stringify(failure.failures)}`);
        }

        /* A popover lives in the top layer but keeps its DOM ancestors. Open it
           with the pointer, then probe the controls the reader can now reach. */
        const popovers = await page.evaluate<string[]>(`(() => {
          const ids = new Set();
          for (const el of document.querySelectorAll('[popovertarget]')) {
            if (el.getAttribute('popovertargetaction') === 'hide') continue;
            if (!el.checkVisibility({ visibilityProperty: true })) continue;
            const id = el.getAttribute('popovertarget');
            if (id) ids.add(id);
          }
          return [...ids];
        })()`);
        for (const id of popovers) {
          const trigger = `[popovertarget="${id}"]:not([popovertargetaction="hide"])`;
          const hit = await lawUi.probe(trigger);
          if (!hit.ok) {
            failures.push(`${at}: ${trigger} is not reachable (${JSON.stringify(hit.failures)})`);
            continue;
          }
          await lawUi.realClick(trigger);
          await lawSettle();
          const opened = await page.evaluate(`document.getElementById(${JSON.stringify(id)})?.matches(':popover-open') === true`);
          if (!opened) {
            failures.push(`${at}: ${trigger} did not open`);
            continue;
          }
          const scope = `[id="${id}"] a[href], [id="${id}"] button, [id="${id}"] input, [id="${id}"] select, [id="${id}"] textarea, [id="${id}"] summary, [id="${id}"] [role="button"], [id="${id}"] [role="link"], [id="${id}"] [tabindex]:not([tabindex="-1"])`;
          const open = await lawUi.probeAll(scope);
          for (const failure of open.failures) {
            failures.push(`${at}: open ${id} ${failure.label} "${failure.text}" ${JSON.stringify(failure.failures)}`);
          }
          await lawEscape();
          await page.waitForFunction(`!document.getElementById(${JSON.stringify(id)}).matches(':popover-open')`, null, { timeout: 3000 });
        }

        /* A native disclosure has the same contract: the content the reader can
           see must be reachable. Only a disclosure that contains a control needs
           opening; an empty strip has nothing to hit. The marker keeps the list
           stable while one details opens and closes at a time. */
        const details = await page.evaluate<number[]>(`(() => {
          const out = [];
          [...document.querySelectorAll('details')].forEach((details, i) => {
            if (details.open) return;
            const summary = details.querySelector(':scope > summary');
            if (!summary) return;
            const controls = details.querySelectorAll('a[href], button, input, select, textarea, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])');
            if (controls.length === 0) return;
            details.dataset.reach = String(i);
            out.push(i);
          });
          return out;
        })()`);
        for (const i of details) {
          const summary = `[data-reach="${i}"] > summary`;
          const hit = await lawUi.probe(summary);
          // A nested summary is not clickable while an ancestor is closed.
          if (hit.skipped === 'hidden') continue;
          if (!hit.ok) {
            failures.push(`${at}: ${summary} is not reachable (${JSON.stringify(hit.failures)})`);
            continue;
          }
          await lawUi.realClick(summary);
          await lawSettle();
          const opened = await page.evaluate(`document.querySelector('[data-reach="${i}"]')?.open === true`);
          if (!opened) {
            failures.push(`${at}: ${summary} did not open`);
            continue;
          }
          const scope = `[data-reach="${i}"] a[href], [data-reach="${i}"] button, [data-reach="${i}"] input, [data-reach="${i}"] select, [data-reach="${i}"] textarea, [data-reach="${i}"] summary, [data-reach="${i}"] [role="button"], [data-reach="${i}"] [role="link"], [data-reach="${i}"] [tabindex]:not([tabindex="-1"])`;
          const open = await lawUi.probeAll(scope);
          for (const failure of open.failures) {
            failures.push(`${at}: details ${failure.label} "${failure.text}" ${JSON.stringify(failure.failures)}`);
          }
          await page.evaluate(`(() => { const d = document.querySelector('[data-reach="${i}"]'); if (d) d.open = false; })()`);
          await lawSettle();
        }
        await page.evaluate(`[...document.querySelectorAll('[data-reach]')].forEach((el) => { delete el.dataset.reach; })`);
      }
    }
  } finally {
    await browser.close();
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
});

/* State attributes are promises. This gate reads the attribute the DOM
   exposes, paints the same surface with and without it, and fails when the two
   poses are identical at rest or under the pointer. The hovered pass catches a
   state copied from hover; the resting pass catches a state that paints
   nothing. An icon-only delta does not count: the surface owner's own props
   and its `::before` marker are the evidence. */
const STATE_CASES = [
  { selector: '[aria-expanded]', attribute: 'aria-expanded', onValue: 'true', kind: 'attribute' },
  { selector: '[aria-pressed]', attribute: 'aria-pressed', onValue: 'true', kind: 'attribute' },
  { selector: '[aria-selected]', attribute: 'aria-selected', onValue: 'true', kind: 'attribute' },
  { selector: '[aria-current]', attribute: 'aria-current', onValue: null, kind: 'attribute' },
  { selector: '[aria-disabled]', attribute: 'aria-disabled', onValue: 'true', kind: 'attribute' },
  { selector: '[aria-invalid]', attribute: 'aria-invalid', onValue: 'true', kind: 'attribute' },
  { selector: '[disabled]', attribute: 'disabled', onValue: '', kind: 'attribute' },
  { selector: 'details > summary', attribute: 'open', kind: 'open' },
  { selector: 'input[type="checkbox"], input[type="radio"]', attribute: 'checked', kind: 'checked' },
];

test('law: every exposed state paints a distinct surface', async () => {
  const failures = [];
  const viewports = LAW_VIEWPORTS.filter((viewport) => viewport.width === 390 || viewport.width === 1440);
  /* A fresh page keeps long-lived state reads out of the shared harness. */
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  const session = await page.context().newCDPSession(page);
  const lawUi = interaction({ cdp: asCdp(session), evaluate: (expression) => page.evaluate(expression) });
  const lawSettle = () => page.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  try {
    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
      for (const route of routes) {
        if (route.ssr === false) continue;
        await page.goto(baseUrl + route.path, { waitUntil: 'networkidle' });
        await lawSettle();
        /* A hydrated island can re-render the probes it owns (the docs nav
           owns the tree). Wait for the aria-current set to be stable across a
           frame so the state probe reads a settled DOM, not a render in
           flight. */
        for (let tries = 0; tries < 40; tries += 1) {
          const stable = await evaluate(`(async () => {
            const key = () => [...document.querySelectorAll('.docs-tree a[aria-current]')]
              .map((el) => el.getAttribute('aria-current')).join(',');
            const first = key();
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            return key() === first;
          })()`);
          if (stable) break;
          await delay(25);
        }
        for (const stateCase of STATE_CASES) {
          const total = await lawUi.count(stateCase.selector);
          /* Scrolling can let a scroll spy add another aria-current element and
             shift the selector index. Tag the candidates first so each probe
             keeps the same control through hover and scroll. */
          await page.evaluate(([selector]) => {
            [...document.querySelectorAll(selector)].forEach((el, index) => el.setAttribute('data-law-state', String(index)));
          }, [stateCase.selector] as const);
          for (let i = 0; i < total; i += 1) {
            const target = `[data-law-state="${i}"]`;
            const info = await lawUi.describe(target, 0);
            if (!info?.visible) continue;
            await session.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none' });
            await lawSettle();
            /* An island may move the probe's attribute while the page settles
               (the docs-nav scroll spy owns aria-current). Re-read the
               candidate after settling and skip it when it no longer exposes
               the state, so a stale empty pose is never judged silent. */
            const settled = await lawUi.describe(target, 0);
            if (!settled?.visible) continue;
            const onValue = stateCase.attribute === 'aria-current' ? settled.attrs.current : stateCase.onValue;
            if (onValue == null) continue;
            const read = () => {
              if (stateCase.kind === 'open') return lawUi.openDelta(target, 0);
              if (stateCase.kind === 'checked') return lawUi.checkedDelta(target, 0);
              return lawUi.attributeDelta(target, 0, stateCase.attribute, onValue);
            };
            const rest = await read();
            let hovered = null;
            try {
              await lawUi.hover(target, 0);
              await lawSettle();
              hovered = await read();
            } catch {
              /* A disabled or covered control may not accept hover; the resting
                 delta is the one it can prove. */
            }
            const silent = (pose: { on: unknown; off: unknown } | null): boolean =>
              pose !== null && JSON.stringify(pose.on) === JSON.stringify(pose.off);
            if (silent(rest) || (hovered && silent(hovered))) {
              failures.push(`${route.id} ${viewport.width}x${viewport.height}: ${info.label} exposes ${stateCase.attribute} with no surface delta`);
            }
            await session.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none' });
          }
          await page.evaluate(() => {
            for (const el of document.querySelectorAll('[data-law-state]')) el.removeAttribute('data-law-state');
          });
        }
      }
    }
  } finally {
    await browser.close();
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
});

/* The running head is a relation, not two independent sums. The rail sits on
   the chrome edge, the chip hangs from the line, and the panel opens from the
   chip. Each gap clears the proximity floor (2x the chip air); the panel also
   stays centred on the chip, floats clear of both inline edges, and rounds
   every corner. The predicate reads rendered boxes, so a fold, a pack, or a
   type change cannot move the relation without the law seeing it. */
const headGapFailures = ({ spine, chip, panel, air = 0, radius, viewport = 0 }: HeadGapInput): string[] => {
  const floor = PROXIMITY_FLOOR * air;
  const out: string[] = [];
  if (spine && chip && spine.height > 0) {
    const gap = chip.top - spine.bottom;
    if (gap < floor - 0.5) out.push(`rail to chip ${gap.toFixed(2)} < ${floor}`);
  }
  if (chip && panel) {
    const gap = panel.top - chip.bottom;
    if (gap < floor - 0.5) out.push(`chip to panel ${gap.toFixed(2)} < ${floor}`);
    const off = (chip.left + chip.width / 2) - (panel.left + panel.width / 2);
    if (Math.abs(off) > 1) out.push(`panel centre off by ${off.toFixed(2)}`);
    /* A floating panel is a card. A square top edge is the language of a sheet
       attached to the chrome, and this panel is attached to nothing but the
       chip: it keeps air on both inline sides and rounds all four corners. */
    if (panel.left < 0.5 || viewport - (panel.left + panel.width) < 0.5) {
      out.push('panel touches a viewport edge');
    }
    if (!radius || radius.length !== 4 || radius.some((r) => r < 0.5)
      || Math.max(...radius) - Math.min(...radius) > 0.5) {
      out.push(`panel is not a rounded card (${(radius || []).join(',')})`);
    }
  }
  return out;
};

test('law: the running head keeps its air on a card', async () => {
  const failures = [];
  /* The short fold and the desktop are the two poses: the 320 sheet and the
     1440 popover read the same relation. The pack sweep lives in the pager
     test above, so a tight space base is covered there. */
  const viewports = LAW_VIEWPORTS.filter((viewport) => viewport.width === 320 || viewport.width === 1440);
  /* The chrome is one component; the deck and the docs read the same relation.
     Two route compositions are enough, and the pack sweep above covers the
     space base. A route sweep would re-measure the same chrome 28 times. */
  const paths = ['/', '/surface/'];
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  const session = await page.context().newCDPSession(page);
  const lawUi = interaction({ cdp: asCdp(session), evaluate: (expression) => page.evaluate(expression) });
  const settle = () => page.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const escape = async () => {
    await session.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  };
  const read = () => page.evaluate<HeadProbe>(`(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, width: b.width, height: b.height };
    };
    const chip = document.querySelector('.pager-chip');
    const panel = document.querySelector('.pager-contents');
    const corners = panel ? getComputedStyle(panel) : null;
    return {
      spine: box('.pager-spine'),
      chip: box('.pager-chip'),
      panel: box('.pager-contents'),
      air: chip ? parseFloat(getComputedStyle(chip).paddingTop) : 0,
      radius: corners ? [corners.borderTopLeftRadius, corners.borderTopRightRadius, corners.borderBottomRightRadius, corners.borderBottomLeftRadius].map(parseFloat) : null,
      viewport: innerWidth,
    };
  })()`);
  try {
    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
      for (const routePath of paths) {
        const at = `${routePath} ${viewport.width}x${viewport.height}`;
        await page.goto(`${baseUrl}${routePath}?air=${viewport.width}`, { waitUntil: 'networkidle' });
        await settle();
        if (!(await page.evaluate('Boolean(document.querySelector(".pager-trigger"))'))) continue;

        const closed = await read();
        for (const failure of headGapFailures({ spine: closed.spine, chip: closed.chip, air: closed.air })) {
          failures.push(`${at}: closed ${failure}`);
        }

        await lawUi.realClick('.pager-trigger');
        await page.waitForFunction('document.querySelector(".pager-contents")?.matches(":popover-open") === true', null, { timeout: 3000 });
        await settle();
        const open = await read();
        for (const failure of headGapFailures(open)) failures.push(`${at}: open ${failure}`);

        await escape();
        await page.waitForFunction('!document.querySelector(".pager-contents")?.matches(":popover-open")', null, { timeout: 3000 });
      }
    }
  } finally {
    await browser.close();
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
});

/* A green gate proves nothing until it can fail. The canaries load a minimal
   document in a disposable browser; the site is untouched. */
test('law canary: the reachability gate catches a click-through layer', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const session = await page.context().newCDPSession(page);
  const canaryUi = interaction({ cdp: asCdp(session), evaluate: (expression) => page.evaluate(expression) });
  try {
    const html = '<!doctype html><style>html,body{height:100%;margin:0}.bar{position:absolute;inset:0;pointer-events:none}.bar button{display:block;width:120px;height:44px;margin:40px}</style><div class="bar"><button>dead</button></div>';
    await page.goto('data:text/html,' + encodeURIComponent(html));
    const result = await canaryUi.probeAll('button');
    assert.equal(result.failures.length, 1, 'the gate must see the dead button');
    assert.match(JSON.stringify(result.failures), /bar/, 'the report names the click-through layer');
  } finally {
    await browser.close();
  }
});

test('law canary: the state gate catches a copied hover state', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const session = await page.context().newCDPSession(page);
  const canaryUi = interaction({ cdp: asCdp(session), evaluate: (expression) => page.evaluate(expression) });
  try {
    const html = '<!doctype html><style>button{padding:8px 12px;border:1px solid #888;background:#fff;color:#222}button:hover,button[aria-expanded="true"]{border-color:#222}</style><button aria-expanded="false">menu</button>';
    await page.goto('data:text/html,' + encodeURIComponent(html));
    const silent = (pose: { on: unknown; off: unknown } | null): boolean =>
              pose !== null && JSON.stringify(pose.on) === JSON.stringify(pose.off);
    await session.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none' });
    const rest = await canaryUi.attributeDelta('button', 0, 'aria-expanded', 'true');
    assert.equal(silent(rest), false, 'the state differs at rest');
    await canaryUi.hover('button');
    await page.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const hovered = await canaryUi.attributeDelta('button', 0, 'aria-expanded', 'true');
    assert.equal(silent(hovered), true, 'the copied hover state must be caught');
  } finally {
    await browser.close();
  }
});

test('law canary: the head-air gate catches a touching chip', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const read = () => page.evaluate<HeadProbe>(`(() => {
    const box = (selector) => {
      const b = document.querySelector(selector).getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, width: b.width, height: b.height };
    };
    const panel = document.querySelector('.pager-contents');
    const corners = getComputedStyle(panel);
    return {
      spine: box('.pager-spine'),
      chip: box('.pager-chip'),
      panel: box('.pager-contents'),
      air: parseFloat(getComputedStyle(document.querySelector('.pager-chip')).paddingTop),
      radius: [corners.borderTopLeftRadius, corners.borderTopRightRadius, corners.borderBottomRightRadius, corners.borderBottomLeftRadius].map(parseFloat),
      viewport: innerWidth,
    };
  })()`);
  try {
    const html = '<!doctype html><style>html,body{margin:0}.pager-spine{position:absolute;top:10px;left:0;width:100px;height:2px}.pager-chip{position:absolute;top:12px;left:10px;width:80px;height:20px;padding-top:2px;box-sizing:border-box}.pager-contents{position:absolute;top:32px;left:10px;width:80px;height:40px;border-radius:8px}</style><div class="pager-spine"></div><div class="pager-chip"></div><div class="pager-contents"></div>';
    await page.goto('data:text/html,' + encodeURIComponent(html));
    assert.equal(headGapFailures(await read()).length, 2, 'the gate must see both touching gaps');
    await page.evaluate(`(() => {
      document.querySelector('.pager-chip').style.top = '16px';
      document.querySelector('.pager-contents').style.top = '40px';
    })()`);
    assert.deepEqual(headGapFailures(await read()), [], 'one proximity step clears the gate');
    /* The card is the second half of the same law: a square top edge or a
       full-bleed panel must fail, because neither is a floating panel. */
    await page.evaluate(`document.querySelector('.pager-contents').style.borderRadius = '0'`);
    assert.match(headGapFailures(await read()).join(' '), /rounded card/,
      'the gate must see a square panel');
    await page.evaluate(`(() => {
      const panel = document.querySelector('.pager-contents');
      panel.style.borderRadius = '8px';
      panel.style.left = '0';
      panel.style.width = '100%';
      document.querySelector('.pager-chip').style.left = '600px';
    })()`);
    assert.match(headGapFailures(await read()).join(' '), /viewport edge/,
      'the gate must see a full-bleed panel that floats');
  } finally {
    await browser.close();
  }
});

/* ── Accessibility gate ───────────────────────────────────────────────────
   axe reads the rendered document, so a finding is a real user-facing defect
   in a component or in one route's composition. Every route runs the WCAG
   A/AA rule set in both themes and a serious or critical finding fails.
   axe cannot decide a contrast when a gradient, a pseudo-element, or an
   overlapping layer sits between the text and its background; it reports
   those as `incomplete`. The gate reads the browser's paint stack for every
   such node, composites alpha and uniform state gradients, and fails both a
   measured miss and any case it still cannot measure. Text inside
   aria-hidden is still visible ink, so it is measured like any other text.
   WCAG 2.2 SC 1.4.11 is checked by a rendered non-text probe over focus
   indicators, control boundaries, control/link icons, and art marks. */
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const BLOCKING_IMPACT = ['serious', 'critical'];
const THEMES = ['light', 'dark'] as const;

async function auditRoute(): Promise<AuditReport> {
  const target = activePage();
  if (await target.evaluate('typeof axe === "undefined"')) {
    await target.addScriptTag({ content: AXE_SOURCE });
  }
  return evaluate<AuditReport>(`(async () => {
    const FREEZE_ID = 'a11y-freeze';
    let freeze = document.getElementById(FREEZE_ID);
    if (!freeze) {
      freeze = document.createElement('style');
      freeze.id = FREEZE_ID;
      document.head.append(freeze);
    }
    freeze.textContent = ${JSON.stringify(A11Y_FREEZE_CSS)};
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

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
    /* tsx injects esbuild's keepNames helper into every transformed function;
       that helper does not exist in the page, so supply the identity. */
    const __name = (fn) => fn;
    ${CONTRAST_BROWSER_SOURCE}
    const failed = [];
    const measured = new Set();
    const measureNode = (el, targetLabel) => {
      measured.add(el);
      /* The probe reads the viewport; a point outside it returns no stack.
         Bring the text into view before measuring. */
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const verdict = contrastMeasureText(el);
      if (!verdict) {
        failed.push(targetLabel + ' — unmeasured: backdrop could not be measured');
        return;
      }
      if (verdict.ratio < verdict.floor) {
        failed.push(targetLabel + ' (' + verdict.ratio.toFixed(2) + ':1 < ' + verdict.floor + ':1)');
      }
    };
    for (const finding of report.incomplete.filter((entry) => entry.id === 'color-contrast')) {
      for (const node of finding.nodes) {
        const selector = node.target[node.target.length - 1];
        let el = null;
        try {
          el = typeof selector === 'string' ? document.querySelector(selector) : null;
        } catch {
          el = null;
        }
        const targetLabel = node.target.join(' ');
        if (!el) {
          failed.push(targetLabel + ' — unmeasured: selector did not resolve');
          continue;
        }
        measureNode(el, targetLabel);
      }
    }
    /* axe passes text beside a separate decorative SVG layer. Measure every
       text box that geometrically overlaps one, even when axe said pass. */
    for (const el of contrastArtOverlappedText()) {
      if (measured.has(el)) continue;
      measureNode(el, contrastDescribe(el));
    }
    const nonText = contrastProbeNonText();
    const nonTextFailures = nonText.violations.map((issue) =>
      issue.selector + ' — ' + issue.kind + ': ' + issue.detail);
    const nonTextUndecided = nonText.undecided.map((issue) =>
      issue.selector + ' — ' + issue.kind + ': unmeasured ' + issue.detail);
    return {
      violations: report.violations.map(brief).concat(
        failed.length ? [{
          id: 'color-contrast',
          impact: 'serious',
          help: 'Measured foreground and background fall below the WCAG AA floor',
          nodes: failed,
        }] : [],
        nonTextFailures.length || nonTextUndecided.length ? [{
          id: 'non-text-contrast',
          impact: 'serious',
          help: 'WCAG 2.2 SC 1.4.11 non-text contrast could not be met or measured',
          nodes: nonTextFailures.concat(nonTextUndecided),
        }] : [],
      ),
      advisories: report.incomplete
        .filter((finding) => finding.id !== 'color-contrast')
        .reduce((sum, finding) => sum + finding.nodes.length, 0),
    };
  })()`);
}

/* A route-specific false positive is named here, keyed `path:theme:rule` or
   `path:theme:rule:subject`, with the reason. The gate fails on an unnamed
   finding, so an entry is a claim the engine is wrong, never a way to quiet a
   real defect. Every entry must match a live finding: a stale entry fails. */
const A11Y_EXCEPTIONS: Readonly<Record<string, string | undefined>> = Object.freeze({
  /* No shipped exception: a named carve-out needs a reason and stale entries fail. */
});

function exceptionFor(pathName: string, theme: string, rule: string, node: string, used: Set<string>): string | null {
  const base = `${pathName}:${theme}:${rule}`;
  if (A11Y_EXCEPTIONS[base] !== undefined) {
    used.add(base);
    return base;
  }
  const subject = node.split(' — ')[0];
  for (const key of Object.keys(A11Y_EXCEPTIONS)) {
    if (!key.startsWith(`${base}:`)) continue;
    const pattern = key.slice(base.length + 1);
    if (subject.includes(pattern)) {
      used.add(key);
      return key;
    }
  }
  return null;
}

test('a11y: every route passes the WCAG A and AA rules in both themes', async (t) => {
  const failures: Array<{ route: string; theme: string; blocking: AuditFinding[] }> = [];
  const used = new Set<string>();
  let advisories = 0;
  try {
    for (const theme of THEMES) {
      await setViewport(1280, 900, theme);
      for (const route of routes) {
        await navigate(route.path, theme === 'dark' ? { storedTheme: 'dark' } : undefined);
        const report = await auditRoute();
        advisories += report.advisories;
        const blocking: AuditFinding[] = [];
        for (const violation of report.violations) {
          if (!BLOCKING_IMPACT.includes(violation.impact)) continue;
          const nodes = violation.nodes.filter((node) =>
            exceptionFor(route.path, theme, violation.id, node, used) === null);
          if (nodes.length > 0) blocking.push({ ...violation, nodes });
        }
        if (blocking.length > 0) failures.push({ route: route.path, theme, blocking });
      }
    }
  } finally {
    await setViewport(1280, 900);
  }
  t.diagnostic(`undecided or advisory findings: ${advisories}`);
  assert.deepEqual(failures, [], 'serious or critical WCAG findings');
  const stale = Object.keys(A11Y_EXCEPTIONS).filter((key) => !used.has(key));
  assert.deepEqual(stale, [], 'stale a11y exception entries');
});

/* The gate's own regression test: paint a fill token as text on the current
   docs row in dark mode and expect a contrast violation. It reads the built
   page, so it proves the gate sees the defect that prose rules cannot. */
test('a11y: the gate catches a fill token used as text in dark mode', async () => {
  await setViewport(1280, 900, 'dark');
  await navigate('/design-system/', { storedTheme: 'dark' });
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped row passes before the defect is painted');
  const painted = await evaluate<boolean>(`(() => {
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
    assert.ok(contrast.nodes.some((node) => node.includes('design-system')),
      `the painted row is the finding: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate('document.querySelector(\'.docs-tree a[aria-current="page"]\')?.removeAttribute(\'style\')');
    await setViewport(1280, 900);
  }
});

/* The gate's second regression test: paint a quiet ink on the diagram band.
   That ink passes on the frame behind the band and fails on the band itself,
   so only a gate that reads the browser's paint stack can see it. */
test('a11y: the gate reads the band a label sits on, not an ancestor', async () => {
  await setViewport(1280, 900);
  await navigate('/process/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped band label passes before the defect is painted');
  const painted = await evaluate<boolean>(`(() => {
    const canvases = [...document.querySelectorAll('[data-diagram-canvas]')]
      .filter((node) => node.getClientRects().length > 0);
    const canvas = canvases.find((node) =>
      node.querySelector('[class*="groupTitle"]') && node.querySelector('svg [data-diagram-group] rect'));
    if (!canvas) return false;
    const label = canvas.querySelector('[class*="groupTitle"]');
    const band = canvas.querySelector('svg [data-diagram-group] rect');
    if (!label || !band) return false;
    /* Keep the contrast premise the gate exists for: a muted ink passes on a
       white frame and fails on a tinted band. The shipped band is the page
       step now, so the canary tints it in place. */
    band.style.fill = 'var(--surface-3)';
    label.style.color = 'var(--text-muted)';
    return true;
  })()`);
  assert.ok(painted, 'the process diagram paints a group title');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const contrast = violations.find((violation) => violation.id === 'color-contrast');
    assert.ok(contrast, 'a quiet ink on the band reports a color-contrast violation');
    assert.ok(contrast.nodes.some((node) => node.includes('groupTitle')),
      `the painted band label is the finding: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate(`(() => {
      const canvases = [...document.querySelectorAll('[data-diagram-canvas]')]
        .filter((node) => node.getClientRects().length > 0);
      const canvas = canvases.find((node) =>
        node.querySelector('[class*="groupTitle"]') && node.querySelector('svg [data-diagram-group] rect'));
      if (!canvas) return;
      canvas.querySelector('[class*="groupTitle"]')?.removeAttribute('style');
      const band = canvas.querySelector('svg [data-diagram-group] rect');
      if (band) band.style.fill = '';
    })()`);
    await setViewport(1280, 900);
  }
});

/* Canary for SC 1.4.11: a low-contrast painted art mark must fail the
   non-text probe. Paint an orbit spark fill with the page surface token
   so its ratio collapses to 1:1, then restore the inline style. */
test('a11y: the gate catches a low-contrast art fill in SVG', async () => {
  await setViewport(1280, 900);
  await navigate('/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'non-text-contrast'),
    'the shipped art marks pass before the defect is painted');
  const painted = await evaluate<boolean>(`(() => {
    const marker = [...document.querySelectorAll('#source .orbit__star path')]
      .find((node) => node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0);
    if (!marker) return false;
    marker.style.fill = 'var(--surface-1)';
    return true;
  })()`);
  assert.ok(painted, 'the home art paints an orbit spark');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const nonText = violations.find((violation) => violation.id === 'non-text-contrast');
    assert.ok(nonText, 'a low-contrast art fill reports a non-text-contrast violation');
    assert.ok(nonText.nodes.some((node) => node.includes('svg-fill')),
      `the painted fill is the finding: ${nonText.nodes.join(' | ')}`);
  } finally {
    await evaluate(`[...document.querySelectorAll('#source .orbit__star path')].forEach((node) => node.removeAttribute('style'))`);
    await setViewport(1280, 900);
  }
});

/* Canary for aria-hidden text: visibility is not decoration. Paint visible
   text aria-hidden with a uniform gradient wash that forces axe to leave the
   node incomplete, then prove the rendered probe still measures and blocks it. */
test('a11y: the gate catches low-contrast visible text inside aria-hidden', async () => {
  await setViewport(1280, 900);
  await navigate('/design-system/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped docs row passes before the defect is painted');
  const painted = await evaluate<boolean>(`(() => {
    const row = document.querySelector('.docs-tree a[aria-current="page"]');
    if (!row) return false;
    row.setAttribute('aria-hidden', 'true');
    row.style.color = 'var(--surface-1)';
    row.style.backgroundImage = 'linear-gradient(var(--surface-1), var(--surface-1))';
    return true;
  })()`);
  assert.ok(painted, 'the docs tree paints a current row');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const contrast = violations.find((violation) => violation.id === 'color-contrast');
    assert.ok(contrast, 'aria-hidden visible text still reports a color-contrast violation');
    assert.ok(contrast.nodes.some((node) => node.includes('design-system')),
      `the aria-hidden row is the finding: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate(`(() => {
      const row = document.querySelector('.docs-tree a[aria-current="page"]');
      if (!row) return;
      row.removeAttribute('aria-hidden');
      row.removeAttribute('style');
    })()`);
    await setViewport(1280, 900);
  }
});

/* Canary for undecided contrast: a multi-stop gradient behind text cannot be
   composed by the uniform layer probe, so it must fail explicitly as
   unmeasured instead of becoming a silent advisory. */
test('a11y: the gate fails an unmeasurable gradient backdrop', async () => {
  await setViewport(1280, 900);
  await navigate('/design-system/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped docs row passes before the defect is painted');
  const painted = await evaluate<boolean>(`(() => {
    const row = document.querySelector('.docs-tree a[aria-current="page"]');
    if (!row) return false;
    row.style.backgroundImage = 'linear-gradient(90deg, rgb(0, 0, 0), rgb(255, 255, 255))';
    row.style.color = 'rgb(128, 128, 128)';
    return true;
  })()`);
  assert.ok(painted, 'the docs tree paints a current row');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const contrast = violations.find((violation) => violation.id === 'color-contrast');
    assert.ok(contrast, 'an unmeasurable gradient backdrop reports a color-contrast violation');
    assert.ok(contrast.nodes.some((node) => node.includes('unmeasured')),
      `the undecided row is reported: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate(`document.querySelector('.docs-tree a[aria-current="page"]')?.removeAttribute('style')`);
    await setViewport(1280, 900);
  }
});

/* Canary for pointer-events: none art: text over a separate decorative SVG
   stroke must be measured even when axe passes the sibling art. */
test('a11y: the gate catches text over a pointer-events-none SVG stroke', async () => {
  await setViewport(1280, 900);
  await navigate('/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'color-contrast'),
    'the shipped home passes before the defect is painted: ' + JSON.stringify(shipped.violations));
  const painted = await evaluate<boolean>(`(() => {
    const host = document.createElement('div');
    host.id = 'art-overlap-canary';
    host.style.cssText = 'position:fixed;top:0;left:0;width:340px;padding:16px;background:var(--surface-2);z-index:99999';
    host.innerHTML = '<div style="position:relative;height:80px">'
      + '<svg aria-hidden="true" viewBox="0 0 320 80" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;color:var(--color-primary-fg);opacity:0.16">'
      + '<path d="M0 40 H320" fill="none" stroke="currentColor" stroke-width="24" /></svg>'
      + '<p id="art-overlap-canary-text" style="position:relative;margin:0;font:16px/80px sans-serif;color:var(--text-secondary)">Art overlap canary</p>'
      + '</div>';
    for (const node of document.body.children) {
      if (node === host) continue;
      node.dataset.canaryHidden = node.style.visibility;
      node.style.visibility = 'hidden';
    }
    document.body.append(host);
    return Boolean(host.querySelector('#art-overlap-canary-text'));
  })()`);
  assert.ok(painted, 'the canary fixture is painted');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const contrast = violations.find((violation) => violation.id === 'color-contrast');
    assert.ok(contrast, 'text over pointer-events-none SVG art reports a color-contrast violation');
    assert.ok(contrast.nodes.some((node) => node.includes('art-overlap-canary-text') && node.includes(':1 < 4.5:1')),
      `the measured overlap is the finding: ${contrast.nodes.join(' | ')}`);
  } finally {
    await evaluate(`(() => { document.querySelector('#art-overlap-canary')?.remove(); for (const node of document.querySelectorAll('[data-canary-hidden]')) { node.style.visibility = node.dataset.canaryHidden || ''; node.removeAttribute('data-canary-hidden'); } })()`);
    await setViewport(1280, 900);
  }
});

/* Canary for unmarked freeform art: an inline SVG without any scene or
   contrast marker must still meet the 3:1 non-text floor. */
test('a11y: the gate catches a low-contrast unmarked SVG illustration', async () => {
  await setViewport(1280, 900);
  await navigate('/');
  const shipped = await auditRoute();
  assert.ok(!shipped.violations.some((violation) => violation.id === 'non-text-contrast'),
    'the shipped home illustrations pass before the defect is painted: ' + JSON.stringify(shipped.violations));
  const painted = await evaluate<boolean>(`(() => {
    const host = document.createElement('div');
    host.id = 'unmarked-art-canary';
    host.style.cssText = 'position:fixed;top:0;left:0;width:120px;height:80px;background:var(--surface-2);z-index:99999';
    host.innerHTML = '<svg aria-hidden="true" viewBox="0 0 120 80" style="width:100%;height:100%">'
      + '<rect x="10" y="10" width="100" height="60" fill="var(--surface-1)" /></svg>';
    for (const node of document.body.children) {
      if (node === host) continue;
      node.dataset.canaryHidden = node.style.visibility;
      node.style.visibility = 'hidden';
    }
    document.body.append(host);
    return Boolean(host.querySelector('svg rect'));
  })()`);
  assert.ok(painted, 'the unmarked canary fixture is painted');
  try {
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const { violations } = await auditRoute();
    const nonText = violations.find((violation) => violation.id === 'non-text-contrast');
    assert.ok(nonText, 'an unmarked low-contrast SVG reports a non-text-contrast violation');
    assert.ok(nonText.nodes.some((node) => node.includes('svg-fill')),
      `the painted fill is the finding: ${nonText.nodes.join(' | ')}`);
  } finally {
    await evaluate(`(() => { document.querySelector('#unmarked-art-canary')?.remove(); for (const node of document.querySelectorAll('[data-canary-hidden]')) { node.style.visibility = node.dataset.canaryHidden || ''; node.removeAttribute('data-canary-hidden'); } })()`);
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
    const small = await evaluate<SmallControlProbe[]>(`(() => {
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

/* A decorative icon is a prefix, not a kicker. An icon that owns the line
   above its title reads as a separate element and inverts proximity. */
test('components: a decorative icon never sits above its title', async () => {
  await setViewport(1280, 900);
  const failures = [];
  for (const route of routes) {
    await navigate(route.path);
    const orphaned = await evaluate<string[]>(`(() => {
      const HEADING = /^H[1-6]$/;
      return [...document.querySelectorAll('[data-component] [aria-hidden="true"]')]
        .filter((el) => el.querySelector('svg') && HEADING.test(el.nextElementSibling?.tagName ?? ''))
        .map((el) => (el.nextElementSibling.textContent || '').trim().slice(0, 60));
    })()`);
    if (orphaned.length > 0) failures.push({ route: route.path, orphaned });
  }
  assert.deepEqual(failures, [], 'decorative icons above titles');
});

type SplitNoteRect = { top: number; bottom: number; left: number; right: number };
type SplitNotes = {
  reading: number;
  portrait: boolean;
  bands: Record<string, SplitNoteRect>;
  notes: Array<SplitNoteRect & { group: string }>;
  inspector: SplitNoteRect | null;
  canvas: SplitNoteRect | null;
  sticky: string;
};

const READ_SPLIT_NOTES = `(() => {
  const figure = document.querySelector('#split [data-diagram-figure]');
  if (!figure) return null;
  const painted = [...figure.querySelectorAll('[data-diagram-reading]')]
    .find((frame) => frame.getClientRects().length > 0);
  const rect = (el) => {
    const b = el.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
  };
  const bands = {};
  if (painted) {
    for (const group of painted.querySelectorAll('svg [data-diagram-group]')) {
      const shape = group.querySelector('rect') ?? group;
      bands[group.getAttribute('data-diagram-group') || ''] = rect(shape);
    }
  }
  const notes = [...figure.querySelectorAll('[data-diagram-inspector-note]')].map((note) => ({
    group: note.getAttribute('data-diagram-group') || '',
    ...rect(note),
  }));
  const inspector = figure.querySelector('[data-diagram-inspector]');
  const canvas = painted ? painted.querySelector('[data-diagram-canvas]') : null;
  return {
    reading: painted ? Number(painted.getAttribute('data-diagram-reading')) : -1,
    portrait: window.matchMedia('(orientation: portrait)').matches,
    bands,
    notes,
    inspector: inspector ? rect(inspector) : null,
    canvas: canvas ? rect(canvas) : null,
    sticky: inspector ? getComputedStyle(inspector).position : '',
  };
})()`;

/* The split inspector notes name the two halves, so each note top starts on
   its band top while the painted reading stacks the bands. Other readings and
   narrow blocks keep flow. */
test('process: split notes align with the diagram bands', async () => {
  const measure = async (width: number, height: number): Promise<SplitNotes> => {
    await setViewport(width, height);
    await goto('/process/');
    await evaluate('document.fonts.ready.then(() => { window.scrollTo(0, 0); return true; })');
    return evaluate<SplitNotes>(READ_SPLIT_NOTES);
  };
  const wide = await measure(1440, 900);
  assert.equal(wide.reading, 2, 'the wide block paints the stacked landscape reading');
  assert.equal(wide.notes.length, 2, 'the inspector paints two band notes');
  for (const note of wide.notes) {
    const band = wide.bands[note.group];
    assert.ok(band, `the painted drawing holds the ${note.group} band`);
    assert.ok(Math.abs(note.top - band.top) <= 1.5,
      `the ${note.group} note top sits ${(note.top - band.top).toFixed(1)}px off its band top`);
  }
  assert.ok((wide.notes[0]?.bottom ?? Infinity) <= (wide.notes[1]?.top ?? -Infinity) + 1, 'the two notes do not overlap');
  assert.ok(wide.inspector && wide.canvas && wide.inspector.left > wide.canvas.right, 'the inspector sits beside the drawing');
  assert.equal(wide.sticky, 'static', 'row notes scroll with their diagram rows');
  await evaluate('window.scrollTo(0, 200)');
  const scrolled = await evaluate<SplitNotes>(READ_SPLIT_NOTES);
  for (const note of scrolled.notes) {
    const band = scrolled.bands[note.group];
    const before = wide.bands[note.group];
    const original = wide.notes.find((entry) => entry.group === note.group);
    assert.ok(band && before && original, `the scrolled drawing holds the ${note.group} band`);
    assert.ok(Math.abs((note.top - band.top) - (original.top - before.top)) <= 1.5,
      `the ${note.group} note keeps its row offset while scrolling`);
  }

  const portrait = await measure(1000, 1400);
  assert.equal(portrait.portrait, true, 'the viewport is portrait');
  assert.equal(portrait.reading, 0, 'portrait paints the narrow reading');
  for (const note of portrait.notes) {
    const band = portrait.bands[note.group];
    assert.ok(band, `the portrait drawing holds the ${note.group} band`);
    assert.ok(Math.abs(note.top - band.top) <= 1.5,
      `the portrait ${note.group} note top sits ${(note.top - band.top).toFixed(1)}px off its band top`);
  }

  const side = await measure(900, 800);
  assert.equal(side.reading, 1, 'the medium block paints the side-by-side reading');
  assert.ok((side.notes[0]?.bottom ?? Infinity) <= (side.notes[1]?.top ?? -Infinity) + 1,
    'the side-by-side reading keeps the notes in flow');
  assert.ok(Math.abs((side.notes[0]?.top ?? 0) - (side.inspector?.top ?? 0)) <= 1.5,
    'the side-by-side inspector keeps its natural flow without band offsets');

  const narrow = await measure(375, 812);
  assert.ok(narrow.inspector && narrow.canvas && narrow.inspector.top >= narrow.canvas.bottom - 1,
    'a narrow block places the inspector after the drawing');
  assert.ok((narrow.notes[0]?.bottom ?? Infinity) <= (narrow.notes[1]?.top ?? -Infinity) + 1, 'the notes stack in flow');
  assert.deepEqual(errors, []);
});
