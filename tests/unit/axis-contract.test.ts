/* The axis contract is the one place an agent reads a default or an example.
   A published value must be a valid input: a default that the engine rejects
   is worse than no default. These gates also keep the axis list single-source:
   the spec, the pack boundary, and the stored brand read the same keys. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { AXIS_SPEC } from '../../packages/theme/axis-spec.ts';
import { DEFAULT_AXIS_INPUT } from '../../packages/theme/defaults.ts';
import { PACK_AXES, resolvePackConfig } from '../../packages/theme/pack.ts';
import { BRAND_AXES } from '../../packages/theme/brand.ts';
import { getThemePack } from '../../packages/theme/packs/index.ts';
import { computeTheme } from '../../packages/theme/tokens.ts';

const keys = AXIS_SPEC.map((axis) => axis.key);
const defaults = DEFAULT_AXIS_INPUT as Record<string, unknown>;

test('axis contract: the spec, the pack, and the brand read one list', () => {
  assert.deepEqual(keys, PACK_AXES, 'the pack boundary mirrors the spec');
  assert.deepEqual(keys, BRAND_AXES, 'the stored brand mirrors the spec');
  assert.deepEqual([...keys].sort(), Object.keys(DEFAULT_AXIS_INPUT).sort(),
    'the default map covers every axis and no more');
});

test('axis contract: every published default is the one input floor', () => {
  for (const axis of AXIS_SPEC) {
    assert.deepEqual(axis.default, defaults[axis.key], `${axis.key}: default drift`);
  }
});

/* The regression: `families` published resolved faces and `motion` published
   the `instant` contract list, so copying either into a config threw. */
test('axis contract: every default and example resolves', () => {
  for (const axis of AXIS_SPEC) {
    assert.doesNotThrow(() => computeTheme({ [axis.key]: axis.default }), `${axis.key}: default`);
    const example = JSON.parse(axis.example);
    assert.doesNotThrow(() => computeTheme(example), `${axis.key}: example`);
    assert.doesNotThrow(
      () => resolvePackConfig(getThemePack('merlin'), example),
      `${axis.key}: example through the pack boundary`,
    );
  }
});
