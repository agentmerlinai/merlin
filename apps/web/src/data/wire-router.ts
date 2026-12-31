/* Pure wire-only Decision-A router logic and cache-idle survival model.
   Merlin sits on the wire: it sees request arrivals, request cache settings,
   response completion + usage, and elapsed wire silence. No cache warming,
   no tool-internal durations, no future-turn fields, and no pricing recipes
   (callers price via engine). Safe for browser and Node (no node:* imports). */
import type { ProviderProfile, Route } from './batch-catalog-shared.ts';

import { GAP_BINS, gapBin, gapDistribution, OVERFLOW_EDGE_SEC, WIRE_GAP_EDGES_SECONDS, type WireGapDistribution } from './wire-gap-distribution.ts';
export { WIRE_GAP_EDGES_SECONDS, type WireGapDistribution };
export type WireTrigger = 'user' | 'tool';
export const assertWireTrigger = (trigger: string): void => {
  if (trigger !== 'user' && trigger !== 'tool') throw new Error(`Invalid wire trigger '${trigger}'`);
};

/* Changes to edges, bands, or window require a schema bump and retrain. */
export const PRIOR_GAP_BAND_EDGES: readonly number[] = [15, 300, 1800];
export const CADENCE_BAND_EDGES: readonly number[] = [30, 300];
export const GAP_WINDOW = 8;
export const DEFAULT_PRIOR_N = 50;
export const WIRE_GAP_SCHEMA_VERSION = 3;
/* Session-age bands (completed prior turns on lineage) for exit hazard:
   0-3 opening turns, 4-15 established loop, 16-63 long session, 64+ tail. */
export const WIRE_TURN_BAND_EDGES: readonly number[] = [4, 16, 64];

export type WireGapFeatures = {
  readonly trigger: WireTrigger;
  readonly priorGapBand: number;
  readonly cadenceBand: number;
};

export const medianOf = (values: readonly number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

export const wireGapBandOf = (valueSec: number, edges: readonly number[]): number => {
  let b = 0;
  for (const e of edges) if (valueSec >= e) b += 1;
  return b;
};

export const wireGapFeatures = (input: {
  readonly trigger: WireTrigger;
  readonly priorIdleGapSec: number;
  readonly pastIdleGapsSec: readonly number[];
}): WireGapFeatures => ({
  trigger: input.trigger,
  priorGapBand: wireGapBandOf(input.priorIdleGapSec, PRIOR_GAP_BAND_EDGES),
  cadenceBand: wireGapBandOf(medianOf(input.pastIdleGapsSec.slice(-GAP_WINDOW)), CADENCE_BAND_EDGES),
});

export const wireDurationMs = (startMs: number, endMs: number): number => {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs < startMs) {
    throw new Error(`Invalid wire clock: ${startMs}–${endMs}`);
  }
  return endMs - startMs;
};

/* Trace overlaps serialize at zero idle; reversed arrivals are not overlaps. */
export const wireIdleGapMs = (previousStartMs: number, previousEndMs: number, arrivalMs: number): number => {
  wireDurationMs(previousStartMs, previousEndMs);
  wireDurationMs(previousStartMs, arrivalMs);
  return Math.max(0, arrivalMs - previousEndMs);
};

export const appendWireGap = (past: readonly number[], gapSec: number): number[] =>
  [...past.slice(1 - GAP_WINDOW), gapSec];

/* The immediately preceding gap is a separate predictor. Cadence uses the
   preceding window; lineage age never saturates when that window fills. */
export const wireLineageFeatures = (input: Parameters<typeof wireGapFeatures>[0] & { turnIndex: number }) => {
  if (!Number.isSafeInteger(input.turnIndex) || input.turnIndex < 0) throw new Error('Invalid wire turnIndex');
  return { ...wireGapFeatures(input), turnIndex: input.turnIndex };
};

export type WireGapSample = {
  readonly trigger: WireTrigger;
  readonly priorGapBand: number;
  readonly cadenceBand: number;
  /* Zero-based turn index on lineage of the turn AFTER which this gap starts
     (0 = gap following the first turn). Defaults to 0 for synthetic samples. */
  readonly turnIndex?: number;
  /** Wire silence after response i to next request arrival; null = session/branch ended. */
  readonly nextIdleGapSec: number | null;
};

