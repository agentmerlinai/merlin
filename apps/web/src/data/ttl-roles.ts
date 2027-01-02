/* Per-role cache-write choices from the tuned targets. Both the prose cases
   and the interactive TTL panel read here so every role bill and mixed total
   comes from one cached run per choice mask. */

import { profileById, tierById } from './batch-catalog.ts';
import {
  ROLE_KEYS, TUNED_TARGETS, runPolicy, validateTargets,
  type RoleKey, type RoleTargets, type ScenarioTotals,
} from './claude-code-scenario.ts';

export type TtlChoice = '5m' | '1h';
export type TtlRoleState = Readonly<Record<RoleKey, TtlChoice>>;

const ttlOf = (target: RoleTargets[RoleKey]): TtlChoice => {
  const write = target.cache_write;
  if (write !== '5m' && write !== '1h') {
    throw new Error(`Tuned role target must declare 5m or 1h cache write, got ${String(write)}`);
  }
  return write;
};

export const TUNED_TTL_STATE: TtlRoleState = {
  main: ttlOf(TUNED_TARGETS.main),
  explore: ttlOf(TUNED_TARGETS.explore),
  general: ttlOf(TUNED_TARGETS.general),
  batch: ttlOf(TUNED_TARGETS.batch),
};

export const ALL_FIVE_MIN_TTL_STATE: TtlRoleState = { main: '5m', explore: '5m', general: '5m', batch: '5m' };
export const ALL_ONE_HOUR_TTL_STATE: TtlRoleState = { main: '1h', explore: '1h', general: '1h', batch: '1h' };

export const ttlTargets = (state: TtlRoleState): RoleTargets => ({
  main: { ...TUNED_TARGETS.main, cache_write: state.main },
  explore: { ...TUNED_TARGETS.explore, cache_write: state.explore },
  general: { ...TUNED_TARGETS.general, cache_write: state.general },
  batch: { ...TUNED_TARGETS.batch, cache_write: state.batch },
});

const runCache = new Map<string, ScenarioTotals>();
const maskOf = (state: TtlRoleState): string => ROLE_KEYS.map(role => state[role]).join(',');

export const ttlRun = (state: TtlRoleState): ScenarioTotals => {
  const key = maskOf(state);
  const cached = runCache.get(key);
  if (cached) return cached;
  const targets = ttlTargets(state);
  validateTargets(targets);
  const run = runPolicy(targets);
  runCache.set(key, run);
  return run;
};

const flip = (choice: TtlChoice): TtlChoice => (choice === '5m' ? '1h' : '5m');

export const ALL_TTL_STATES: readonly TtlRoleState[] = ROLE_KEYS.reduce<TtlRoleState[]>(
  (states, role) => states.flatMap(state => [state, { ...state, [role]: flip(state[role]) }]),
  [ALL_FIVE_MIN_TTL_STATE],
);

export const roleTtlSeconds = (role: RoleKey, choice: TtlChoice): number => {
  const target = { ...TUNED_TARGETS[role], cache_write: choice };
  const profile = profileById(target.profile);
  const write = tierById(profile, target.tier).cache.writes.find(item => item.id === choice);
  if (!write) throw new Error(`Missing cache write ${choice} on ${target.profile}/${target.tier}`);
  return write.ttlSeconds;
};
