/* Interactive reachability and exposed-state probes, run during the law sweep
   at the two endpoint viewports so one load feeds the law and both probes.
   WHY no registrar here: the sweep owns the traversal; these helpers only read
   the loaded route and return failures keyed by route and viewport. */
import type { CDPSession, Page } from 'playwright';
import { routes } from '../../apps/web/routes.ts';
import { INTERACTIVE_SELECTOR, interaction } from './interaction.ts';
import { STATE_CASES, activePage, asCdp, browserSession, delay } from './pages-harness.ts';

export const INTERACTIVE_WIDTHS = [390, 1440] as const;
export type LawViewport = { width: number; height: number };
export const isInteractiveViewport = (viewport: LawViewport): boolean =>
  INTERACTIVE_WIDTHS.some((width) => width === viewport.width);

export type LawTools = {
  page: Page;
  session: CDPSession;
  ui: ReturnType<typeof interaction>;
  settle: () => Promise<void>;
  escape: () => Promise<void>;
};

export async function createLawTools(): Promise<LawTools> {
  const page = activePage();
  const session = await browserSession();
  const ui = interaction({ cdp: asCdp(session), evaluate: (expression) => page.evaluate(expression) });
  const settle = async (): Promise<void> => {
    await page.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  };
  const escape = async (): Promise<void> => {
    await session.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  };
  return { page, session, ui, settle, escape };
}

const POPOVER_IDS = `(() => {
  const ids = new Set();
  for (const el of document.querySelectorAll('[popovertarget]')) {
    if (el.getAttribute('popovertargetaction') === 'hide') continue;
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    const id = el.getAttribute('popovertarget');
    if (id) ids.add(id);
  }
  return [...ids];
})()`;

const DETAILS_MARK = `(() => {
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
})()`;

const CLEAR_REACH = `[...document.querySelectorAll('[data-reach]')].forEach((el) => { delete el.dataset.reach; })`;

const detailScope = (i: number): string =>
  `[data-reach="${i}"] a[href], [data-reach="${i}"] button, [data-reach="${i}"] input, [data-reach="${i}"] select, [data-reach="${i}"] textarea, [data-reach="${i}"] summary, [data-reach="${i}"] [role="button"], [data-reach="${i}"] [role="link"], [data-reach="${i}"] [tabindex]:not([tabindex="-1"])`;

const popoverScope = (id: string): string =>
  `[id="${id}"] a[href], [id="${id}"] button, [id="${id}"] input, [id="${id}"] select, [id="${id}"] textarea, [id="${id}"] summary, [id="${id}"] [role="button"], [id="${id}"] [role="link"], [id="${id}"] [tabindex]:not([tabindex="-1"])`;

async function collectOpenFailures(tools: LawTools, scope: string, prefix: string, failures: string[]): Promise<void> {
  const open = await tools.ui.probeAll(scope);
  for (const failure of open.failures) {
    failures.push(`${prefix} ${failure.label} "${failure.text}" ${JSON.stringify(failure.failures)}`);
  }
}

async function probePopover(tools: LawTools, at: string, id: string, failures: string[]): Promise<void> {
  const trigger = `[popovertarget="${id}"]:not([popovertargetaction="hide"])`;
  const hit = await tools.ui.probe(trigger);
  if (!hit.ok) {
    failures.push(`${at}: ${trigger} is not reachable (${JSON.stringify(hit.failures)})`);
    return;
  }
  await tools.ui.realClick(trigger);
  await tools.settle();
  const opened = await tools.page.evaluate(`document.getElementById(${JSON.stringify(id)})?.matches(':popover-open') === true`);
  if (!opened) {
    failures.push(`${at}: ${trigger} did not open`);
    return;
  }
  await collectOpenFailures(tools, popoverScope(id), `${at}: open ${id}`, failures);
  await tools.escape();
  await tools.page.waitForFunction(`!document.getElementById(${JSON.stringify(id)}).matches(':popover-open')`, null, { timeout: 3000 });
}

async function probePopovers(tools: LawTools, at: string, failures: string[]): Promise<void> {
  const popovers = await tools.page.evaluate<string[]>(POPOVER_IDS);
  for (const id of popovers) await probePopover(tools, at, id, failures);
}