export type WireCountCell = { n: number; hist: number[] };
export type WireTermCell = { n: number; term: number };

/* Sufficient statistics for exact refit and local fine-tuning without raw data.
   Histogram cells count non-terminal gaps only; termByTrigger/globalN count all
   resolved observations (including terminal null gaps). */
export type WireGapCounts = {
  cells: Record<string, WireCountCell>;
  termByTrigger: Record<WireTrigger, WireTermCell>;
  /* Sparse cells keyed `${trigger}|${turnBand}` counting ALL resolved gaps
     (terminal and non-terminal) per turn band for turn-indexed exit hazard. */
  termByTurn: Record<string, WireTermCell>;
  globalN: number;
  globalTerm: number;
  overflowSumSec: number;
};

export type WireGapModelConfig = { readonly priorN: number };

export type WireGapModelProvenance = {
  readonly createdAt: string;
  readonly sources: readonly {
    readonly id: string;
    readonly label: string;
    readonly turns: number;
    readonly sessions: number;
  }[];
  readonly split: 'all' | 'train';
  readonly fineTunedFrom?: string;
  readonly priorStrength?: number;
  readonly notes?: string;
};

export type WireGapModelData = {
  readonly schemaVersion: typeof WIRE_GAP_SCHEMA_VERSION;
  readonly config: WireGapModelConfig;
  readonly counts: WireGapCounts;
  readonly provenance: WireGapModelProvenance;
};

export type WireGapModel = {
  /** Pass a trigger for the cold marginal or observed features for a warm lineage. */
  readonly distribution: (context: WireGapFeatures | WireTrigger) => WireGapDistribution;
  readonly lookupMissProb: (features: WireGapFeatures, lifeLeftSeconds: number) => number;
  /* Trigger-marginal survival P(G >= t | trigger, non-terminal): cold-start
     lookup that never confuses turn 0 with the real 0-15s prior-gap band. */
  readonly lookupTriggerSurvival: (trigger: WireTrigger, lifeLeftSeconds: number) => number;
  /* Exit hazard on the gap after turn (turnIndex, trigger). Pooled per-trigger
     rate when turnIndex omitted; turn-band cell shrunk toward pooled otherwise. */
  readonly terminalProbability: (trigger: WireTrigger, turnIndex?: number) => number;
  readonly cellsBuilt: number;
};

const featureKeys = (f: WireGapFeatures): readonly string[] => [
  `full:${f.trigger}|${f.priorGapBand}|${f.cadenceBand}`,
  `gap:${f.trigger}|${f.priorGapBand}`,
  `tr:${f.trigger}`,
  'all',
];

const depthRank = (key: string): number =>
  key === 'all' ? 0 : key.startsWith('tr:') ? 1 : key.startsWith('gap:') ? 2 : 3;

const parentKeyOf = (key: string): string | null => {
  const rank = depthRank(key);
  if (rank === 0) return null;
  if (rank === 1) return 'all';
  const [tg = '', pg = ''] = (key.split(':')[1] ?? '').split('|');
  return rank === 2 ? `tr:${tg}` : `gap:${tg}|${pg}`;
};

const emptyTermCells = (): Record<WireTrigger, WireTermCell> => ({
  user: { n: 0, term: 0 },
  tool: { n: 0, term: 0 },
});

export const emptyWireGapCounts = (): WireGapCounts => ({
  cells: {},
  termByTrigger: emptyTermCells(),
  termByTurn: {},
  globalN: 0,
  globalTerm: 0,
  overflowSumSec: 0,
});

const validFeatureKey = (key: string): boolean => {
  if (key === 'all') return true;
  const [head = '', rest = ''] = key.split(':');
  const parts = rest.split('|');
  const triggerOk = parts[0] === 'user' || parts[0] === 'tool';
  const intsOk = (nums: string[]): boolean => nums.every((x) => x !== '' && Number.isInteger(Number(x)) && Number(x) >= 0);
  if (head === 'tr') return triggerOk && parts.length === 1;
  if (head === 'gap') return triggerOk && parts.length === 2 && intsOk(parts.slice(1));
  if (head === 'full') return triggerOk && parts.length === 3 && intsOk(parts.slice(1));
  return false;
};

