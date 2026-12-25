/* Interaction states as one multiplier per state. A component composites the
   matching ink over its own container with `color-mix`, so one value works on
   every surface and every hue — no per-role hover colour to keep in sync.

   A null leaf is the reset marker (`merge.ts`): a layer may clear one state back
   to the floor without dropping the block. */

import { assertBlock, assertResetKeys, splitResets, type Resets } from './merge.ts';

export type StateName = 'hover' | 'focus' | 'pressed' | 'selected' | 'disabled' | 'dim';
export type States = Record<StateName, number>;

export const DEFAULT_STATES: Readonly<States> = Object.freeze({
  hover: 0.08,
  focus: 0.12,
  pressed: 0.12,
  selected: 0.12,
  disabled: 0.4,
  /* Opacity of diagram context outside the hovered/focused relation. It is a
     context dim, not a disabled control, so it keeps its own value. */
  dim: 0.35,
});

export const STATE_KEYS: StateName[] = Object.keys(DEFAULT_STATES) as StateName[];

function isStateName(key: string): key is StateName {
  return (STATE_KEYS as string[]).includes(key);
}

export function resolveStates(overrides: Resets<Partial<States>> = {}): States {
  assertBlock('states', overrides);
  const { concrete, reset } = splitResets(overrides);
  assertResetKeys('states', 'key', STATE_KEYS, reset);
  const states: Record<string, unknown> = { ...DEFAULT_STATES, ...concrete };
  for (const [key, value] of Object.entries(states)) {
    if (!isStateName(key)) throw new Error(`states: unknown key "${key}"`);
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`states.${key}: expected a number 0–1`);
    }
  }
  return states as States;
}

export function stateVars(states: States): Record<string, string> {
  return Object.fromEntries(Object.entries(states).map(([key, value]) => [`--state-${key}`, String(value)]));
}
