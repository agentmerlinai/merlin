/* Publication joins generated reports. It never runs another simulation
   or averages the winning arm from each slice into an unattainable policy. */
import shipped from '../../data/oxford-results/b4.json';
import warmed from '../../data/oxford-results/b5.json';
import sensitivity from '../../data/oxford-results/sensitivity.json';
import approximation from '../../data/oxford-results/approximation.json';
import development from '../../data/oxford-results/development.json';
import { profileById } from '../../data/batch-catalog.ts';
import { WIRE_SLICE_LABELS, WIRE_SLICE_ORDER } from './wire-slices.ts';

export const benchmark = shipped.metadata;
export const profileIds = Object.keys(benchmark.fixed);
const queues: Record<string, number> = benchmark.queues;
type Cell = { profileId: string; scenario: string };
type ReportRow = typeof shipped.rows[number];
type Split = ReportRow['test'];
type Arm = Split['arms']['oxford'];
export const required = <T>(value: T | undefined, name: string): T => {
  if (value === undefined) throw new Error(`Missing Oxford data: ${name}`);
  return value;
};
const sameCell = (a: Cell, b: Cell) => a.profileId === b.profileId && a.scenario === b.scenario;
const select = <T extends Cell & { slice: string }>(rows: T[], cell: Cell, slice: string): T =>
  required(rows.find(r => sameCell(r, cell) && r.slice === slice), `${cell.profileId}/${cell.scenario}/${slice}`);

const fixedName = (name: string, profileId: string) => {
  const [route, tail, head] = name.split('-');
  const tier = required(profileById(profileId).tiers.find(t => t.id === route), name);
  const write = tail === 'default' ? tier.cache.writes[0]?.id : tail;
  return `${tier.label}${head ? ` ${head} + ${tail}` : write && write !== 'implicit' ? ` ${write}` : ''}`;
};
const comparison = (row: Split, profileId: string) => {
  const arms: Record<string, Arm | undefined> = row.arms;
  const fixed = Object.keys(arms).filter(id => id !== 'oxford').map(id => ({
    id, label: fixedName(id, profileId), ...required(arms[id], id),
  }));
  const best = required(fixed.find(f => f.id === row.strongest), row.strongest);
  // The report names one winner. Show all ties at the report's precision.
  const winners = fixed.filter(f => f.savingPct === best.savingPct).map(f => f.label).join(' / ');
  return { ...row, fixed, best, winners, oxford: row.arms.oxford, live: row.arms['live-default'] };
};
const describe = ({ profileId, scenario }: Cell) => ({ model: profileById(profileId).model, wait: required(queues[scenario], scenario) });
const compare = (cell: Cell, slice: string) => {
  const { all, test } = select(shipped.rows, cell, slice);
  const warm = select(warmed.rows, cell, slice);
  return {
    ...cell, ...describe(cell), slice,
    all: comparison(all, cell.profileId), test: comparison(test, cell.profileId),
    warm: comparison(warm.test, cell.profileId), warmAll: comparison(warm.all, cell.profileId),
    netUsd: slice === 'macro' ? undefined : required(test.arms.oxford.usd, 'bill') - required(warm.test.arms.oxford.usd, 'warm bill'),
    netPp: warm.test.arms.oxford.savingPct - test.arms.oxford.savingPct,
    netAllPp: warm.all.arms.oxford.savingPct - all.arms.oxford.savingPct,
  };
};

const cells = Object.keys(queues).flatMap(scenario => profileIds.map(profileId => ({ profileId, scenario })));
export const results = cells.map(cell => ({
  ...compare(cell, 'macro'), pooled: compare(cell, 'pooled'),
  slices: WIRE_SLICE_ORDER.map(id => ({ ...compare(cell, id), label: WIRE_SLICE_LABELS[id] })),
}));
export const worstSlice = results.flatMap(r => r.slices).reduce((a, b) => a.test.deficitPp > b.test.deficitPp ? a : b);
export const longestWait = results.reduce((a, b) => a.test.oxford.wallHours > b.test.oxford.wallHours ? a : b);

const sample = (report: typeof development | typeof sensitivity) => {
  const { strata } = report.metadata;
  return { turns: strata.reduce((n, s) => n + s.turns, 0), sessions: strata.reduce((n, s) => n + s.sessions, 0) };
};
export const devSample = sample(development);
export const pilot = sample(sensitivity);
const macros = <T extends Cell & { variant: string; slice: string }>(rows: T[], variant: string) =>
  rows.filter(r => r.slice === 'macro' && r.variant === variant);
const ttlText = (sec: number) => sec === 0 ? '0 s' : sec % 86400 === 0 ? `${sec / 86400}d`
  : sec % 3600 === 0 ? `${sec / 3600}h` : sec % 60 === 0 ? `${sec / 60}m` : `${sec}s`;
// Human label for a sensitivity variant; the raw variant key stays for tests and joins.
export const sensitivityLabel = (name: string): string => {
  const implicit = /^implicit-(\d+)-(fixed|refresh)$/.exec(name);
  if (implicit) return `Implicit TTL ${ttlText(Number(implicit[1]))}, ${implicit[2] === 'fixed' ? 'fixed expiry' : 'refresh on use'}`;
  const labels: Record<string, string> = {
    baseline: 'Baseline (current defaults)', catalog: 'Catalog shared pools',
    strictBlocks: 'Strict 16-token blocks (no remainder credit)',
    suffixOnly: 'Limit 12-hour suffix writes', fullLongRefresh: 'Full 12-hour refresh on long reads',
  };
  return labels[name] ?? name;
};
export const risks = sensitivity.metadata.variants.flatMap(({ name }) => macros(sensitivity.rows, name).map(r => ({
  ...r, ...describe(r), label: sensitivityLabel(name), winner: fixedName(r.strongest, r.profileId),
})));
export const worstRisk = risks.reduce((a, b) => a.deficitPp > b.deficitPp ? a : b);
const devCase = macros(development.rows, 'baseline').reduce((a, b) => a.deficitPp > b.deficitPp ? a : b);
// Human label for a development/reference setting; numeric columns carry the exact values.
export const settingLabel = (name: string): string => ({
  baseline: 'Baseline (current defaults)', two: 'Two paths', dense: 'Four paths', long: 'Horizon 8',
  h6: 'Horizon 6', h3: 'Horizon 3', stationary: 'progress:false (held law)',
  charge: 'κ=0.2 (non-default)', margin: 'margin=0.02 (non-default)',
  tail: 'tail:true (last-step rescale)', reference: 'Reference (16 steps, 4×4)',
}[name] ?? name);
export const ablations = development.metadata.variants.map(({ name, policy }) => ({
  ...select(macros(development.rows, name), devCase, 'macro'), ...describe(devCase), policy, label: settingLabel(name),
}));
export const approxSample = sample(approximation);
export const approxCase = (() => {
  const row = macros(approximation.rows, 'baseline').reduce((a, b) => a.deficitPp > b.deficitPp ? a : b);
  return { ...row, ...describe(row) };
})();
export const reference = approximation.metadata.variants.map(({ name, policy }) => {
  const timing = required(approximation.perf.timing.find(t => sameCell(t, approxCase) && t.variant === name), name);
  return {
    ...select(macros(approximation.rows, name), approxCase, 'macro'), policy, label: settingLabel(name), us: timing.usPerDecision,
  };
});