const assertSample = (s: WireGapSample): void => {
  assertWireTrigger(s.trigger);
  if (!Number.isInteger(s.priorGapBand) || s.priorGapBand < 0 || !Number.isInteger(s.cadenceBand) || s.cadenceBand < 0) {
    throw new Error('sample bands must be non-negative integers');
  }
  if (s.turnIndex !== undefined && (!Number.isInteger(s.turnIndex) || s.turnIndex < 0)) {
    throw new Error('sample turnIndex must be a non-negative integer');
  }
  if (s.nextIdleGapSec !== null && (!Number.isFinite(s.nextIdleGapSec) || s.nextIdleGapSec < 0)) {
    throw new Error(`invalid sample nextIdleGapSec ${s.nextIdleGapSec}`);
  }
};

const newCell = (): WireCountCell => ({ n: 0, hist: new Array<number>(GAP_BINS).fill(0) });

const bumpTermCell = (cell: WireTermCell, isTerm: boolean): WireTermCell => {
  cell.n += 1;
  if (isTerm) cell.term += 1;
  return cell;
};

/* In-place count accumulation (hot path for millions of samples). */
export const addWireGapSample = (counts: WireGapCounts, s: WireGapSample): void => {
  assertSample(s);
  counts.globalN += 1;
  const isTerm = s.nextIdleGapSec === null;
  if (isTerm) counts.globalTerm += 1;
  bumpTermCell(counts.termByTrigger[s.trigger], isTerm);
  const turnKey = `${s.trigger}|${wireGapBandOf(s.turnIndex ?? 0, WIRE_TURN_BAND_EDGES)}`;
  counts.termByTurn[turnKey] = bumpTermCell(counts.termByTurn[turnKey] ?? { n: 0, term: 0 }, isTerm);
  if (isTerm) return;
  const bin = gapBin(s.nextIdleGapSec);
  if (bin === GAP_BINS - 1) counts.overflowSumSec += s.nextIdleGapSec;
  for (const key of featureKeys(s)) {
    const cell = counts.cells[key] ??= newCell();
    cell.n++;
    cell.hist[bin]++;
  }
};

export const accumulateWireGapCounts = (samples: Iterable<WireGapSample>): WireGapCounts => {
  const counts = emptyWireGapCounts();
  for (const s of samples) addWireGapSample(counts, s);
  return counts;
};

/* Mix probability mass, not summaries: quantiles do not average. Empty
   cells back off and fractional pseudo-counts keep their true denominator. */
const massesOf = (cells: WireGapCounts['cells'], priorN: number) => {
  const table = new Map<string, number[]>();
  for (const key of Object.keys(cells).sort((a, b) => depthRank(a) - depthRank(b))) {
    const { n, hist } = cells[key];
    if (hist.length !== GAP_BINS) throw new Error('Incompatible wire gap histogram; retrain the prior');
    if (!n) continue;
    const parent = table.get(parentKeyOf(key) ?? '');
    table.set(key, hist.map((m, i) => parent ? (m + priorN * parent[i]) / (n + priorN) : m / n));
  }
  return table;
};

const sparse = <T>(cells: Record<string, T>, key: string): T | undefined => cells[key];
const overflowCount = (cells: WireGapCounts['cells']) => sparse(cells, 'all')?.hist[GAP_BINS - 1] ?? 0;

const distributionsOf = (counts: WireGapCounts, priorN: number, fullWeight: number) => {
  const table = massesOf(counts.cells, priorN);
  const n = overflowCount(counts.cells);
  const overflow = n ? counts.overflowSumSec / n : 0;
  if (!Number.isFinite(overflow)) throw new Error('Non-finite wire gap overflow mean');
  const out = new Map<string, WireGapDistribution>();
  for (const [key, mass] of table) {
    const marginal = fullWeight < 1 && depthRank(key) > 1 && table.get(`tr:${key.split(':')[1].split('|')[0]}`);
    const mixed = marginal ? mass.map((m, i) => fullWeight * m + (1 - fullWeight) * marginal[i]) : mass;
    out.set(key, gapDistribution(mixed, overflow));
  }
  return out;
};

