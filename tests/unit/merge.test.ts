/* The layer contract. `merge.js` owns what a `null` leaf means, and every
   resolver reads the same marker. These gates fail when the two disagree, when
   a reset leaves provenance behind that names a lost layer, or when a reset
   hides a typo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertBlock, assertResetKeys, merge, mergeLayers, splitResets,
} from '../../packages/theme/merge.ts';
import type { Merged } from '../../packages/theme/merge.ts';

type Floor = {
  radius: string;
  chroma: { primary: number; accent: number };
  scale: { roles: { body: { size: string; leading: string } } };
  palette: Record<string, Record<string, string>>;
  steps: number[];
};

/* Layer input carries the reset marker and the shape replacements the merge
   accepts; the resolved config drops every marker. */
type Layered = {
  radius?: string | { control: string } | null;
  chroma?: { primary?: number | null; accent?: number | null } | null;
  scale?: { roles?: { body?: { size?: string | null; leading?: string | null } | null } | null } | string | null;
  palette?: Record<string, Record<string, string | null>> | null;
  steps?: number[] | null;
};

const FLOOR: Floor = {
  radius: 'soft',
  chroma: { primary: 0.65, accent: 0.95 },
  scale: { roles: { body: { size: '1rem', leading: '1.6' } } },
  palette: {},
  steps: [0, 1, 2],
};

const layers = (...configs: Layered[]): Merged<Floor> => {
  const merged = mergeLayers<Layered>([
    { source: 'computed', config: FLOOR },
    { source: 'config', config: configs[0] ?? {} },
    { source: 'user', config: configs[1] ?? {} },
  ]);
  return { ...merged, config: merged.config as Floor };
};

test('merge: a null leaf resets the config value to the computed floor', () => {
  const { config, provenance, resets } = layers(
    { chroma: { primary: 0.1 }, radius: 'sharp' },
    { chroma: { primary: null }, radius: null }
  );
  assert.equal(config.chroma.primary, 0.65, 'the floor answers, not the config');
  assert.equal(config.radius, 'soft');
  assert.equal(config.chroma.accent, 0.95, 'the reset is per leaf, the sibling stays');
  assert.equal(provenance['chroma.primary'].source, 'computed');
  assert.equal(provenance['chroma.accent'].source, 'computed');
  assert.deepEqual(resets, [{ path: 'chroma.primary', source: 'user' }, { path: 'radius', source: 'user' }]);
});

test('merge: a sibling the config still owns keeps its provenance after a reset', () => {
  const { provenance } = layers({ chroma: { primary: 0.1, accent: 0.2 } }, { chroma: { primary: null } });
  assert.equal(provenance['chroma.primary'].source, 'computed');
  assert.equal(provenance['chroma.accent'].source, 'config');
});

/* A reset that replaces a whole subtree changes the owner of every leaf below
   it. Stale entries would name a layer the value no longer reads. */
test('merge: a subtree reset re-seeds provenance for every leaf below it', () => {
  const { config, provenance } = layers({ scale: { roles: { body: { size: '2rem', leading: '1.1' } } } }, { scale: null });
  assert.deepEqual(config.scale.roles.body, { size: '1rem', leading: '1.6' }, 'the whole block is the floor again');
  assert.equal(provenance['scale.roles.body.size'].source, 'computed');
  assert.equal(provenance['scale.roles.body.leading'].source, 'computed');
});

/* The floor states no palette, so resetting one step un-states it. A provenance
   entry for a leaf the config does not carry is a lie. */
test('merge: a reset with nothing under it removes the leaf and its provenance', () => {
  const { config, provenance } = layers({ palette: { primary: { 500: '#111111', 600: '#222222' } } }, { palette: { primary: { 500: null } } });
  assert.deepEqual(Object.keys(config.palette.primary), ['600']);
  assert.equal('palette.primary.500' in provenance, false, 'no provenance for a leaf that is gone');
  assert.equal(provenance['palette.primary.600'].source, 'config');
});

test('merge: arrays replace whole, and a null array resets to the floor', () => {
  const { config } = layers({ steps: [9] }, { steps: null });
  assert.deepEqual(config.steps, [0, 1, 2]);
  const replaced = layers({ steps: [3, 4] }, {});
  assert.deepEqual(replaced.config.steps, [3, 4], 'a later array never merges element-wise');
});

test('merge: the reset list only names leaves a layer cleared', () => {
  const { resets } = layers({ radius: 'sharp' }, { chroma: { accent: null }, steps: [1] });
  assert.deepEqual(resets, [{ path: 'chroma.accent', source: 'user' }]);
});

test('merge: the convenience merge takes its floor from the layer below', () => {
  assert.deepEqual(merge({ a: { b: 1, c: 2 } }, { a: { b: null } }), { a: { b: 1, c: 2 } },
    'the accumulated map is the floor, so a null restores the value under it');
  assert.deepEqual(merge({ a: { c: 2 } }, { a: { b: null } }), { a: { c: 2 } },
    'with nothing under a null the leaf stays gone');
});

/* A shape replacement is not a partial override: a subtree that becomes a leaf
   (or the reverse) drops the provenance of the old shape, which would otherwise
   name a layer for a value the resolved config no longer carries. */
test('merge: replacing a subtree with a leaf drops the leaves below it', () => {
  const { config, provenance } = layers(
    { scale: { roles: { body: { size: '2rem', leading: '1.1' } } } },
    { scale: 'flat' }
  );
  assert.equal(config.scale, 'flat');
  assert.deepEqual(Object.keys(provenance).filter((key) => key.startsWith('scale')), ['scale']);
  assert.equal(provenance.scale.source, 'user');
});

test('merge: replacing a leaf with a subtree drops the old leaf entry', () => {
  const { config, provenance } = layers({ radius: 'sharp' }, { radius: { control: 'full' } });
  assert.deepEqual(config.radius, { control: 'full' });
  assert.equal('radius' in provenance, false, 'the leaf entry is gone');
  assert.equal(provenance['radius.control'].source, 'user');
});

test('resets: splitResets keeps concrete values and lists cleared keys', () => {
  assert.deepEqual(splitResets({ a: 1, b: null, c: undefined }), { concrete: { a: 1, c: undefined }, reset: ['b'] });
  assert.deepEqual(splitResets(undefined), { concrete: {}, reset: [] });
  assert.deepEqual(splitResets(null), { concrete: {}, reset: [] });
});

test('resets: a reset must name a key the block knows, list or predicate', () => {
  assert.throws(() => assertResetKeys('chroma', 'role', ['primary'], ['acident']),
    /chroma: unknown role "acident"/);
  assert.doesNotThrow(() => assertResetKeys('scale', 'role', (key) => key.length > 2, ['lede']));
  assert.throws(() => assertResetKeys('scale', 'role', (key) => key.length > 2, ['xl']),
    /scale: unknown role "xl"/);
});

test('resets: a block is a map, absent, or cleared', () => {
  for (const ok of [undefined, null, {}]) assert.doesNotThrow(() => assertBlock('states', ok));
  for (const bad of ['soft', 4, ['a']]) {
    assert.throws(() => assertBlock('states', bad), /states: an object is required/);
  }
});
