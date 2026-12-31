import { matrix, type Slice } from '../oxford-replay.ts';
import { sliceIds } from './routing-input.ts';
import type { Result } from './routing-worker.ts';

export type Observation = { slice: Slice; turns: number; cells: Result[][] };
type Entry = Result & { turns: number };
type Arm = { usd?: number; savingPct: number; hitRate: number; wallHours: number };
type Arms = Record<string, Arm>;
const sum = (values: number[]) => values.reduce((total, x) => total + x, 0);
const mean = (values: number[]) => sum(values) / values.length;

const summarize = (rows: Entry[]) => {
  const spend = (name: string) => sum(rows.map(row => row.bills[name].usd));
  const live = spend('live-default');
  const arms: Arms = Object.fromEntries(Object.keys(rows[0].bills).map(name => {
    const bills = rows.map(r => r.bills[name]);
    const usd = spend(name);
    const hitRate = sum(bills.map(b => b.read)) / sum(bills.map(b => b.input));
    const wallHours = mean(bills.map(b => b.wallHours));
    return [name, { usd, savingPct: 100 * (1 - usd / live), hitRate, wallHours }];
  }));
  // Use the same Live denominator for paired deltas even if a sensitivity reprices Live.
  const deltaUsd = spend('oxford') - sum(rows.map(r => r.baseUsd));
  const deltaPp = 100 * deltaUsd / sum(rows.map(r => r.baseLiveUsd));
  const turns = sum(rows.map(r => r.turns)), changed = sum(rows.map(r => r.changed));
  return { arms, deltaUsd, deltaPp, turns, changed, sessions: rows.length, disagreementPct: 100 * changed / turns };
};

const macro = (groups: ReturnType<typeof summarize>[]) => {
  const arms: Arms = Object.fromEntries(Object.keys(groups[0].arms).map(name => {
    const arms = groups.map(g => g.arms[name]);
    return [name, { savingPct: mean(arms.map(a => a.savingPct)), hitRate: mean(arms.map(a => a.hitRate)),
      wallHours: mean(arms.map(a => a.wallHours)) }];
  }));
  return { arms, deltaPp: mean(groups.map(g => g.deltaPp)), disagreementPct: mean(groups.map(g => g.disagreementPct)),
    turns: sum(groups.map(g => g.turns)), changed: sum(groups.map(g => g.changed)), sessions: sum(groups.map(g => g.sessions)) };
};

const compare = (metrics: ReturnType<typeof macro>) => {
  const { arms } = metrics;
  const fixed = Object.keys(arms).filter(name => name !== 'oxford');
  const strongest = fixed.reduce((a, b) => arms[b].savingPct > arms[a].savingPct ? b : a);
  return { ...metrics, strongest, deficitPp: arms[strongest].savingPct - arms.oxford.savingPct };
};

export const report = (observations: Observation[]) => {
  const strata = sliceIds.map(slice => observations.filter(o => o.slice === slice));
  const timing: { scenario: string; profileId: string; variant: string; workerMs: number; usPerDecision: number }[] = [];
  const rows = matrix.flatMap(({ profile, scenario }, i) => observations[0].cells[i].flatMap(({ name }, j) => {
    const cell = { scenario, profileId: profile.id, variant: name };
    const groups = strata.map(group => group.map(o => ({ ...o.cells[i][j], turns: o.turns })));
    const results = groups.map(summarize);
    const pooled = summarize(groups.flat());
    const workerMs = sum(groups.flat().map(r => r.elapsedMs));
    timing.push({ ...cell, workerMs, usPerDecision: workerMs * 1000 / pooled.turns });
    return [...results, macro(results), pooled].map((metrics, k) => ({ ...cell,
      slice: [...sliceIds, 'macro', 'pooled'][k], ...compare(metrics) }));
  }));
  return { rows, timing };
};