const lookupDistribution = (table: Map<string, WireGapDistribution>): WireGapModel['distribution'] => context => {
  const keys = typeof context === 'string' ? [`tr:${context}`, 'all'] : featureKeys(context);
  for (const key of keys) {
    const law = table.get(key);
    if (law) return law;
  }
  throw new Error('Cannot predict an idle gap without nonterminal observations');
};

const pooledTermProb = (counts: WireGapCounts, priorN: number, trigger: WireTrigger): number => {
  const g = counts.globalN > 0 ? counts.globalTerm / counts.globalN : 0;
  const t = counts.termByTrigger[trigger];
  if (t.n === 0) return g;
  return (t.term + priorN * g) / (t.n + priorN);
};

const terminalProbFn = (counts: WireGapCounts, priorN: number): WireGapModel['terminalProbability'] =>
  (trigger, turnIndex) => {
    const pooled = pooledTermProb(counts, priorN, trigger);
    if (turnIndex === undefined) return pooled;
    const cell = sparse(counts.termByTurn, `${trigger}|${wireGapBandOf(turnIndex, WIRE_TURN_BAND_EDGES)}`);
    if (!cell || cell.n === 0) return pooled;
    return (cell.term + priorN * pooled) / (cell.n + priorN);
  };

export const compileWireGapModel = (
  counts: WireGapCounts,
  config: WireGapModelConfig = { priorN: DEFAULT_PRIOR_N }, fullWeight = 1,
): WireGapModel => {
  if (!Number.isFinite(config.priorN) || config.priorN < 0) throw new Error(`priorN must be finite >= 0, got ${config.priorN}`);
  if (!(fullWeight >= 0 && fullWeight <= 1)) throw new Error('Invalid expert weight');
  const table = distributionsOf(counts, config.priorN, fullWeight);
  const distribution = lookupDistribution(table);
  return {
    cellsBuilt: table.size, distribution,
    lookupMissProb: (f, life) => distribution(f).survival(life),
    lookupTriggerSurvival: (trigger, life) => distribution(trigger).survival(life),
    terminalProbability: terminalProbFn(counts, config.priorN),
  };
};

export const fitWireGapModel = (
  samples: Iterable<WireGapSample>,
  config?: WireGapModelConfig,
): WireGapModel => compileWireGapModel(accumulateWireGapCounts(samples), config);

const cloneCountsSorted = (counts: WireGapCounts): WireGapCounts => {
  const cells: Record<string, WireCountCell> = {};
  for (const key of Object.keys(counts.cells).sort()) {
    const c = counts.cells[key];
    cells[key] = { n: c.n, hist: [...c.hist] };
  }
  return {
    cells,
    termByTrigger: { user: { ...counts.termByTrigger.user }, tool: { ...counts.termByTrigger.tool } },
    termByTurn: Object.fromEntries(Object.keys(counts.termByTurn).sort().map((k) => [k, { ...counts.termByTurn[k] }])),
    globalN: counts.globalN,
    globalTerm: counts.globalTerm,
    overflowSumSec: counts.overflowSumSec,
  };
};

export const wireGapModelToData = (
  counts: WireGapCounts,
  config: WireGapModelConfig,
  provenance: WireGapModelProvenance,
): WireGapModelData => ({
  schemaVersion: WIRE_GAP_SCHEMA_VERSION,
  config: { priorN: config.priorN },
  counts: cloneCountsSorted(counts),
  provenance: { ...provenance, sources: provenance.sources.map((s) => ({ ...s })) },
});

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

const isNonNegNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;

const termCellProblems = (label: string, t: unknown): string[] => {
  if (!isRecord(t)) return [`${label} must be an object`];
  const { n, term } = t;
  if (!isNonNegNum(n) || !isNonNegNum(term)) return [`${label} must have finite n, term >= 0`];
  return term > n ? [`${label}.term (${term}) exceeds n (${n})`] : [];
};

