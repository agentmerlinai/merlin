/* The axis contract is the one place an agent reads a default or an example.
   A published value must be a valid input: a default that the engine rejects
   is worse than no default. The spec and the default map must name the same
   axis list, so a new axis cannot be added to one and forgotten in the other. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { AXIS_SPEC } from '../../packages/theme/axis-spec.ts';
import { DEFAULT_AXIS_INPUT } from '../../packages/theme/defaults.ts';
import { computeTheme } from '../../packages/theme/tokens.ts';

const keys = AXIS_SPEC.map((axis) => axis.key);
const defaults = DEFAULT_AXIS_INPUT as Record<string, unknown>;

test('axis contract: the spec and the default map read one list', () => {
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
  }
});
