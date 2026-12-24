/* Shared harness for the split page contract files. One source of truth for
   the server/browser lifecycle, page state, navigation helpers, probes, and
   law helpers. Each test file calls registerPagesHarness() once. */
import { before, after, beforeEach, afterEach } from 'node:test';
import fs from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type { ViteDevServer } from 'vite';
import type { Browser, BrowserContext, CDPSession, Page } from 'playwright';
import { launchChromium } from './browser-launch.ts';
import { RADIUS_STYLES } from '../../packages/theme/kits.ts';
import { writeBrand, toThemeConfig } from '../../packages/theme/brand.ts';
import type { BrandState } from '../../packages/theme/brand.ts';
import { generateCSS } from '../../packages/theme/tokens.ts';
import { DESIGN_RULES } from '../../packages/theme/rules.ts';
import { A11Y_FREEZE_CSS, CONTRAST_BROWSER_SOURCE } from './contrast.ts';
import type { InspectorBox } from './diagram-fit.ts';
import { DETAILS } from '../../apps/web/src/pages/design-system/catalog-data.ts';
import { startServer, DIST } from '../../scripts/serve-dist.ts';
import type { KitManifest } from '../../packages/ui/contract.ts';



/* Probe results are opaque at the CDP boundary; these local shapes name what
   each embedded script returns. They keep assertions honest without coupling
   the test to app types. */
export type HomeProbe = {
  title: string; h1: string | null; links: number; width: number; viewport: number;
};


export type StoryProbe = { title: string; h1: string | null; tiers: string[]; badges: number; lab: boolean };


export type CatalogProbe = { h1: string | null; tiers: string[]; cards: string[]; hrefs: string[]; subnav: Array<string | null> };


export type TierPageProbe = { h1: string | null; cards: string[]; specimens: number };


export type ButtonPageProbe = { h1: string | null; specimen: number; sections: string[]; trail: string[] };


export type StorySpineProbe = {
  spine: string[]; close: string | null; tree: string[]; active: string | null;
  reference: string | null; nav: string | null;
};


export type ReferencePageProbe = { h1: string | null; domains: string[]; links: string[]; nav: string | null };


export type ValuesPageProbe = { h1: string | null; links: string[]; nested: boolean; extras: number; tables: number };


export type AnchoredProbe = { hash: string; top: number; navBottom: number };


export type SectionLocationProbe = { current: string[]; route: string | null; hash: string };


export type HubProbe = {
  h1: string | null; documents: string[]; journeys: string[]; doors: string[];
  trail: string[]; nav: string | null; current: string[];
};


export type DocRouteProbe = {
  nav: string[]; trail: string[]; current: string[]; inPath: string[];
  treeVisible: number; sticky: string;
};


export type BlocksProbe = { trail: string[]; current: string | null; inPath: string[] };


export type MenuNavProbe = { label: string | null; current: boolean; shown: boolean };


export type MenuClosedProbe = {
  open: boolean; trigger: number; search: number; label: string | null; visible: boolean; nav: MenuNavProbe[];
};


export type MenuOpenedProbe = {
  open: boolean; rows: number; shortest: number; current: string[]; repeated: number;
  close: number; role: string | null; expanded: string | null;
};


export type BootProbe = { theme: string; pref: string };


export type InkProbe = { outline: string; shadow: string; body: string };


export type IconPaintProbe = { href: string | null; symbol: boolean; area: number };


export type SurfaceProbe = {
  tag: string; classes: string; height: number; radius: number; inline: number;
  paintedPseudo: boolean; centre: number; contentTop: number; contentBottom: number;
  kids: Array<{ height: number; centre: number }>;
};


export type TextBoxProbe = {
  cls: string; fontSize: string; lineHeight: string; fontWeight: string;
  fontFamily: string; height: number;
};


export type ControlProbe = {
  label: string; size: string | null; variant: string | null; fontSize: number;
  lineHeight: number; padTop: number; padBottom: number; borderTop: number;
  borderBottom: number; bg: string; ink: string; radius: string; height: number;
};