const histCellProblems = (key: string, cell: unknown): string[] => {
  if (!isRecord(cell)) return [`cell ${key} must be an object`];
  const { n, hist } = cell;
  if (!isNonNegNum(n) || !Array.isArray(hist)) return [`cell ${key} invalid`];
  if (hist.length !== GAP_BINS) return [`cell ${key} hist length ${hist.length} != ${GAP_BINS}`];
  if (!hist.every(isNonNegNum)) return [`cell ${key} has non-finite/negative hist bins`];
  let sum = 0;
  for (const b of hist) sum += b;
  return Math.abs(sum - n) > 1e-10 * n ? [`cell ${key} n (${n}) != sum(hist) (${sum})`] : [];
};

const validTurnKey = (key: string): boolean => {
  return /^(user|tool)\|\d+$/.test(key) && Number(key.split('|')[1]) <= WIRE_TURN_BAND_EDGES.length;
};

const overflowProblems = (cells: WireGapCounts['cells'], sum: unknown): string[] => {
  const n = overflowCount(cells);
  if (isNonNegNum(sum) && (n ? sum / n > OVERFLOW_EDGE_SEC && Number.isFinite(sum / n) : sum === 0)) return [];
  return ['invalid overflowSumSec'];
};

const countsProblems = (counts: unknown): string[] => {
  if (!isRecord(counts) || !isRecord(counts.cells) || !isRecord(counts.termByTrigger) || !isRecord(counts.termByTurn)) return ['counts structure invalid'];
  const { globalN, globalTerm, cells, termByTrigger, termByTurn } = counts;
  if (!isNonNegNum(globalN) || !isNonNegNum(globalTerm)) return ['counts globalN/globalTerm invalid'];
  const problems: string[] = [];
  if (globalTerm > globalN) problems.push('globalTerm exceeds globalN');
  problems.push(...termCellProblems('termByTrigger.user', termByTrigger.user), ...termCellProblems('termByTrigger.tool', termByTrigger.tool));
  for (const [key, cell] of Object.entries(termByTurn)) {
    if (!validTurnKey(key)) problems.push(`invalid termByTurn key '${key}'`);
    problems.push(...termCellProblems(`termByTurn.${key}`, cell));
  }
  for (const [key, cell] of Object.entries(cells)) {
    if (!validFeatureKey(key)) problems.push(`invalid backoff key '${key}'`);
    problems.push(...histCellProblems(key, cell));
    if (problems.length > 20) break;
  }
  return problems.length ? problems.slice(0, 25) : overflowProblems(cells as WireGapCounts['cells'], counts.overflowSumSec);
};

export const wireGapModelDataProblems = (data: unknown): string[] => {
  if (!isRecord(data)) return ['model data must be an object'];
  const problems: string[] = [];
  if (data.schemaVersion !== WIRE_GAP_SCHEMA_VERSION) problems.push(`schemaVersion ${String(data.schemaVersion)} != ${WIRE_GAP_SCHEMA_VERSION}`);
  if (!isRecord(data.config) || !isNonNegNum(data.config.priorN)) problems.push('config.priorN must be finite >= 0');
  if (!isRecord(data.provenance) || typeof data.provenance.createdAt !== 'string' || !Array.isArray(data.provenance.sources)) {
    problems.push('provenance missing createdAt/sources');
  }
  problems.push(...countsProblems(data.counts));
  return problems;
};

export const wireGapModelFromData = (
  data: WireGapModelData,
  configOverride?: WireGapModelConfig,
): { model: WireGapModel; counts: WireGapCounts; config: WireGapModelConfig } => {
  const problems = wireGapModelDataProblems(data);
  if (problems.length > 0) throw new Error(`invalid wire gap model data: ${problems.join('; ')}`);
  const config = configOverride ?? { priorN: data.config.priorN };
  return { model: compileWireGapModel(data.counts, config), counts: data.counts, config };
};

const blendProvenance = (
  base: WireGapModelProvenance, priorStrength: number, override?: Partial<WireGapModelProvenance>,
): WireGapModelProvenance => ({
  ...base,
  ...override,
  priorStrength,
  sources: override?.sources ?? base.sources,
  split: override?.split ?? base.split,
  createdAt: override?.createdAt ?? new Date().toISOString(),
});

