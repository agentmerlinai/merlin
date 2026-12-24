/* DTCG 2025.10 is an interchange format, not a second engine. These gates
   prove the export is conformant: colors are objects, dimensions and durations
   are `{ value, unit }`, numbers are numbers, and light/dark are separate
   documents. The import refuses a broken alias graph instead of painting it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromDtcg, inferType, toDtcg, toDtcgDark } from '../../packages/theme/dtcg.ts';
import type { DtcgToken } from '../../packages/theme/dtcg.ts';
import { DEFAULT_TYPE, resolveFonts } from '../../packages/theme/fonts.ts';
import { computeTheme } from '../../packages/theme/tokens.ts';

const theme = computeTheme();
const light = toDtcg(theme) as Doc;
const dark = toDtcgDark(theme) as Doc;

/* The published document type is one level deep; the tests read nested groups,
   so they model the recursive tree that the writer emits. */
interface Doc {
  [key: string]: DtcgToken | Doc;
}

const at = (doc: Doc, ...path: string[]): DtcgToken => {
  let node: DtcgToken | Doc = doc;
  for (const key of path) {
    if ('$value' in node) throw new Error(`dtcg: ${path.join('.')} descends into a token`);
    const child: DtcgToken | Doc = (node as Doc)[key];
    if (child === undefined) throw new Error(`dtcg: ${path.join('.')} is missing "${key}"`);
    node = child;
  }
  if (!('$value' in node)) throw new Error(`dtcg: ${path.join('.')} is a group`);
  return node as DtcgToken;
};

function tokensIn(document: Record<string, unknown>): Array<[string, DtcgToken]> {
  const tokens: Array<[string, DtcgToken]> = [];
  const walk = (node: Record<string, unknown>, path: string): void => {
    if (Object.hasOwn(node, '$value')) {
      tokens.push([path, node as DtcgToken]);
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (!key.startsWith('$')) walk(child as Record<string, unknown>, path ? `${path}.${key}` : key);
    }
  };
  walk(document, '');
  return tokens;
}

test('dtcg: the document declares the 2025.10 schema', () => {
  assert.equal(light.$schema, 'https://www.designtokens.org/schemas/2025.10/format.json');
  assert.equal(dark.$schema, light.$schema);
  assert.match(String(light.$description), /light theme/);
  assert.match(String(dark.$description), /dark theme/);
});

test('dtcg: every token carries a spec-shaped type and value', () => {
  for (const [path, token] of tokensIn(light)) {
    if (typeof token.$value === 'string' && /^\{.+\}$/.test(token.$value)) continue;
    if (token.$type === 'color') {
      const value = token.$value as { colorSpace?: unknown; components?: unknown };
      assert.equal(typeof value, 'object', path);
      assert.equal(typeof value.colorSpace, 'string', path);
      assert.ok(Array.isArray(value.components), path);
    } else if (token.$type === 'duration' || token.$type === 'dimension') {
      const value = token.$value as { value?: unknown; unit?: unknown };
      assert.equal(typeof value, 'object', path);
      assert.equal(typeof value.value, 'number', path);
      assert.equal(typeof value.unit, 'string', path);
    } else if (token.$type === 'number') {
      assert.equal(typeof token.$value, 'number', path);
    } else if (token.$type === 'fontFamily') {
      assert.ok(Array.isArray(token.$value), path);
    } else {
      assert.equal(typeof token.$value, 'string', path);
    }
  }
});

test('dtcg: specific token families use their own type', () => {
  const primary = at(light, 'color', 'primary-600');
  assert.equal(primary.$type, 'color');
  assert.equal((primary.$value as { hex: string }).hex, theme.primitives['--color-primary-600']);
  assert.equal(at(light, 'radius', 'md').$type, 'dimension');
  assert.deepEqual(at(light, 'radius', 'md').$value, { value: 8, unit: 'px' });
  assert.equal(at(light, 'motion', 'fast').$type, 'duration');
  assert.deepEqual(at(light, 'motion', 'fast').$value, { value: 150, unit: 'ms' });
  assert.equal(at(light, 'state', 'hover').$type, 'number');
  assert.equal(at(light, 'state', 'hover').$value, 0.08);
  assert.equal(at(light, 'font', 'body').$type, 'fontFamily');
  const body = at(light, 'font', 'body').$value;
  assert.ok(Array.isArray(body) && body.includes(resolveFonts(DEFAULT_TYPE).body),
    'the default body face leads the exported stack');
  assert.equal(at(light, 'space', '4').$type, 'string', 'calc() stays a string expression');
});

test('dtcg: the exact CSS variable survives in $extensions', () => {
  assert.equal(at(light, 'color', 'primary-600').$extensions?.['dev.merlin'].cssVar, '--color-primary-600');
  assert.equal(at(light, 'surface', '1').$extensions?.['dev.merlin'].cssVar, '--surface-1');
});

test('dtcg: a semantic token that equals a primitive becomes an alias', () => {
  assert.equal(at(light, 'surface', '1').$value, '{color.neutral-50}');
  assert.equal(at(light, 'color', 'primary').$value, '{color.primary-cta-light}');
});

