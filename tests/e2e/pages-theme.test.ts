/* Page contracts: theme group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { activePage, errors, evaluate, luminance, navigate, registerPagesHarness, waitFor } from '../support/pages-harness.ts';
import type { BootProbe, IconPaintProbe, InkProbe } from '../support/pages-harness.ts';

registerPagesHarness();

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