/* Blend local installation counts with a prior normalized to `priorStrength`
   effective pseudo-samples. Scaling both prior counts and priorN shrinkage by s
   keeps shrinkage ratios identical at local=0 and prevents the multi-million-row
   prior from drowning out smaller local telemetry. Stored config.priorN is the
   effective scaled shrinkage so standard compilation reproduces this exact blend. */
export const fineTuneWireGapModelData = (
  priorData: WireGapModelData,
  local: WireGapCounts,
  opts: { priorStrength: number; provenance?: Partial<WireGapModelProvenance> },
): WireGapModelData => {
  const problems = wireGapModelDataProblems(priorData);
  if (problems.length > 0) throw new Error(`invalid prior model data: ${problems.join('; ')}`);
  const localProblems = countsProblems(local);
  if (localProblems.length > 0) throw new Error(`invalid local wire gap counts: ${localProblems.join('; ')}`);
  if (!Number.isFinite(opts.priorStrength) || opts.priorStrength <= 0) {
    throw new Error(`priorStrength must be finite > 0, got ${opts.priorStrength}`);
  }
  if (priorData.counts.globalN <= 0) throw new Error('prior model has zero observations');
  const provenance = blendProvenance(priorData.provenance, opts.priorStrength, opts.provenance);
  if (local.globalN === 0) return { ...wireGapModelToData(priorData.counts, priorData.config, provenance) };
  const s = opts.priorStrength / priorData.counts.globalN;
  return {
    schemaVersion: WIRE_GAP_SCHEMA_VERSION,
    config: { priorN: s * priorData.config.priorN },
    counts: blendCounts(priorData.counts, local, s),
    provenance,
  };
};

const ZERO_CELL = newCell();

type TermCellMix = (p: WireTermCell | undefined, l: WireTermCell | undefined) => WireTermCell;

const blendCells = (prior: WireGapCounts['cells'], local: WireGapCounts['cells'], s: number): WireGapCounts['cells'] => {
  const cells: WireGapCounts['cells'] = {};
  for (const key of [...new Set([...Object.keys(prior), ...Object.keys(local)])].sort()) {
    const p = prior[key] ?? ZERO_CELL, l = local[key] ?? ZERO_CELL;
    cells[key] = { n: s * p.n + l.n, hist: p.hist.map((m, i) => s * m + l.hist[i]) };
  }
  return cells;
};

const blendTermByTurn = (prior: WireGapCounts['termByTurn'], local: WireGapCounts['termByTurn'], mix: TermCellMix): WireGapCounts['termByTurn'] => {
  const out: WireGapCounts['termByTurn'] = {};
  for (const key of new Set([...Object.keys(prior), ...Object.keys(local)])) out[key] = mix(prior[key], local[key]);
  return out;
};

const blendCounts = (prior: WireGapCounts, local: WireGapCounts, s: number): WireGapCounts => {
  const mix: TermCellMix = (p, l) => ({ n: s * (p?.n ?? 0) + (l?.n ?? 0), term: s * (p?.term ?? 0) + (l?.term ?? 0) });
  return {
    cells: blendCells(prior.cells, local.cells, s),
    termByTrigger: { user: mix(prior.termByTrigger.user, local.termByTrigger.user), tool: mix(prior.termByTrigger.tool, local.termByTrigger.tool) },
    termByTurn: blendTermByTurn(prior.termByTurn, local.termByTurn, mix),
    globalN: s * prior.globalN + local.globalN,
    globalTerm: s * prior.globalTerm + local.globalTerm,
    overflowSumSec: s * prior.overflowSumSec + local.overflowSumSec,
  };
};

export type WireActionCandidate = {
  readonly route: Route;
  readonly writeId?: string;
  readonly staticWriteId?: string;
  readonly writeEnabled?: boolean;
};

/* Stable identity for explicit route and write settings. */
export const wireCandidateKey = (c: WireActionCandidate): string =>
  `${c.route}|${c.writeId ?? ''}|${c.staticWriteId ?? ''}|${c.writeEnabled ?? ''}`;

const NONLIVE_ROUTES: readonly Route[] = ['batch', 'background2h', 'background8h', 'flex'];

