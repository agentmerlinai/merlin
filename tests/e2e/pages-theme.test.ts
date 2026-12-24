/* Page contracts: theme group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BRAND, writeBrand, toThemeConfig } from '../../packages/theme/brand.ts';
import type { BrandState } from '../../packages/theme/brand.ts';
import { computeTheme } from '../../packages/theme/tokens.ts';
import { RAIL_SHAPES, activePage, baseUrl, errors, evaluate, luminance, navigate, registerPagesHarness, resetErrors, setViewport, waitFor, waitForStyles } from '../support/pages-harness.ts';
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
    resetErrors();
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
