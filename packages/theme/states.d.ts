import type { Resets } from './tokens';

export type StateName = 'hover' | 'focus' | 'pressed' | 'disabled';
export type States = Record<StateName, number>;

export const DEFAULT_STATES: Readonly<States>;
export const STATE_KEYS: StateName[];

/* A leaf may carry the reset marker (`merge.js`), so one state clears back to
   the floor without dropping the block. */
export function resolveStates(overrides?: Resets<Partial<States>>): States;
export function stateVars(states: States): Record<string, string>;