export type ActionProbe = { fill: string; ink: string; radius: string };


export type LawTuple = {
  style: string; size: number; leading: number; weight: string; track: number; family: string;
};


export type LawBox = {
  tag: string; cls: string; text: string; component: string | null; part: string | null;
  allowed: string[] | null; why: string | null; size: number; leading: number;
  weight: string; track: number; family: string;
};


export type LawPanel = { id: string; overflow: number; wrapOutside: number };


export type LawProbe = {
  scrollWidth: number; inner: number; tuples: LawTuple[]; boxes: LawBox[]; panels: LawPanel[];
  clearance?: { gap: number; floor: number };
};


export type TargetProbe = { left: number; top: number; width: number; height: number };


export type GeometryBox = { l: number; r: number; w: number };


export type GeometryProbe = {
  wraps: number; nested: boolean; main: GeometryBox | null; aside: GeometryBox | null;
  pill: GeometryBox | null; headerContent: GeometryBox | null;
  section: GeometryBox | null; sectionHeader: GeometryBox | null;
  proseChild: GeometryBox | null; proseAvailable: number; band: GeometryBox | null;
  proseMeasure: string; proseMax: string; headerCaps: string[];
  width: number; scrollWidth: number; mainTracks: string | null;
};


export type HeadBox = { top: number; bottom: number; left: number; width: number; height: number };


export type HeadProbe = {
  spine: HeadBox | null; chip: HeadBox | null; panel: HeadBox | null;
  air: number; radius: number[] | null; viewport: number;
};


export type SmallControlProbe = { label: string; w: number; h: number };


export type TypeContract = {
  styles: string[];
  parts: Record<string, Record<string, string[]>>;
};


export type CdpLike = { send: (method: string, params?: Record<string, unknown>) => Promise<unknown> };


export type GridProbe = [number, string, string, number, number];


export type CatalogJson = {
  components: Array<{ name: string; typeParts?: Array<{ part: string; style: string }> }>;
  typography: { styles: Record<string, unknown> };
};


export type AuditFinding = { id: string; impact: string; help: string; nodes: string[] };


export type AuditReport = { violations: AuditFinding[]; advisories: number };


export type SlotOwner = { slot: string };


export type SlotViolation = {
  rule: string; a?: SlotOwner; b?: SlotOwner; owner?: SlotOwner; target?: SlotOwner;
  covering?: SlotOwner; top?: SlotOwner; low?: SlotOwner;
};


export type HeadGapInput = {
  spine?: HeadBox | null; chip?: HeadBox | null; panel?: HeadBox | null;
  air?: number; radius?: number[] | null; viewport?: number;
};



/* Playwright narrows CDP methods to its protocol table; the probe helper only
   needs a string-method surface. */
export const asCdp = (session: CDPSession): CdpLike => session as unknown as CdpLike;



/* The catalog registry is the one source for counts, tier ids, and labels. */
export const TIER_COUNT = (id: string): number => Object.values(DETAILS).filter((entry) => entry.tier === id).length;


export const CATALOG_COUNT = Object.keys(DETAILS).length;



export const ROOT = path.resolve(import.meta.dirname, '../..');


/* The audit engine ships as one browser bundle. Read once, inject on demand:
   the static suites never pay its parse cost. */
export const AXE_SOURCE = fs.readFileSync(path.join(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');


/* One engine value drives the page contract. The test never restates the
   floor that the design rules publish. */
export const PROXIMITY_FLOOR = DESIGN_RULES['spacing.proximity'].floor;


/* Same contracts, two targets: the CI artifact (default) and the dev server.
   Running both is what keeps `npm run dev` honest. */
export const TARGET = process.env.MERLIN_PAGES_TARGET === 'dev' ? 'dev' : 'dist';


export const DIST_ONLY = TARGET === 'dev' ? 'artifact-only assertion' : false;



export const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));



