import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRAND_MAX_BYTES,
  BRAND_STORAGE_KEY,
  BRAND_VAR_KEYS,
  BRAND_AXES,
  BRAND_VERSION,
  DEFAULT_BRAND,
  brandVars,
  packSelection,
  readBrand,
  resolveBrand,
  shouldPersist,
  toThemeConfig,
  writeBrand,
} from './brand.ts';
import type { BrandRead, BrandState } from './brand.ts';
import { resolveFonts } from './fonts.ts';
import { DEFAULT_AXIS_INPUT } from './defaults.ts';

/* The record is the only thing that survives a page, so these tests read and
   write it as a whole. Nothing here looks at a reader's internals. */

/* A rejected value must be visible, but it must not flood the runner. */
function capture<T>(run: () => T): { result: T; lines: string[] } {
  const original = console.warn;
  const lines: string[] = [];
  console.warn = (message) => lines.push(String(message));
  try {
    return { result: run(), lines };
  } finally {
    console.warn = original;
  }
}

function read(raw: string): BrandRead {
  const result = readBrand(raw);
  assert.ok(result, 'the record reads');
  return result;
}

/* One representative value per axis, in axis-spec order. */
const AXIS_VALUES: Partial<BrandState> = {
  primaryHue: 200,
  accentHue: 40,
  roleHues: { neutral: 210 },
  chroma: { primary: 0.4 },
  palette: { primary: { 500: '#2f5d8a' } },
  action: 'primary',
  families: { preset: 'plex', overrides: { heading: 'Newsreader' } },
  weights: { semibold: 650 },
  scale: { roles: { display: { size: '3rem', leading: '1', weight: 700 } } },
  iconKit: 'lucide',
  radius: 'sharp',
  sizing: { base: 4.5 },
  layout: { maxWidth: '1280px' },
  measure: { prose: '62ch' },
  elevation: { levels: { 4: { shadow: '0 6px 24px oklch(0 0 0 / .12)', shadowDark: '0 6px 24px oklch(0 0 0 / .45)' } } },
  states: { hover: 0.2 },
  semantic: { light: { '--surface-1': '#ffffff' } },
  components: { '--control-pad-md': '12px' },
  motion: { durations: { fast: '120ms' } },
};

test('brand: every axis survives a write and a read', () => {
  const state = { ...DEFAULT_BRAND, ...AXIS_VALUES };
  const parsed = read(writeBrand(state));
  assert.deepEqual(parsed.state, state);
  assert.equal(parsed.migrated, false);
  assert.equal(parsed.stale, false);
});

test('brand: the record reads in axis order, so a human can diff it', () => {
  const record = JSON.parse(writeBrand({ ...DEFAULT_BRAND, ...AXIS_VALUES })) as Record<string, unknown>;
  assert.deepEqual(Object.keys(record).slice(2, 2 + BRAND_AXES.length), Object.keys(AXIS_VALUES));
  assert.equal(record['v'], 6);
  assert.equal(BRAND_STORAGE_KEY, 'merlin-brand');
});

/* A rejected block falls back to the pack, and the pack falls back to the
   computed default: the painted theme equals an untouched brand. */
test('brand: every rejected axis leaves the theme at the default', () => {
  const defaultConfig = toThemeConfig(DEFAULT_BRAND);
  const rejected = {
    primaryHue: 400,
    accentHue: '90',
    chroma: { primary: 2 },
    weights: { regular: 50 },
    scale: { roles: { display: { size: 'huge', leading: '1' } } },
    iconKit: 'nope',
    radius: 'nope',
    sizing: { base: -1 },
    layout: { maxWidth: '1px; } body { display: none' },
    measure: { prose: '20vw' },
    elevation: { levels: { 1: { shadow: 'red; } body { display: none', shadowDark: '0 1px 2px oklch(0 0 0 / .2)' } } },
    states: { hover: 2 },
    semantic: { light: { '--surface-1': 'red; }' } },
    components: { '--nope': '1px' },
    motion: { durations: { fast: 'font: 12px' } },
  };
  const { lines } = capture(() => {
    for (const [axis, value] of Object.entries(rejected)) {
      const stored = { ...(JSON.parse(writeBrand(DEFAULT_BRAND)) as Record<string, unknown>), [axis]: value };
      const parsed = read(JSON.stringify(stored));
      assert.equal(parsed.migrated, true, axis);
      assert.deepEqual((toThemeConfig(parsed.state) as unknown as Record<string, unknown>)[axis], (defaultConfig as unknown as Record<string, unknown>)[axis], axis);
    }
  });
  assert.ok(lines.length >= Object.keys(rejected).length, 'each rejection warns');
});