async function probeDetail(tools: LawTools, at: string, i: number, failures: string[]): Promise<void> {
  const summary = `[data-reach="${i}"] > summary`;
  const hit = await tools.ui.probe(summary);
  if (hit.skipped === 'hidden') return;
  if (!hit.ok) {
    failures.push(`${at}: ${summary} is not reachable (${JSON.stringify(hit.failures)})`);
    return;
  }
  await tools.ui.realClick(summary);
  await tools.settle();
  const opened = await tools.page.evaluate(`document.querySelector('[data-reach="${i}"]')?.open === true`);
  if (!opened) {
    failures.push(`${at}: ${summary} did not open`);
    return;
  }
  await collectOpenFailures(tools, detailScope(i), `${at}: details`, failures);
  await tools.page.evaluate(`(() => { const d = document.querySelector('[data-reach="${i}"]'); if (d) d.open = false; })()`);
  await tools.settle();
}

async function probeDetails(tools: LawTools, at: string, failures: string[]): Promise<void> {
  const details = await tools.page.evaluate<number[]>(DETAILS_MARK);
  for (const i of details) await probeDetail(tools, at, i, failures);
  await tools.page.evaluate(CLEAR_REACH);
}

export async function probeInteractive(route: typeof routes[number], viewport: LawViewport, tools: LawTools): Promise<string[]> {
  const failures: string[] = [];
  const at = `${route.id} ${viewport.width}x${viewport.height}`;
  const rest = await tools.ui.probeAll(INTERACTIVE_SELECTOR);
  for (const failure of rest.failures) {
    failures.push(`${at}: ${failure.label} "${failure.text}" ${JSON.stringify(failure.failures)}`);
  }
  await probePopovers(tools, at, failures);
  await probeDetails(tools, at, failures);
  return failures;
}

async function settleDocumentState(tools: LawTools): Promise<void> {
  for (let tries = 0; tries < 40; tries += 1) {
    const stable = await tools.page.evaluate(`(async () => {
      const key = () => [...document.querySelectorAll('.docs-tree a[aria-current]')]
        .map((el) => el.getAttribute('aria-current')).join(',');
      const first = key();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return key() === first;
    })()`);
    if (stable) break;
    await delay(25);
  }
}

type StateCase = (typeof STATE_CASES)[number];

function stateDelta(tools: LawTools, stateCase: StateCase, target: string, onValue: string | null) {
  if (stateCase.kind === 'open') return tools.ui.openDelta(target, 0);
  if (stateCase.kind === 'checked') return tools.ui.checkedDelta(target, 0);
  return tools.ui.attributeDelta(target, 0, stateCase.attribute, onValue);
}

const isSilent = (pose: { on: unknown; off: unknown } | null): boolean =>
  pose !== null && JSON.stringify(pose.on) === JSON.stringify(pose.off);

async function probeStateElement(
  tools: LawTools,
  stateCase: StateCase,
  i: number,
  at: string,
  label: string,
  failures: string[],
): Promise<void> {
  const target = `[data-law-state="${i}"]`;
  await tools.session.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none' });
  await tools.settle();
  const settled = await tools.ui.describe(target, 0);
  if (!settled?.visible) return;
  const onValue = stateCase.attribute === 'aria-current' ? settled.attrs.current : stateCase.onValue;
  if (onValue == null) return;
  const read = () => stateDelta(tools, stateCase, target, onValue);
  const rest = await read();
  let hovered = null;
  try {
    await tools.ui.hover(target, 0);
    await tools.settle();
    hovered = await read();
  } catch {
    /* A disabled or covered control may not accept hover; the resting delta is
       the one it can prove. */
  }
  if (isSilent(rest) || (hovered && isSilent(hovered))) {
    failures.push(`${at}: ${label} exposes ${stateCase.attribute} with no surface delta`);
  }
  await tools.session.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none' });
}

async function probeStateCase(tools: LawTools, stateCase: StateCase, at: string, failures: string[]): Promise<void> {
  const total = await tools.ui.count(stateCase.selector);
  await tools.page.evaluate((selector) => {
    [...document.querySelectorAll(selector)].forEach((el, index) => el.setAttribute('data-law-state', String(index)));
  }, stateCase.selector);
  for (let i = 0; i < total; i += 1) {
    const info = await tools.ui.describe(`[data-law-state="${i}"]`, 0);
    if (!info?.visible) continue;
    await probeStateElement(tools, stateCase, i, at, info.label, failures);
  }
  await tools.page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-law-state]')) el.removeAttribute('data-law-state');
  });
}

export async function probeExposedState(route: typeof routes[number], viewport: LawViewport, tools: LawTools): Promise<string[]> {
  const failures: string[] = [];
  const at = `${route.id} ${viewport.width}x${viewport.height}`;
  await settleDocumentState(tools);
  for (const stateCase of STATE_CASES) await probeStateCase(tools, stateCase, at, failures);
  return failures;
}
