/* Interactive reachability and exposed-state laws, split by viewport.
   WHY a separate file from pages-harness.ts: the harness owns the shared
   server/browser lifecycle, while these two laws own long per-viewport
   traversals. Keeping them apart leaves the harness lifecycle-only and gives
   each law one registrar that a thin per-viewport test file can call. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { routes } from '../../apps/web/routes.ts';
import { INTERACTIVE_SELECTOR, interaction } from './interaction.ts';
import { STATE_CASES, asCdp, baseUrl, delay, evaluate, sharedBrowser } from './pages-harness.ts';

export function registerInteractiveLaw(viewport: { width: number; height: number }): void {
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
    const viewports = [viewport];
    /* A fresh page keeps top-layer pointer state from one route out of the next;
       the law reads real hit-test geometry at both breakpoint ends. */
    const browser = await sharedBrowser();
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
      await page.context().close();
    }
    assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
  });
}

export function registerExposedStateLaw(viewport: { width: number; height: number }): void {
  test('law: every exposed state paints a distinct surface', async () => {
    const failures = [];
    const viewports = [viewport];
    /* A fresh page keeps long-lived state reads out of the shared harness. */
    const browser = await sharedBrowser();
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
      await page.context().close();
    }
    assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
  });
}