test('brand: per-key drops keep their valid siblings', () => {
  const stored = {
    ...(JSON.parse(writeBrand(DEFAULT_BRAND)) as Record<string, unknown>),
    roleHues: { neutral: 210, primary: 'hot' },
    chroma: { primary: 0.4, neutral: 2, acident: 0.5 },
    palette: { primary: { 500: '#2f5d8a', 999: '#ffffff' }, nope: { 500: '#ffffff' } },
    families: { preset: 'plex', overrides: { heading: 'Geist', body: 'Nope' } },
  };
  const { result: parsed } = capture(() => read(JSON.stringify(stored)));
  assert.deepEqual(parsed.state.roleHues, { neutral: 210 });
  assert.deepEqual(parsed.state.chroma, { primary: 0.4 }, 'one bad fill drops only itself');
  assert.deepEqual(parsed.state.palette, { primary: { 500: '#2f5d8a' } });
  assert.deepEqual(parsed.state.families, { preset: 'plex', overrides: { heading: 'Geist' } });
  assert.equal(parsed.migrated, true);
  assert.equal(toThemeConfig(parsed.state).chroma.primary, 0.4, 'the kept fill still paints');
});

test('brand: an unknown version resets to the defaults and says so once', () => {
  const raw = JSON.stringify({ v: 5, pack: 'blueprint', primaryHue: 200, accentHue: 40, type: { preset: 'geist' } });
  const { result: parsed, lines } = capture(() => [read(raw), read(raw)]);
  assert.deepEqual(parsed[0]?.state, DEFAULT_BRAND);
  assert.equal(parsed[0].migrated, true);
  assert.equal(lines.length, 1, 'one warning per broken record, not per island');
  assert.match(lines[0] ?? '', /version-5/);
});

test('brand: an unreadable record is ignored, loudly', () => {
  const { result, lines } = capture(() => [readBrand('{'), readBrand('nope'), readBrand('[1]')]);
  assert.deepEqual(result, [null, null, null]);
  assert.equal(lines.length, 2, 'unparseable and non-object are distinct failures');
  assert.equal(readBrand(null), null);
  assert.equal(readBrand(''), null);
});

test('brand: stale derived vars are detected and rewritten on hydration', () => {
  const stored = JSON.parse(writeBrand(DEFAULT_BRAND)) as { vars: Record<string, string> };
  stored.vars['--font-body'] = "'Nope', monospace";
  const parsed = read(JSON.stringify(stored));
  assert.equal(parsed.stale, true);
  assert.equal(parsed.migrated, true);
});

test('brand: the boot layer carries every font and corner declaration', () => {
  const vars = brandVars(DEFAULT_BRAND);
  for (const key of BRAND_VAR_KEYS) assert.equal(typeof vars[key], 'string', key);
  assert.equal(typeof vars['--radius-dot'], 'string');
  assert.ok(BRAND_VAR_KEYS.includes('--radius-full'));
});

test('brand: a record above the cap is rejected, never truncated', () => {
  assert.equal(BRAND_MAX_BYTES, 65536);
  assert.throws(() => writeBrand(DEFAULT_BRAND, 'x'.repeat(BRAND_MAX_BYTES + 1)), /65536/);
});

test('brand: the store writes only while its own record is in storage', () => {
  assert.equal(shouldPersist(null, null), true);
  assert.equal(shouldPersist('own', 'own'), true);
  assert.equal(shouldPersist('another writer', 'own'), false);
});

/* A pack choice is a reset to the pack's own axes; inherited blocks stay with
   the pack, so the next pack is not pinned by the previous one. */
test('brand: a pack selection seeds its own axes and inherits the rest', () => {
  const state = packSelection('blueprint');
  assert.deepEqual(state, {
    pack: 'blueprint',
    primaryHue: 210,
    accentHue: 25,
    families: { preset: 'plex', overrides: { heading: 'Newsreader' } },
    iconKit: 'lucide',
    radius: 'sharp',
  });
  assert.equal(packSelection('nope').pack, 'merlin');
});

test('brand: omitted axes inherit the selected pack through storage and boot vars', () => {
  const input = { pack: 'blueprint', sizing: { base: null } };
  const parsed = read(writeBrand(input));
  assert.deepEqual(parsed.state, input);
  assert.equal(parsed.stale, false);
  const resolved = resolveBrand(parsed.state);
  const selected = resolveBrand(packSelection('blueprint'));
  for (const axis of ['primaryHue', 'accentHue', 'families', 'iconKit', 'radius']) {
    assert.deepEqual((resolved.config as unknown as Record<string, unknown>)[axis], (selected.config as unknown as Record<string, unknown>)[axis], axis);
  }
  assert.equal(resolved.provenance['primaryHue']?.source, 'pack');
  assert.deepEqual(brandVars(parsed.state), brandVars(packSelection('blueprint')));
  assert.equal(resolved.config.sizing.base, toThemeConfig(DEFAULT_BRAND).sizing.base);
  assert.equal(toThemeConfig(read(writeBrand({ ...input, primaryHue: 10 })).state).primaryHue, 10);
});

