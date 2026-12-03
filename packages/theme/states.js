/* Interaction states as one multiplier per state. A component composites the
   matching ink over its own container with `color-mix`, so one value works on
   every surface and every hue — no per-role hover colour to keep in sync.

   A null leaf is the reset marker (`merge.js`): a layer may clear one state back
   to the floor without dropping the block. */

import { assertBlock, assertResetKeys, splitResets } from './merge.js';

export const DEFAULT_STATES = Object.freeze({
  hover: 0.08,
  focus: 0.12,
  pressed: 0.12,
  disabled: 0.4,
});

export const STATE_KEYS = Object.keys(DEFAULT_STATES);

export function resolveStates(overrides = {}) {
  assertBlock('states', overrides);
  const { concrete, reset } = splitResets(overrides);
  assertResetKeys('states', 'key', STATE_KEYS, reset);
  const states = { ...DEFAULT_STATES, ...concrete };
  for (const [key, value] of Object.entries(states)) {
    if (!STATE_KEYS.includes(key)) throw new Error(`states: unknown key "${key}"`);
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`states.${key}: expected a number 0–1`);
    }
  }
  return states;
}

export function stateVars(states) {
  return Object.fromEntries(Object.entries(states).map(([key, value]) => [`--state-${key}`, String(value)]));
}
