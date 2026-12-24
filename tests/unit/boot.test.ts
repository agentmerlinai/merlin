import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOT_SCRIPT } from '../../apps/web/src/theme-boot.ts';
import { BRAND_VERSION } from '../../packages/theme/brand.ts';
import { FONT_VAR_KEYS } from '../../packages/theme/fonts.ts';
import { generateCSS } from '../../packages/theme/tokens.ts';

type StyleNode = { id: string; textContent: string };
type StoredBrand = {
  v: number;
  pack?: string;
  primaryHue?: number;
  accentHue?: number;
  families?: { preset: string };
  iconKit?: string;
  radius?: string;
  vars?: Record<string, string>;
  css?: string;
};
type BootRun = {
  calls: Map<string, string>;
  attrs: Map<string, string>;
  styles: StyleNode[];
};

/* The boot script reads a known slice of the browser globals. Object.defineProperty
   installs only that slice; a plain assignment would demand a full Window. */
const setGlobal = (name: string, value: unknown): void => {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
};
const clearGlobal = (name: string): void => {
  Reflect.deleteProperty(globalThis, name);
};

function runBoot(vars: Record<string, string>, storedTheme = 'auto', brand?: StoredBrand): BootRun {
  const calls = new Map<string, string>();
  const attrs = new Map<string, string>();
  const stored: StoredBrand = brand ?? { v: BRAND_VERSION, primaryHue: 200, accentHue: 90, families: { preset: 'geist' }, vars };
  const store = new Map<string, string>([
    ['merlin-brand', JSON.stringify(stored)],
    ['merlin-theme', storedTheme],
  ]);
  const styles: StyleNode[] = [];
  const root = {
    style: { setProperty: (key: string, value: string): void => { calls.set(key, value); } },
    setAttribute: (key: string, value: string): void => { attrs.set(key, value); },
    appendChild: (node: StyleNode): void => { styles.push(node); },
  };
  setGlobal('window', { matchMedia: () => ({ matches: false }) });
  setGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null });
  setGlobal('document', {
    documentElement: root,
    head: { appendChild: (node: StyleNode): void => { styles.push(node); } },
    createElement: (tag: string) => ({ tag, id: '', textContent: '' }),
  });
  try {
    new Function(BOOT_SCRIPT)();
  } finally {
    clearGlobal('window');
    clearGlobal('localStorage');
    clearGlobal('document');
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
  const calls = new Map<string, string>();
  const store = new Map<string, string>([['merlin-brand', '280,90'], ['merlin-theme', 'auto']]);
  const root = { style: { setProperty: (key: string, value: string): void => { calls.set(key, value); } }, setAttribute: () => {} };
  setGlobal('window', { matchMedia: () => ({ matches: false }) });
  setGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null });
  setGlobal('document', { documentElement: root });
  try {
    new Function(BOOT_SCRIPT)();
  } finally {
    clearGlobal('window');
    clearGlobal('localStorage');
    clearGlobal('document');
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
  const brand = (css: string): StoredBrand => ({ v: BRAND_VERSION, primaryHue: 200, accentHue: 90, families: { preset: 'geist' }, vars, css });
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
  /* The TS runner minifies whitespace, so the gate is matched with spacing. */
  assert.match(BOOT_SCRIPT, /record\.v\s*!==\s*BRAND_VERSION/, 'the gate reads the injected version');
  assert.equal(BOOT_SCRIPT.includes('record.v >= 4'), false, 'no obsolete version branch');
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