const pickWriteId = (profile: ProviderProfile, route: Route, pick: 'short' | 'long'): string | undefined => {
  const tier = profile.tiers.find((t) => t.id === route);
  if (!tier || tier.cache.writes.length === 0) return undefined;
  const sorted = [...tier.cache.writes].sort((a, b) => a.ttlSeconds - b.ttlSeconds);
  return (pick === 'long' ? sorted[sorted.length - 1] : sorted[0]).id;
};

/* Only Batch offers an explicit long-write alternative outside Live. */
const nonLiveCandidatesOf = (profile: ProviderProfile): WireActionCandidate[] => {
  const out: WireActionCandidate[] = [];
  for (const route of NONLIVE_ROUTES) {
    const tier = profile.tiers.find((t) => t.id === route);
    if (!tier) continue;
    out.push({ route });
    const tierLong = pickWriteId(profile, route, 'long');
    const tierShort = pickWriteId(profile, route, 'short');
    if (route === 'batch' && tierLong !== undefined && tierLong !== tierShort) out.push({ route, writeId: tierLong });
  }
  return out;
};

/* Different Live write classes alone do not provide an alternate route. */
export const isWireRoutable = (profile: ProviderProfile): boolean => nonLiveCandidatesOf(profile).length > 0;

export const wireCandidates = (
  profile: ProviderProfile, opts: { includeStaticMixed: boolean },
): { candidates: WireActionCandidate[]; baselineIndex: number } => {
  const candidates: WireActionCandidate[] = [{ route: 'live' }];
  const shortId = pickWriteId(profile, 'live', 'short');
  const longId = pickWriteId(profile, 'live', 'long');
  if (longId !== undefined && shortId !== undefined && longId !== shortId) {
    candidates.push({ route: 'live', writeId: longId });
    if (opts.includeStaticMixed) candidates.push({ route: 'live', writeId: shortId, staticWriteId: longId });
  }
  return { candidates: [...candidates, ...nonLiveCandidatesOf(profile)], baselineIndex: 0 };
};

export const WIRE_ROLLOUT_STEPS = 4;
export const WIRE_POOL_SWITCH_KAPPA = 0;
export const DEFAULT_WIRE_MIN_MARGIN = 0;

export type WireCandidateEval = {
  readonly costNowUsd: number;
  readonly poolIndex: number;
  readonly poolLivesAfterSec: number[];
  readonly queueWaitSec: number;
};

export type WireGateDetail = {
  readonly scores: number[];
  readonly bestIndex: number;
  readonly refIndex: number;
  readonly turnCostUsd: number;
  readonly gateScoreUsd: number;
  readonly chosenIndex: number;
};

/* The wait budget can exclude the entire incumbent pool. In that case
   there is no option to stay, so no saving is required to switch. */
export const wireGateFromScores = (
  evals: readonly WireCandidateEval[], scores: readonly number[],
  { incumbentPool, baselineIndex, margin }: { incumbentPool: number; baselineIndex: number; margin: number },
): WireGateDetail => {
  if (scores.length !== evals.length || !evals[baselineIndex]) throw new Error('Invalid wire gate candidates');
  if (!isNonNegNum(margin)) throw new Error('Invalid wire gate margin');
  const better = (i: number, j: number) => scores[i] < scores[j] ||
    (margin === 0 && scores[i] === scores[j] && evals[i].queueWaitSec < evals[j].queueWaitSec);
  let bestIndex = 0, refIndex = -1;
  for (let i = 0; i < scores.length; i++) {
    if (!Number.isFinite(scores[i])) throw new Error(`Invalid wire score at index ${i}`);
    if (better(i, bestIndex)) bestIndex = i;
    if (evals[i].poolIndex === incumbentPool && (refIndex < 0 || better(i, refIndex))) refIndex = i;
  }
  if (refIndex < 0) refIndex = bestIndex;
  const turnCostUsd = evals[baselineIndex].costNowUsd;
  const gateScoreUsd = scores[refIndex] - (bestIndex === refIndex ? 0 : margin * turnCostUsd);
  const chosenIndex = margin === 0 || scores[bestIndex] < gateScoreUsd ? bestIndex : refIndex;
  return { scores: [...scores], bestIndex, refIndex, turnCostUsd, gateScoreUsd, chosenIndex };
};