test('brand: partial families inherit the selected pack through storage', () => {
  for (const families of [{ overrides: { body: 'Geist' } }, { preset: null }, null]) {
    const input = { pack: 'blueprint', families };
    const parsed = read(writeBrand(input));
    assert.deepEqual(parsed.state, input);
    assert.equal(parsed.migrated, false);
    assert.deepEqual(resolveBrand(parsed.state).config, resolveBrand(input).config);
    assert.deepEqual(brandVars(parsed.state), brandVars(input));
  }
  const config = toThemeConfig(read(writeBrand({ pack: 'blueprint', families: { overrides: { body: 'Geist' } } })).state);
  assert.equal(config.families.preset, 'plex');
  assert.equal(resolveFonts(config.families).body, 'Geist');
});

test('brand: scalar resets survive storage and return to the computed floor', () => {
  const input = { pack: 'blueprint', primaryHue: null, accentHue: null, action: null, iconKit: null, radius: null };
  const parsed = read(writeBrand(input));
  assert.deepEqual(parsed.state, input);
  assert.equal(parsed.migrated, false);
  const resolved = resolveBrand(parsed.state);
  for (const key of Object.keys(input).filter((key) => key !== 'pack')) {
    assert.deepEqual((resolved.config as unknown as Record<string, unknown>)[key], (DEFAULT_AXIS_INPUT as unknown as Record<string, unknown>)[key]);
    assert.ok(resolved.resets.some((reset) => reset.path === key));
  }
});

test('brand: the config layers the pack under the reader override', () => {
  const config = toThemeConfig(packSelection('blueprint'));
  assert.equal(config.layout.maxWidth, '1280px');
  assert.equal(config.sizing.base, 4.5);
  assert.equal(resolveFonts(config.families).body, 'IBM Plex Sans');
  assert.equal(resolveFonts(config.families).heading, 'Newsreader');

  const tweaked = toThemeConfig({
    ...packSelection('blueprint'),
    palette: { primary: { 500: '#123456' } },
    sizing: { base: 5 },
  });
  assert.equal(tweaked.palette?.primary?.['500'], '#123456');
  assert.equal(tweaked.sizing.base, 5);
  assert.equal(tweaked.layout.maxWidth, '1280px', 'untouched pack axes survive');
});

/* A null leaf is the reset marker (`merge.ts`): the reader cleared one nested
   value and wants the layer below back. It must survive the record whole —
   dropping it would silently restore the pack value the reader just unpinned. */
/* A whole-block null is the reset marker too (`merge.ts`): the reader clears the
   block back to the computed floor. The shipped defect dropped it in the three
   hand-rolled readers, so `{ pack: 'chatgpt', chroma: null, action: 'accent' }`
   lost the reset, judged the record unusable, and overwrote it with defaults. */
test('brand: a whole-block null is the reset marker and survives the record', () => {
  const state = {
    ...DEFAULT_BRAND, chroma: null, roleHues: null, palette: null, semantic: null,
  };
  const { result: parsed, lines } = capture(() => read(writeBrand(state)));
  assert.equal(parsed.state.chroma, null);
  assert.equal(parsed.state.roleHues, null);
  assert.equal(parsed.state.palette, null);
  assert.equal(parsed.state.semantic, null);
  assert.equal(parsed.migrated, false);
  assert.equal(lines.length, 0);
  assert.equal(parsed.reset, undefined, 'and it paints');
});

test('brand: a whole-block reset keeps a record that would otherwise not paint', () => {
  const raw = JSON.stringify({ v: BRAND_VERSION, pack: 'chatgpt', chroma: null, action: 'accent' });
  const { result: parsed, lines } = capture(() => read(raw));
  assert.equal(parsed.state.chroma, null, 'the marker survives the read');
  assert.equal(parsed.reset, undefined, 'the floor fill is back, so the record paints');
  assert.equal(lines.length, 0, 'a valid marker warns about nothing');
  assert.doesNotThrow(() => resolveBrand(parsed.state));
  assert.equal(resolveBrand(parsed.state).config.chroma.accent, 0.95);
});

