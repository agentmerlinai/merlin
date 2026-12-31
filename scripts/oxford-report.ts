import { matrix, slices, sourceOf, type Observation, type Slice } from './oxford-replay.ts';
import type { Bill, Bills } from './oxford-session.ts';

export const bootstrap = {
  method: 'paired session percentile, stratified by slice; reselect fixed arm per draw, priors held fixed',
  draws: 999, seed: 20261231,
};
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: number[]) => sum(values) / values.length;
const percent = (cost: number, live: number) => 100 * (1 - cost / live);
const totals = (bills: Bill[]) => {
  const usd = sum(bills.map(b => b.usd));
  const hitRate = sum(bills.map(b => b.read)) / sum(bills.map(b => b.input));
  return { usd, hitRate, wallHours: mean(bills.map(b => b.wallHours)) };
};

type Metrics = { savingPct: number; hitRate: number; wallHours: number; usd?: number };
type Arms = Record<string, Metrics>;
const summarize = (rows: Bills[]): Arms => {
  const live = sum(rows.map(r => r['live-default'].usd));
  return Object.fromEntries(Object.keys(rows[0]).map(name => {
    const arm = totals(rows.map(row => row[name]));
    return [name, { ...arm, savingPct: percent(arm.usd, live) }];
  }));
};
const macro = (arms: Arms[]): Arms => Object.fromEntries(Object.keys(arms[0]).map(name => {
  const bySlice = arms.map(arm => arm[name]);
  return [name, {
    savingPct: mean(bySlice.map(a => a.savingPct)), hitRate: mean(bySlice.map(a => a.hitRate)),
    wallHours: mean(bySlice.map(a => a.wallHours)),
  }];
}));

/* One draw indexes all arms together. Reuse slice draws for equal-weight and pooled estimates. */
const sample = (rows: number[][], next: () => number) => {
  const usd = new Array<number>(rows[0].length).fill(0);
  for (let n = 0; n < rows.length; n++) {
    const row = rows[Math.floor(next() * rows.length)];
    for (let i = 0; i < usd.length; i++) usd[i] += row[i];
  }
  return usd;
};
const combine = (vectors: number[][]) => vectors[0].map((_, i) => sum(vectors.map(v => v[i])));
const savings = (usd: number[]) => usd.map(value => percent(value, usd[0]));
const deficit = (pct: number[]) => Math.max(...pct.slice(0, -1)) - pct[pct.length - 1];
const interval = (draws: number[]) => {
  draws.sort((a, b) => a - b);
  return [0.025, 0.975].map(q => draws[Math.round((draws.length - 1) * q)]);
};
const intervals = (groups: Bills[][]) => {
  const fixed = Object.keys(groups[0][0]).filter(name => name !== 'oxford' && name !== 'live-default');
  const names = ['live-default', ...fixed, 'oxford'];
  const usd = groups.map(group => group.map(row => names.map(name => row[name].usd)));
  const draws = Array.from({ length: groups.length + 2 }, (): number[] => []);
  let state = bootstrap.seed;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let n = 0; n < bootstrap.draws; n++) {
    const sampled = usd.map(group => sample(group, next));
    const pct = sampled.map(savings);
    pct.forEach((rates, i) => draws[i].push(deficit(rates)));
    draws[groups.length].push(deficit(combine(pct)) / groups.length);
    draws[groups.length + 1].push(deficit(savings(combine(sampled))));
  }
  return draws.map(interval);
};

const comparison = (arms: Arms, deficit95: number[]) => {
  const fixed = Object.keys(arms).filter(name => name !== 'oxford');
  const strongest = fixed.reduce((a, b) => arms[b].savingPct > arms[a].savingPct ? b : a);
  return { arms, strongest, deficitPp: arms[strongest].savingPct - arms.oxford.savingPct, deficit95 };
};
const sliceIds = Object.keys(slices) as Slice[];
const split = (rows: Observation[], cell: number) => {
  const strata = sliceIds.map(slice => rows.filter(r => r.slice === slice));
  if (strata.some(group => !group.length)) throw new Error('Every slice needs both development and test sessions');
  const bySlice = strata.map(group => group.map(row => row.cells[cell].bills));
  const ci = intervals(bySlice);
  const arms = bySlice.map(summarize);
  const metrics = [...arms, macro(arms), summarize(bySlice.flat())];
  return metrics.map((a, i) => {
    const group = strata[i] ?? rows;
    const warmPings = sum(group.map(r => r.cells[cell].warmPings));
    const warmCostUsd = sum(group.map(r => r.cells[cell].warmCostUsd));
    return { turns: sum(group.map(r => r.turns)), sessions: group.length, warmPings, warmCostUsd, ...comparison(a, ci[i]) };
  });
};
export const report = (rows: Observation[]) => matrix.flatMap(({ scenario, profile }, cell) => {
  const all = split(rows, cell);
  const train = split(rows.filter(r => r.train), cell);
  const test = split(rows.filter(r => !r.train), cell);
  return [...sliceIds, 'macro', 'pooled'].map((slice, i) => ({
    scenario, profileId: profile.id, slice, ...(i < sliceIds.length ? { source: sourceOf(sliceIds[i]) } : {}),
    all: all[i], train: train[i], test: test[i],
  }));
});
