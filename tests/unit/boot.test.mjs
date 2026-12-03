import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOT_SCRIPT } from '../../apps/web/src/theme-boot.js';
import { BRAND_VERSION } from '../../packages/theme/brand.js';
import { FONT_VAR_KEYS } from '../../packages/theme/fonts.js';
import { generateCSS } from '../../packages/theme/tokens.js';

function runBoot(vars, storedTheme = 'auto', brand) {
  const calls = new Map();
  const attrs = new Map();
  const stored = brand ?? { v: BRAND_VERSION, primaryHue: 200, accentHue: 90, families: { preset: 'geist' }, vars };
  const store = new Map([
    ['merlin-brand', JSON.stringify(stored)],
    ['merlin-theme', storedTheme],
  ]);
  const styles = [];
  const root = {
    style: { setProperty: (key, value) => calls.set(key, value) },
    setAttribute: (key, value) => attrs.set(key, value),
    appendChild: (node) => styles.push(node),
  };
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null };
  globalThis.document = {
    documentElement: root,
    head: { appendChild: (node) => styles.push(node) },
    createElement: (tag) => ({ tag, id: '', textContent: '' }),
  };
  try {
    new Function(BOOT_SCRIPT)();
  } finally {
    delete globalThis.window;
    delete globalThis.localStorage;
    delete globalThis.document;
  }
  return { calls, attrs, styles };
}

test('boot: stored font declarations paint before the sheet runs', () => {
  const vars = Object.fromEntries(FONT_VAR_KEYS.map((key) => [key, "'Geist', system-ui, sans-serif"]));
  const { calls, attrs } = runBoot(vars);
  assert.equal(calls.size, FONT_VAR_KEYS.length, 'every role paints inline');
  assert.equal(calls.get('--font-body'), "'Geist', system-ui, sans-serif");
  assert.equal(attrs.get('data-theme'), 'light');
  assert.equal(attrs.get('data-theme-pref'), 'auto');
  assert.equal(attrs.get('data-brand'), 'merlin', 'a record without a pack falls back to the default');
});

test('boot: a value that could break out of the declaration is ignored', () => {
  const vars = Object.fromEntries(FONT_VAR_KEYS.map((key) => [key, "'Geist', system-ui, sans-serif"]));
  vars['--font-body'] = "x; } body { display: none";
  vars['--font-evil'] = "'Nope'";
  const { calls } = runBoot(vars);
  assert.equal(calls.has('--font-body'), false, 'the unsafe value is dropped');
  assert.equal(calls.has('--font-evil'), false, 'an unknown key is dropped');
  assert.equal(calls.size, FONT_VAR_KEYS.length - 1, 'the safe declarations still paint');
});

test('boot: a legacy hue-only value paints no face', () => {
  const calls = new Map();
  const store = new Map([['merlin-brand', '280,90'], ['merlin-theme', 'auto']]);
  const root = { style: { setProperty: (key, value) => calls.set(key, value) }, setAttribute: () => {} };
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null };
  globalThis.document = { documentElement: root };
  try {
    new Function(BOOT_SCRIPT)();
  } finally {
    delete globalThis.window;
    delete globalThis.localStorage;
    delete globalThis.document;
  }
  assert.equal(calls.size, 0);
});

test('boot: a percentage marker shape paints before the sheet', () => {
  const vars = Object.fromEntries(FONT_VAR_KEYS.map((key) => [key, "'Geist', system-ui, sans-serif"]));
  vars['--radius-dot'] = '25%';
  const { calls } = runBoot(vars);
  assert.equal(calls.get('--radius-dot'), '25%');
});

test('boot: a stored corner derives the marker shape', () => {
  const vars = Object.fromEntries(FONT_VAR_KEYS.map((key) => [key, "'Geist', system-ui, sans-serif"]));
  const brand = { v: BRAND_VERSION, primaryHue: 200, accentHue: 90, families: { preset: 'geist' }, radius: 'sharp', vars };
  assert.equal(runBoot(vars, 'auto', brand).calls.get('--radius-dot'), '0');
  assert.equal(runBoot(vars, 'auto', { ...brand, radius: 'nope' }).calls.has('--radius-dot'), false,
    'an unknown stored corner paints no shape');
});

