import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BRAND_FAMILY,
  CODE_ROLES,
  DEFAULT_TYPE,
  FONT_FAMILIES,
  FONT_ROLES,
  FONT_VAR_KEYS,
  TYPE_PRESETS,
  allFamilies,
  fontVars,
  presetFamilies,
  resolveCode,
  resolveFonts,
} from './fonts.ts';
import { TEXT_STYLE_KEYS, TYPE_POSTURES } from './typography.ts';
import { createHash } from 'node:crypto';
import { LABEL_FACES, LABEL_FONT_HASH } from './label-metrics.ts';
import { computeTheme } from './tokens.ts';

type SchemaNode = { enum?: Array<string | null>; properties?: Record<string, SchemaNode> };

const root = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(root, 'fonts.css'), 'utf8');
const semantic = fs.readFileSync(path.join(root, 'semantic.css'), 'utf8');
const schema = JSON.parse(fs.readFileSync(path.join(root, 'schema.json'), 'utf8')) as SchemaNode;

test('fonts: every preset names every role with a registered family', () => {
  for (const [key, preset] of Object.entries(TYPE_PRESETS)) {
    assert.deepEqual(Object.keys(preset.fonts).sort(), [...FONT_ROLES].sort(), `${key}: roles`);
    assert.deepEqual(Object.keys(preset.code).sort(), [...CODE_ROLES].sort(), `${key}: code roles`);
    for (const family of [...Object.values(preset.fonts), ...Object.values(preset.code)]) {
      assert.ok(FONT_FAMILIES[family], `${key}: unknown family ${family}`);
    }
  }
});

/* The preload reads this set. It must cover every preset and list each family
   once, or a face can stay unloaded until the reader switches to it. */
test('fonts: the preload set covers every preset family exactly once', () => {
  /* Brand is always on screen, so its face preloads beside the presets. */
  const expected = new Set([BRAND_FAMILY, ...Object.values(TYPE_PRESETS).flatMap((preset) => [
    ...Object.values(preset.fonts), ...Object.values(preset.code),
  ])]);
  const all = allFamilies();
  assert.equal(new Set(all).size, all.length, 'each family appears once');
  assert.deepEqual([...all].sort(), [...expected].sort(), 'every preset family is covered');
  for (const key of Object.keys(TYPE_PRESETS)) {
    for (const family of presetFamilies(key)) assert.ok(expected.has(family), `${key}: ${family}`);
  }
});

test('fonts: every family carries a fallback stack with a generic tail', () => {
  for (const [family, face] of Object.entries(FONT_FAMILIES)) {
    assert.match(face.stack, new RegExp(`^'${family.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}',`), family);
    assert.match(face.stack, /(sans-serif|serif|monospace)$/, `${family}: generic tail`);
    assert.ok(face.weights[0] < face.weights[1], `${family}: variable range`);
    assert.equal(face.license, 'OFL-1.1', family);
  }
});

test('fonts: every preset names a known posture', () => {
  for (const [key, preset] of Object.entries(TYPE_PRESETS)) {
    assert.ok(Object.hasOwn(TYPE_POSTURES, preset.posture), `${key}: unknown posture ${preset.posture}`);
  }
});

test('fonts: the default preset resolves registered faces including mono code', () => {
  const preset = Object.entries(TYPE_PRESETS).find(([key]) => key === DEFAULT_TYPE.preset)?.[1];
  assert.ok(preset, 'the default preset is registered');
  assert.deepEqual(resolveFonts(DEFAULT_TYPE), preset.fonts);
  assert.deepEqual(resolveCode(DEFAULT_TYPE), preset.code);
  assert.ok(Object.values(preset.code).some((family) => FONT_FAMILIES[family]?.category === 'mono'),
    'the default code roles include a mono face');
});

test('fonts: the CSS surface names every composite text style', () => {
  for (const style of TEXT_STYLE_KEYS) {
    assert.ok(FONT_VAR_KEYS.includes(`--text-${style}`), `--text-${style} is not cleared by the brand`);
    assert.ok(FONT_VAR_KEYS.includes(`--text-${style}-tracking`), `--text-${style}-tracking is not cleared by the brand`);
  }
});

test('fonts: a preset keeps code on one face', () => {
  for (const key of Object.keys(TYPE_PRESETS)) {
    const selection = { preset: key, overrides: {} };
    const code = resolveCode(selection);
    assert.deepEqual(new Set(Object.values(code)), new Set([resolveFonts(selection).code]), key);
  }
});

test('fonts: an unknown family or preset fails loudly', () => {
  assert.throws(() => resolveFonts({ preset: 'nope', overrides: {} }), /Unknown type preset/);
  assert.throws(() => resolveFonts({ preset: 'source', overrides: { body: 'Nope' } }), /Unknown font family/);
});

test('fonts: the CSS layer declares exactly the registered families and files exist', () => {
  const declared = new Set([...css.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1] ?? ''));
  assert.deepEqual([...declared].sort(), Object.keys(FONT_FAMILIES).sort());
  for (const [, file] of css.matchAll(/url\('([^']+)'\)/g)) {
    assert.ok(fs.existsSync(path.join(root, file ?? '')), `missing ${file}`);
  }
});