export async function waitFor<T>(fn: () => T | Promise<T>, ms: number, label: string): Promise<NonNullable<T>> {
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
export async function waitForFonts(): Promise<void> {
  await evaluate(`(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return true;
  })()`);
}



export async function waitForStyles(): Promise<void> {
  if (TARGET === 'dev') {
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
  /* Dist has no devStyles marker, but faces still move line boxes after load.
     Font swap after a measure is the parallel-load flake class; wait for the
     face set, then two frames, before any box is read. */
  await waitFor(() => evaluate('document.fonts?.status === "loaded"'), 10000, 'fonts loaded');
  await waitForFonts();
}



export const luminance = (value: string): number => {
  const channels = (value.match(/\d+/g) ?? []).slice(0, 3).map(Number)
    .map((channel) => channel / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};



export let vite: ViteDevServer | undefined;


export let server: Server | undefined;


export let baseUrl = '';


export let browser: Browser | undefined;


export let context: BrowserContext | undefined;


export let page: Page | undefined;


export let session: CDPSession | undefined;


export let sessionPage: Page | undefined;


export let errors: string[] = [];



export function activePage(): Page {
  if (!page) throw new Error('pages: no active page');
  return page;
}



export async function browserSession(): Promise<CDPSession> {
  const target = activePage();
  if (!session || sessionPage !== target) {
    session = await target.context().newCDPSession(target);
    sessionPage = target;
  }
  return session;
}



export function watchPage(target: Page): void {
  target.on('pageerror', (error) => { errors.push(error.message); });
  target.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
}



export async function evaluate<T = unknown>(expression: string): Promise<T> {
  /* The browser value is opaque; the call site names the shape it reads. */
  return (await activePage().evaluate(expression)) as T;
}



export async function clearStorage(): Promise<void> {
  const target = activePage();
  if (!target.url().startsWith(baseUrl)) return;
  await target.evaluate('localStorage.clear()').catch(() => {});
}



export async function navigate(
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
export async function setViewport(width: number, height: number, theme: 'light' | 'dark' = 'light'): Promise<void> {
  const target = activePage();
  await target.setViewportSize({ width, height });
  await target.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
}



/* The studio control and the rail read one token layer: a corner click must
   reshape the dots on this page, not only after a reload. */
export const RAIL_SHAPES = Object.fromEntries(
  Object.entries(RADIUS_STYLES).map(([key, preset]) => [key, preset.dot === '0' ? '0px' : preset.dot])
);



/* ── Type conformance ──────────────────────────────────────────────────────
   The rendered proof of the sheet law. A pack declares a role; the component
   must paint exactly that role, in every ancestor context. These read public
   DOM state only: no screenshots, no per-component hand-written expectations,
   so a new component joins by existing and a new pack joins by being in
   PACK_KEYS. */

/* A load with page scripting on. `navigate()` can parse with scripting
   disabled for the no-JS gate; a document parsed that way ignores author CSS
   added after parse, so the probes below use a scripted load. */
export async function goto(pathName: string): Promise<void> {
  await clearStorage();
  errors = [];
  await activePage().goto(baseUrl + pathName, { waitUntil: 'load' });
  await waitFor(() => evaluate('document.readyState === "complete"'), 10000, `${pathName} ready`);
  await waitForStyles();
}



export const TIER_PATHS = [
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
export const READ_BOXES = `() => {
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
export const ROLE_NAMES = ['display', 'title', 'heading', 'subhead', 'lede', 'body', 'prose', 'code-block', 'control', 'label', 'caption', 'meta'];



export const READ_LEADINGS = `(() => {
  const root = getComputedStyle(document.documentElement);
  return ${JSON.stringify(ROLE_NAMES)}.map((role) => parseFloat(root.getPropertyValue('--font-leading-' + role)))
    .filter(Number.isFinite);
})()`;



/* The component contract owns the size→role map; the rendered proof reads it.
   `lg` and `md` share the control role, so the CTA grows its box, not its type.
   The assertion fails if a pack's declared leading is never read (the defect
   that shipped: control 1.5, read zero times). */
export const MANIFEST: KitManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages/ui/kit-manifest.json'), 'utf8'));


export const BUTTON_ENTRY = MANIFEST.components.find((component) => component.name === 'Button');


if (!BUTTON_ENTRY) throw new Error('manifest: Button entry missing');


/* The generated manifest types a size map as unknown values; the contract
   guarantees a role name per size. */
const controlRoles = BUTTON_ENTRY.contract.typography?.sizes as Record<string, string> | undefined;
if (!controlRoles) throw new Error('manifest: Button typography sizes missing');
export const CONTROL_ROLES: Record<string, string> = controlRoles;



export const READ_CONTROLS = `(() => {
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



export const READ_ROLE_LEADINGS = `(() => {
  const root = getComputedStyle(document.documentElement);
  return Object.fromEntries(${JSON.stringify(Object.values(CONTROL_ROLES))}
    .map((role) => [role, parseFloat(root.getPropertyValue('--font-leading-' + role))]));
})()`;



/* The action name is the page contract. Resolve each token through a probe, so
   the comparison uses the browser's own colour and length syntax. */
export const READ_ACTION = `(() => {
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
export async function gotoApplied(pathName: string, brand: BrandState): Promise<void> {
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
export const readLaw = ({ styles, parts }: TypeContract): string => `(() => {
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



export const familyOf = (value = '') => (value.split(',')[0] || '').trim().replace(/^['"]|['"]$/g, '');



export const sameTuple = (box: LawBox, role: LawTuple): boolean => Math.abs(box.size - role.size) < 0.5
  && Math.abs(box.leading - role.leading) < 0.01
  && (box.part === null || box.weight === role.weight)
  && Math.abs(box.track - role.track) < 0.001
  && familyOf(box.family) === familyOf(role.family);



export const tupleOf = (box: LawBox, tuples: LawTuple[]): LawTuple | undefined => tuples
  .filter((role) => box.allowed === null || box.allowed.includes(role.style))
  .find((role) => sameTuple(box, role));



export const styleOf = (box: InspectorBox, tuples: LawTuple[]): string | null => tuples
  .find((role) => sameTuple({ ...box, cls: '', component: null, part: null, allowed: null, why: null }, role))
  ?.style ?? null;



/* The generated catalog is the one contract source: the parts a component
   declares and the styles each part may paint. Fetch it once per run. */
export async function readTypeContract(): Promise<TypeContract> {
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



/* The painted boundary law. A boundary is one line: a child that reaches its
   container's inner border edge may not paint a band on the container's edge,
   because the two bands touch and read as a heavier stroke. The probe reads
   boxes and computed borders, so no component list can hide the geometry. */
/* The warning tier is a ratchet, not a law. The corpus has one known band
   case: a code block flush inside a disclosure well. A new route that adds a
   warning fails until the edge is fixed or this list is extended on purpose. */
export const EDGE_WARNED_ROUTES = new Set<string>();




/* The composition law: one content container, one page grid, and one measure
   that all opening and body boxes share. The legacy document pages keep their
   own inner grids until the L2 ratchet; the frame edges are still checked. */
export const READ_GEOMETRY = `(() => {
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



export const STRICT_GEOMETRY = ['/', '/surface/', '/surface/architecture/', '/process/'];


/* The docs set carries every seam kind: hero, section, close, and pager. */
export const SEAM_ROUTES = ['/', '/surface/', '/process/execution/'];


export const FRAME_GEOMETRY = ['/design-system/', '/design-system/reference/'];



/* A tile group is a band object. It fills the section slot at every rung, so
   the cards keep equal air on both sides whatever the frame column count. */
export const GRID_GEOMETRY = ['/docs/', '/design-system/', '/design-system/components/'];



export type ChainOrderProbe = { present: boolean; dom: boolean; visual: boolean };



export const CHAIN_ORDER_PROBE = `(() => {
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



export const SHEET_PAGES = [
  ['/process/design/', '#sheets'],
  ['/process/execution/', '#gates'],
] as const;



export const READ_SHEETS = `(() => {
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



export type SheetRect = [number, number, number, number];


export type SheetBox = {
  section: SheetRect | null; grid: SheetRect | null;
  sheets: Array<SheetRect | null>; ledgers: Array<SheetRect | null>;
};



export function sheetProblems(box: SheetBox, paired: boolean): string[] {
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



export const READ_SHARED_GATES = `(() => {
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



export type SharedGatesBox = {
  section: SheetRect | null; band: SheetRect | null; bandSurface: string | null;
  bandContent: [number, number] | null; keyline: [number, number];
  marker: SheetRect | null; grid: SheetRect | null;
  sheets: Array<SheetRect | null>; heads: Array<SheetRect | null>; ledgers: Array<SheetRect | null>;
};



export function sharedGateProblems(box: SharedGatesBox, paired: boolean): string[] {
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



/* The shell trail leads into content with no band line between them. Its box
   gap and its ink gap must both read the relationship token; the 44px target
   may not hide dead space below the text. `composition.spacing-relationship`. */
export const READ_LEADING = `(() => {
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



/* Header owns its inner rhythm: eyebrow, title, and lead sit one
   `--header-gap` apart, and no page or global heading rule adds margin to the
   title. `composition.spacing-relationship`. */
export const READ_HEADER_GAPS = `(() => {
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



/* State attributes are promises. This gate reads the attribute the DOM
   exposes, paints the same surface with and without it, and fails when the two
   poses are identical at rest or under the pointer. The hovered pass catches a
   state copied from hover; the resting pass catches a state that paints
   nothing. An icon-only delta does not count: the surface owner's own props
   and its `::before` marker are the evidence. */
export const STATE_CASES = [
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



/* The running head is a relation, not two independent sums. The rail sits on
   the chrome edge, the chip hangs from the line, and the panel opens from the
   chip. Each gap clears the proximity floor (2x the chip air); the panel also
   stays centred on the chip, floats clear of both inline edges, and rounds
   every corner. The predicate reads rendered boxes, so a fold, a pack, or a
   type change cannot move the relation without the law seeing it. */
export const headGapFailures = ({ spine, chip, panel, air = 0, radius, viewport = 0 }: HeadGapInput): string[] => {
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
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];


export const BLOCKING_IMPACT = ['serious', 'critical'];


export const THEMES = ['light', 'dark'] as const;



export async function auditRoute(): Promise<AuditReport> {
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
export const A11Y_EXCEPTIONS: Readonly<Record<string, string | undefined>> = Object.freeze({
  /* No shipped exception: a named carve-out needs a reason and stale entries fail. */
});



export function exceptionFor(pathName: string, theme: string, rule: string, node: string, used: Set<string>): string | null {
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



export type SplitNoteRect = { top: number; bottom: number; left: number; right: number };


export type SplitNotes = {
  reading: number;
  portrait: boolean;
  bands: Record<string, SplitNoteRect>;
  notes: Array<SplitNoteRect & { group: string }>;
  inspector: SplitNoteRect | null;
  canvas: SplitNoteRect | null;
  sticky: string;
};



export const READ_SPLIT_NOTES = `(() => {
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


/* Canary tests need an isolated page without paying for a second browser. */
export function sharedBrowser(): Browser {
  if (!browser) throw new Error('pages: browser missing');
  return browser;
}

/* Test files cannot assign an imported binding; this resets the page error
   log when a test navigates without the navigate() helper. */
export function resetErrors(): void {
  errors = [];
}

export function registerPagesHarness(): void {
  before(async () => {
    if (TARGET === 'dev') {
      vite = await createViteServer({
        configFile: path.join(ROOT, 'apps/web/vite.config.ts'),
        server: { port: 0, strictPort: false },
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
    browser = await launchChromium();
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
}