test('boot: a current store names its pack and kit before the sheet runs', () => {
  const vars = Object.fromEntries(FONT_VAR_KEYS.map((key) => [key, "'IBM Plex Sans', sans-serif"]));
  const brand = {
    v: BRAND_VERSION,
    pack: 'blueprint',
    primaryHue: 210,
    accentHue: 25,
    families: { preset: 'plex' },
    iconKit: 'lucide',
    radius: 'sharp',
    vars,
  };
  const { attrs } = runBoot(vars, 'auto', brand);
  assert.equal(attrs.get('data-brand'), 'blueprint');
  assert.equal(attrs.get('data-icon-kit'), 'lucide');
  assert.equal(runBoot(vars, 'auto', { ...brand, pack: 'nope' }).attrs.get('data-brand'), 'merlin',
    'an unknown stored pack falls back to the default');
});

/* A non-default pack must paint its own palette and scale on the first frame.
   The stored sheet is the only way: replaying font and corner vars cannot move
   a CTA fill. */
test('boot: a current store paints the stored sheet before hydration', () => {
  const vars = Object.fromEntries(FONT_VAR_KEYS.map((key) => [key, "'IBM Plex Sans', sans-serif"]));
  const css = generateCSS({ primaryHue: 210, accentHue: 25 });
  const brand = {
    v: BRAND_VERSION,
    pack: 'blueprint',
    primaryHue: 210,
    accentHue: 25,
    families: { preset: 'plex' },
    iconKit: 'lucide',
    radius: 'sharp',
    vars,
    css,
  };
  const { styles, calls, attrs } = runBoot(vars, 'auto', brand);
  assert.equal(styles.length, 1, 'one style node');
  assert.equal(styles[0].id, 'merlin-brand-boot');
  assert.equal(styles[0].textContent, css, 'the exact generated sheet');
  assert.equal(calls.size, 0, 'no inline override beats the sheet');
  assert.equal(attrs.get('data-brand'), 'blueprint');
});

test('boot: a sheet that closes the style node or reaches the network is ignored', () => {
  const vars = Object.fromEntries(FONT_VAR_KEYS.map((key) => [key, "'Geist', sans-serif"]));
  const brand = (css) => ({ v: BRAND_VERSION, primaryHue: 200, accentHue: 90, families: { preset: 'geist' }, vars, css });
  const css = generateCSS();
  for (const bad of [
    css.replace('@layer tokens.primitives', '@import "https://x.test/a.css"; @layer tokens.primitives'),
    `${css}</style><script>alert(1)</script>`,
    'body { color: red }',
  ]) {
    const { styles, calls } = runBoot(vars, 'auto', brand(bad));
    assert.equal(styles.length, 0, 'no style node for a rejected sheet');
    assert.ok(calls.size > 0, 'the allowlisted vars still paint');
  }
});

test('boot: the serialized script carries the engine version, not a hardcoded copy', () => {
  assert.ok(BOOT_SCRIPT.includes(`var BRAND_VERSION=${JSON.stringify(BRAND_VERSION)}`), 'version is injected');
  assert.match(BOOT_SCRIPT, /data\.v !== BRAND_VERSION/, 'the gate reads the injected version');
  assert.equal(BOOT_SCRIPT.includes('data.v >= 4'), false, 'no obsolete version branch');
});

test('boot: a current-version record first-paints vars, pack, and kit', () => {
  const vars = Object.fromEntries(FONT_VAR_KEYS.map((key) => [key, "'Geist', sans-serif"]));
  const brand = { v: BRAND_VERSION, pack: 'blueprint', iconKit: 'lucide', radius: 'sharp', vars };
  const { calls, attrs, styles } = runBoot(vars, 'auto', brand);
  assert.equal(calls.size, FONT_VAR_KEYS.length + 1, 'vars plus the derived marker shape');
  assert.equal(attrs.get('data-brand'), 'blueprint');
  assert.equal(attrs.get('data-icon-kit'), 'lucide');
  assert.equal(styles.length, 0, 'vars-only record paints no sheet');
});

test('boot: any other version paints nothing', () => {
  const vars = Object.fromEntries(FONT_VAR_KEYS.map((key) => [key, "'Geist', sans-serif"]));
  for (const v of [BRAND_VERSION - 1, BRAND_VERSION + 1, 4]) {
    const brand = { v, pack: 'blueprint', iconKit: 'lucide', radius: 'sharp', vars, css: generateCSS() };
    const { calls, attrs, styles } = runBoot(vars, 'auto', brand);
    assert.equal(calls.size, 0, `v${v}: no inline paint`);
    assert.equal(styles.length, 0, `v${v}: no sheet paint`);
    assert.equal(attrs.has('data-brand'), false, `v${v}: no pack paint`);
  }
});