test('fonts: every bundled file has provenance and a license', () => {
  const sources = JSON.parse(
    fs.readFileSync(path.join(root, 'fonts/sources.json'), 'utf8'),
  ) as { fonts: Array<{ file: string; license: string; sha256: string }> };
  const files = new Set(sources.fonts.map((entry) => entry.file));
  for (const name of fs.readdirSync(path.join(root, 'fonts'))) {
    if (!name.endsWith('.woff2')) continue;
    assert.ok(files.has(name), `${name}: missing provenance`);
  }
  for (const entry of sources.fonts) {
    assert.ok(fs.existsSync(path.join(root, 'fonts', entry.license)), `${entry.file}: missing license`);
    assert.match(entry.sha256, /^[0-9a-f]{64}$/, `${entry.file}: sha256`);
  }
});

/* The schema lists the reset marker beside every choice (`null` clears the
   leaf), so the gate reads the stated names and asserts the marker is there. */
test('fonts: the schema lists exactly the registered families', () => {
  const families = Object.keys(FONT_FAMILIES).sort();
  const named = (node: SchemaNode) => (node.enum ?? []).filter((name): name is string => name !== null).sort();
  const axis = schema['properties']?.['families']?.['properties'];
  const preset = axis?.['preset'];
  const overrides = axis?.['overrides'];
  assert.ok(preset && overrides?.['properties'], 'the families axis is declared');
  assert.deepEqual(named(preset), Object.keys(TYPE_PRESETS).sort(), 'preset choices');
  assert.ok((preset.enum ?? []).includes(null), 'a preset may be cleared');
  for (const role of FONT_ROLES) {
    const override: SchemaNode | undefined = overrides['properties'][role];
    assert.ok(override, `overrides.${role}: declared`);
    assert.deepEqual(named(override), families, `overrides.${role}`);
    assert.ok((override.enum ?? []).includes(null), `overrides.${role}: a face may be cleared`);
  }
});

test('fonts: generated defaults match the static semantic CSS', () => {
  const vars = fontVars(resolveFonts(DEFAULT_TYPE), resolveCode(DEFAULT_TYPE));
  assert.deepEqual(Object.keys(vars).sort(), [...FONT_VAR_KEYS].sort(), 'the var list and the writer agree');
  for (const [key, value] of Object.entries(vars)) {
    const line = semantic.match(new RegExp(`^\\s*${key}: (.+);$`, 'm'));
    assert.ok(line, `${key}: missing from semantic.css`);
    assert.equal(line[1] ?? '', value, `${key}: static CSS drifted; run npm run generate`);
  }
});

test('theme: a face change reaches the primitives', () => {
  const theme = computeTheme({ families: { preset: 'source', overrides: { heading: 'Source Sans 3' } } });
  assert.match(theme.primitives['--font-body'] ?? '', /^'Source Sans 3',/);
  assert.match(theme.primitives['--font-heading'] ?? '', /^'Source Sans 3',/);
  assert.doesNotMatch(theme.primitives['--font-body'] ?? '', /, monospace$/, 'the body is not the mono preset');
  assert.match(theme.primitives['--font-code-keyword'] ?? '', /^'Source Code Pro',/);
  assert.equal(theme.primitives['--font-tracking-display'], '-0.03em', 'a sans heading keeps its tight tracking');
});

test('theme: a serif heading loosens display tracking', () => {
  const theme = computeTheme({ families: { preset: 'source' } });
  assert.match(theme.primitives['--font-heading'] ?? '', /^'Source Serif 4',/);
  const serif = parseFloat(theme.primitives['--font-tracking-display'] ?? '');
  const sans = parseFloat(computeTheme({ families: { preset: 'source', overrides: { heading: 'Source Sans 3' } } }).primitives['--font-tracking-display'] ?? '');
  assert.ok(serif > sans, `the serif is looser (${serif} vs ${sans})`);
  assert.equal(theme.primitives['--font-tracking-heading'], theme.primitives['--font-tracking-display'],
    'display, title, and heading share the heading optics');
});

test('theme: the brand face does not follow the heading preset', () => {
  const brand = new RegExp(`^'${BRAND_FAMILY}',`);
  const themed = computeTheme({ families: { preset: 'source', overrides: { heading: 'Source Sans 3' } } });
  assert.match(themed.primitives['--font-heading'] ?? '', /^'Source Sans 3',/);
  assert.match(themed.primitives['--font-brand'] ?? '', brand);
  assert.match(computeTheme().primitives['--font-brand'] ?? '', brand);
});

/* The generated label table is a cache of the vendored fonts; the hash is
   the guard against silent drift (merged from label-metrics.test.ts). */
test('label metrics: the table matches the vendored fonts', () => {
  const fontHash = (): string => {
    const names = fs.readdirSync(path.join(root, 'fonts'))
      .filter((name) => name.endsWith('.woff2') && !name.includes('Italic'))
      .sort();
    const digest = createHash('sha256');
    for (const name of names) {
      digest.update(name);
      digest.update(fs.readFileSync(path.join(root, 'fonts', name)));
    }
    return digest.digest('hex');
  };
  assert.equal(LABEL_FONT_HASH, fontHash(), 'run `npm run label:metrics`');
  assert.ok(LABEL_FACES.length > 0, 'at least one face is measured');
  assert.ok(LABEL_FACES.some((face) => face.face === 'Source Sans 3'), 'the default body face is present');
});