test('dtcg: light and dark are separate documents', () => {
  assert.notEqual(at(light, 'surface', '1').$value, at(dark, 'surface', '1').$value);
  assert.notEqual(at(light, 'text', 'primary').$value, at(dark, 'text', 'primary').$value);
  assert.equal(at(dark, 'surface', '1').$value, '{color.neutral-900}');
});

test('dtcg: an explicit override is a literal with its own cssValue', () => {
  const document = toDtcg(theme, { '--color-primary': '#123456', '--radius-md': '0px' }) as Doc;
  assert.equal(at(document, 'color', 'primary').$type, 'color');
  assert.equal((at(document, 'color', 'primary').$value as { hex: string }).hex, '#123456');
  assert.equal((at(document, 'radius', 'md').$value as { unit: string }).unit, 'px');
  assert.equal((at(document, 'radius', 'md').$value as { value: number }).value, 0);
});

test('dtcg: the document round-trips to the computed values', () => {
  const documents: Array<[string, Doc]> = [['light', light], ['dark', dark]];
  for (const [mode, document] of documents) {
    const tokens = fromDtcg(document);
    const semantic = mode === 'light' ? theme.semanticLight : theme.semanticDark;
    for (const [name, value] of Object.entries(theme.primitives)) {
      if (name in tokens) assert.equal(tokens[name], value, `${mode} ${name}`);
    }
    for (const [name, value] of Object.entries(semantic)) {
      assert.equal(tokens[name], value, `${mode} ${name}`);
    }
  }
});

test('dtcg: import reads the spec shapes, not only the Merlin export', () => {
  const document = {
    color: { red: { $type: 'color', $value: { colorSpace: 'srgb', components: [1, 0, 0] } } },
    space: { one: { $type: 'dimension', $value: { value: 4, unit: 'px' } } },
    motion: { fast: { $type: 'duration', $value: { value: 120, unit: 'ms' } } },
    state: { hover: { $type: 'number', $value: 0.1 } },
  };
  const tokens = fromDtcg(document);
  assert.equal(tokens['--color-red'], '#ff0000');
  assert.equal(tokens['--space-one'], '4px');
  assert.equal(tokens['--motion-fast'], '120ms');
  assert.equal(tokens['--state-hover'], '0.1');
});

test('dtcg: imported colors retain alpha with hex, components, and aliases', () => {
  const color = (value: unknown): DtcgToken => ({ $type: 'color', $value: value });
  const tokens = fromDtcg({ color: {
    hex: color({ colorSpace: 'srgb', components: [1, 0, 0], hex: '#ff0000', alpha: 0.5 }),
    rgb: color({ colorSpace: 'srgb', components: [1, 0, 0], alpha: 0 }),
    oklch: color({ colorSpace: 'oklch', components: [0.5, 0, 0], alpha: 0.25 }),
    alias: color('{color.hex}'),
  } });
  assert.equal(tokens['--color-hex'], 'rgb(from #ff0000 r g b / 0.5)');
  assert.equal(tokens['--color-rgb'], 'rgb(from #ff0000 r g b / 0)');
  assert.match(tokens['--color-oklch'], /^rgb\(from #[0-9a-f]{6} r g b \/ 0\.25\)$/);
  assert.equal(tokens['--color-alias'], tokens['--color-hex']);
  assert.throws(() => fromDtcg({ color: color({ colorSpace: 'srgb', components: [1, 0, 0], alpha: 2 }) }), /alpha/);
});

test('dtcg: an alias cycle or a missing target throws', () => {
  const cycle = {
    a: {
      one: { $type: 'color', $value: '{a.two}' },
      two: { $type: 'color', $value: '{a.one}' },
    },
  };
  assert.throws(() => fromDtcg(cycle), /alias cycle/);
  const self = { a: { one: { $type: 'color', $value: '{a.one}' } } };
  assert.throws(() => fromDtcg(self), /alias cycle/);
  const missing = { a: { one: { $type: 'color', $value: '{b.nope}' } } };
  assert.throws(() => fromDtcg(missing), /not found/);
});

test('dtcg: a malformed document or value throws', () => {
  assert.throws(() => fromDtcg(null), /document object/);
  assert.throws(() => fromDtcg([]), /document object/);
  assert.throws(() => fromDtcg({ a: { one: { $value: { colorSpace: 'nope', components: [] } } } }), /unsupported/);
});

test('dtcg: type inference follows the value, not the token name', () => {
  assert.equal(inferType('#abc'), 'color');
  assert.equal(inferType('oklch(0.6 0.2 280)'), 'color');
  assert.equal(inferType('16px'), 'dimension');
  assert.equal(inferType('80ms'), 'duration');
  assert.equal(inferType('1.25'), 'number');
  assert.equal(inferType("'Geist', system-ui, sans-serif"), 'fontFamily');
  assert.equal(inferType('calc(4px * var(--density, 1))'), 'string');
});