test('brand: a null leaf is the reset marker and survives the record', () => {
  const state = {
    ...DEFAULT_BRAND,
    roleHues: { neutral: null },
    chroma: { accent: null },
    palette: { primary: { 500: null } },
    weights: { semibold: null },
    scale: { roles: { display: { size: null, leading: '1', weight: null } } },
    sizing: { base: null },
    layout: { maxWidth: null, breakpoints: { md: null } },
    elevation: { levels: { 2: { shadowDark: null } } },
    states: { hover: null },
    semantic: { light: { '--surface-1': null } },
    components: { '--control-pad-md': null },
    motion: { durations: { fast: null } },
    families: { preset: 'plex', overrides: { heading: null } },
  };
  const { result: parsed, lines } = capture(() => read(writeBrand(state)));
  assert.deepEqual(parsed.state, state, 'every cleared leaf is still a null on read');
  assert.equal(parsed.migrated, false, 'a reset is a choice, not a broken value');
  assert.equal(lines.length, 0, 'the record says nothing because nothing was dropped');
  assert.equal(parsed.reset, undefined, 'and it paints');
});

/* The marker is read as "the floor here", never as a value of its own. */
test('brand: a reset resolves to the computed floor and leaves its siblings', () => {
  const pack = packSelection('blueprint');
  const config = toThemeConfig({ ...pack, layout: { maxWidth: null }, states: { hover: null } });
  assert.equal(config.layout.maxWidth, '1400px', 'the pack 1280px is unpinned');
  assert.equal(config.layout.gutter, '40px', 'the pack other layout keys survive');
  assert.equal(config.states.hover, 0.08);
  assert.equal(resolveBrand({ ...pack, states: { hover: 0.3 } }).resets.length, 0);
});

/* A record can be valid axis by axis and still have no sheet: the layers are
   only checked together when they resolve. Reading it whole is what keeps the
   pre-paint replay from handing back a brand that cannot paint. */
test('brand: a record that cannot paint resets whole and names the reason', () => {
  const raw = JSON.stringify({ v: BRAND_VERSION, pack: 'chatgpt', action: 'accent' });
  const { result: parsed, lines } = capture(() => read(raw));
  assert.deepEqual(parsed.state, DEFAULT_BRAND);
  assert.equal(parsed.migrated, true);
  assert.match(parsed.reset ?? '', /zero chroma and no declared CTA/);
  assert.match(lines[0] ?? '', /reset an unusable record/);
  assert.doesNotThrow(() => resolveBrand(parsed.state), 'the fallback always paints');
});

/* The invariant the store relies on to treat a write as one transaction. */
test('brand: every record that reads also resolves', () => {
  const records = [
    writeBrand(DEFAULT_BRAND),
    writeBrand({ ...DEFAULT_BRAND, pack: 'chatgpt' }),
    writeBrand({ ...DEFAULT_BRAND, ...AXIS_VALUES }),
    writeBrand({ ...DEFAULT_BRAND, pack: 'chatgpt', action: 'accent' }),
    writeBrand({ ...DEFAULT_BRAND, chroma: { accent: 0 } }),
    JSON.stringify({ v: 1, pack: 'paper' }),
    JSON.stringify({ v: BRAND_VERSION, pack: 'nope', chroma: { primary: 9 } }),
  ];
  for (const raw of records) {
    const { result } = capture(() => read(raw));
    assert.doesNotThrow(() => resolveBrand(result.state), raw.slice(0, 60));
  }
});

test('brand: resolveBrand hands back the sheet and the layer that won each leaf', () => {
  const state = { ...packSelection('blueprint'), sizing: { base: 5 } };
  const { config, css, provenance, resets } = resolveBrand(state);
  assert.equal(config.sizing.base, 5);
  assert.match(css, /--layout-max: 1280px;/, 'the pack value reaches the sheet');
  assert.equal(provenance['sizing.base']?.source, 'user');
  assert.equal(provenance['layout.maxWidth']?.source, 'pack');
  assert.equal(provenance['radius']?.source, 'user', 'a pack selection seeds the reader\'s own corners');
  assert.equal(provenance['scale.roles.display.size']?.source, 'pack');
  assert.deepEqual(resets, []);
});

test('brand: a pack may carry a custom corner scale and it survives a reload', () => {
  const state = {
    ...DEFAULT_BRAND,
    radius: { scale: { none: '0', sm: '1px', md: '2px', lg: '3px', xl: '4px', full: '6px' }, dot: '0' },
  };
  const parsed = read(writeBrand(state));
  assert.deepEqual(parsed.state.radius, state.radius);
  assert.equal(parsed.migrated, false);

  const forged = JSON.parse(writeBrand(state)) as { radius: unknown };
  forged.radius = { scale: { md: 'red; }' } };
  const { result } = capture(() => read(JSON.stringify(forged)));
  assert.equal(result.state.radius, 'soft');
  assert.equal(result.migrated, true);
});
