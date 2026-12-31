/* Pure wire-only Decision-A router logic and cache-idle survival model.
   Merlin sits on the wire: it sees request arrivals, request cache settings,
   response completion + usage, and elapsed wire silence. No cache warming,
   no tool-internal durations, no future-turn fields, and no pricing recipes
   (callers price via engine). Safe for browser and Node (no node:* imports). */
import type { ProviderProfile, Route } from './batch-catalog-shared.ts';

export type WireTrigger = 'user' | 'tool';

/* Bucket edges include provider TTL boundaries (300s, 1800s, 3600s) and fine
   resolution below 1m because agent tool silences concentrate there. Changing
   edges, feature bands, or GAP_WINDOW changes feature/label semantics and
   requires a schemaVersion bump and prior retrain. */
export const WIRE_GAP_EDGES_SECONDS: readonly number[] = [
  0, 1, 5, 15, 30, 60, 120, 240, 300, 600, 900, 1800, 3600, 7200, 14_400, 43_200,
];
export const PRIOR_GAP_BAND_EDGES: readonly number[] = [15, 300, 1800];
export const CADENCE_BAND_EDGES: readonly number[] = [30, 300];
export const GAP_WINDOW = 8;
export const DEFAULT_PRIOR_N = 50;
export const WIRE_GAP_SCHEMA_VERSION = 2;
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
  return sorted[Math.floor(sorted.length / 2)]!;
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
  if (s.trigger !== 'user' && s.trigger !== 'tool') throw new Error(`invalid sample trigger '${s.trigger}'`);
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

const bumpHist = (cell: WireCountCell, gapSec: number): void => {
  const edges = WIRE_GAP_EDGES_SECONDS;
  let b = 0;
  while (b + 1 < edges.length && gapSec >= edges[b + 1]!) b += 1;
  cell.n += 1;
  cell.hist[b] = (cell.hist[b] ?? 0) + 1;
};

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
  if (isTerm || s.nextIdleGapSec === null) return;
  const f: WireGapFeatures = { trigger: s.trigger, priorGapBand: s.priorGapBand, cadenceBand: s.cadenceBand };
  for (const key of featureKeys(f)) {
    const cell = counts.cells[key] ?? { n: 0, hist: new Array<number>(WIRE_GAP_EDGES_SECONDS.length).fill(0) };
    bumpHist(cell, s.nextIdleGapSec);
    counts.cells[key] = cell;
  }
};

export const accumulateWireGapCounts = (samples: Iterable<WireGapSample>): WireGapCounts => {
  const counts = emptyWireGapCounts();
  for (const s of samples) addWireGapSample(counts, s);
  return counts;
};

/* Raw survival P(G >= edge_k) per edge from histogram suffix sums. */
const rawSurvivalOf = (cell: WireCountCell): number[] => {
  const out = new Array<number>(WIRE_GAP_EDGES_SECONDS.length).fill(0);
  let suffix = 0;
  for (let b = cell.hist.length - 1; b >= 0; b -= 1) {
    suffix += cell.hist[b] ?? 0;
    if (b < out.length) out[b] = suffix / Math.max(1, cell.n);
  }
  return out;
};

/* Backoff chain built root-first so each child shrinks toward its parent and
   survival stays monotone non-increasing across edge boundaries. */
const buildSurvivalTable = (cells: Record<string, WireCountCell>, priorN: number): Map<string, number[]> => {
  const survival = new Map<string, number[]>();
  const ordered = Object.keys(cells).sort((a, b) => depthRank(a) - depthRank(b) || a.localeCompare(b));
  for (const key of ordered) {
    const cell = cells[key]!;
    const raw = rawSurvivalOf(cell);
    const parent = survival.get(parentKeyOf(key) ?? '') ?? raw;
    let prev = 1;
    survival.set(key, raw.map((p, i) => {
      prev = Math.min(prev, (p * cell.n + parent[i]! * priorN) / Math.max(1e-12, cell.n + priorN));
      return prev;
    }));
  }
  return survival;
};

const interpEdge = (arr: readonly number[], xSec: number): number => {
  const edges = WIRE_GAP_EDGES_SECONDS;
  if (xSec <= edges[0]!) return arr[0]!;
  for (let i = 1; i < edges.length; i += 1) {
    if (xSec > edges[i]!) continue;
    const f = (xSec - edges[i - 1]!) / (edges[i]! - edges[i - 1]!);
    return arr[i - 1]! + (arr[i]! - arr[i - 1]!) * f;
  }
  return arr[arr.length - 1]!;
};

const survivalAt = (arr: readonly number[], lifeLeftSeconds: number): number =>
  lifeLeftSeconds <= 0 ? 1 : Math.min(1, Math.max(0, interpEdge(arr, lifeLeftSeconds)));

const lookupMissFn = (survival: ReadonlyMap<string, readonly number[]>): WireGapModel['lookupMissProb'] =>
  (features, lifeLeftSeconds) => {
    if (lifeLeftSeconds <= 0) return 1;
    for (const key of featureKeys(features)) {
      const arr = survival.get(key);
      if (arr) return survivalAt(arr, lifeLeftSeconds);
    }
    return 1;
  };

const lookupTriggerSurvivalFn = (
  survival: ReadonlyMap<string, readonly number[]>,
): WireGapModel['lookupTriggerSurvival'] =>
  (trigger, lifeLeftSeconds) => {
    if (lifeLeftSeconds <= 0) return 1;
    const arr = survival.get(`tr:${trigger}`) ?? survival.get('all');
    return arr ? survivalAt(arr, lifeLeftSeconds) : 1;
  };

const pooledTermProb = (counts: WireGapCounts, priorN: number, trigger: WireTrigger): number => {
  const g = counts.globalN > 0 ? counts.globalTerm / counts.globalN : 0;
  const t = counts.termByTrigger[trigger];
  if (!t || t.n === 0) return g;
  return (t.term + priorN * g) / (t.n + priorN);
};

const terminalProbFn = (counts: WireGapCounts, priorN: number): WireGapModel['terminalProbability'] =>
  (trigger, turnIndex) => {
    const pooled = pooledTermProb(counts, priorN, trigger);
    if (turnIndex === undefined) return pooled;
    const cell = counts.termByTurn[`${trigger}|${wireGapBandOf(turnIndex, WIRE_TURN_BAND_EDGES)}`];
    if (!cell || cell.n === 0) return pooled;
    return (cell.term + priorN * pooled) / (cell.n + priorN);
  };

export const compileWireGapModel = (
  counts: WireGapCounts,
  config: WireGapModelConfig = { priorN: DEFAULT_PRIOR_N },
): WireGapModel => {
  if (!Number.isFinite(config.priorN) || config.priorN < 0) throw new Error(`priorN must be finite >= 0, got ${config.priorN}`);
  const survival = buildSurvivalTable(counts.cells, config.priorN);
  return {
    cellsBuilt: survival.size,
    lookupMissProb: lookupMissFn(survival),
    lookupTriggerSurvival: lookupTriggerSurvivalFn(survival),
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
    const c = counts.cells[key]!;
    cells[key] = { n: c.n, hist: [...c.hist] };
  }
  return {
    cells,
    termByTrigger: { user: { ...counts.termByTrigger.user }, tool: { ...counts.termByTrigger.tool } },
    termByTurn: Object.fromEntries(Object.keys(counts.termByTurn).sort().map((k) => [k, { ...counts.termByTurn[k]! }])),
    globalN: counts.globalN,
    globalTerm: counts.globalTerm,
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
  if (hist.length !== WIRE_GAP_EDGES_SECONDS.length) return [`cell ${key} hist length ${hist.length} != ${WIRE_GAP_EDGES_SECONDS.length}`];
  if (!hist.every(isNonNegNum)) return [`cell ${key} has non-finite/negative hist bins`];
  let sum = 0;
  for (const b of hist) sum += b as number;
  return Math.abs(sum - n) > 1e-6 * Math.max(1, n) ? [`cell ${key} n (${n}) != sum(hist) (${sum})`] : [];
};

const validTurnKey = (key: string): boolean => {
  const [tg, band, extra] = key.split('|');
  return (tg === 'user' || tg === 'tool') && extra === undefined
    && band !== undefined && /^\d+$/.test(band) && Number(band) <= WIRE_TURN_BAND_EDGES.length;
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
  return problems.slice(0, 25);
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

const ZERO_CELL: WireCountCell = { n: 0, hist: new Array<number>(WIRE_GAP_EDGES_SECONDS.length).fill(0) };

type TermCellMix = (p: WireTermCell | undefined, l: WireTermCell | undefined) => WireTermCell;

const blendCells = (prior: WireGapCounts['cells'], local: WireGapCounts['cells'], s: number): WireGapCounts['cells'] => {
  const cells: WireGapCounts['cells'] = {};
  for (const key of [...new Set([...Object.keys(prior), ...Object.keys(local)])].sort()) {
    const p = prior[key] ?? ZERO_CELL, l = local[key];
    cells[key] = { n: s * p.n + (l?.n ?? 0), hist: WIRE_GAP_EDGES_SECONDS.map((_, i) => s * (p.hist[i] ?? 0) + (l?.hist[i] ?? 0)) };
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
  };
};

export type WireActionCandidate = {
  readonly route: Route;
  readonly writeId?: string;
  readonly staticWriteId?: string;
  readonly writeEnabled?: boolean;
};

/* Single identity key shared by candidate dedupe and external tests. */
export const wireCandidateKey = (c: WireActionCandidate): string =>
  `${c.route}|${c.writeId ?? ''}|${c.staticWriteId ?? ''}|${c.writeEnabled ?? ''}`;

const NONLIVE_ROUTES: readonly Route[] = ['batch', 'background2h', 'background8h', 'flex'];

const pickWriteId = (profile: ProviderProfile, route: Route, pick: 'short' | 'long'): string | undefined => {
  const tier = profile.tiers.find((t) => t.id === route);
  if (!tier || tier.cache.writes.length === 0) return undefined;
  const sorted = [...tier.cache.writes].sort((a, b) => a.ttlSeconds - b.ttlSeconds);
  return (pick === 'long' ? sorted[sorted.length - 1] : sorted[0])!.id;
};

/* Anthropic officially recommends 1h cache blocks for cross-batch reuse.
   Read-only/no-cache candidate variants were LODO-refuted (hit-rate collapse
   under mean-field rollout) and deliberately excluded. */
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

/* Routable iff wire-gap has a non-Live action to choose: a candidate-count
   test would wrongly admit Live-only profiles that emit duplicate writes. */
export const isWireRoutable = (profile: ProviderProfile): boolean => nonLiveCandidatesOf(profile).length > 0;

export const wireCandidates = (
  profile: ProviderProfile, opts: { includeStaticMixed: boolean },
): { candidates: WireActionCandidate[]; baselineIndex: number } => {
  const candidates: WireActionCandidate[] = [{ route: 'live' }];
  const shortId = pickWriteId(profile, 'live', 'short');
  const longId = pickWriteId(profile, 'live', 'long');
  if (longId !== undefined && longId !== shortId) candidates.push({ route: 'live', writeId: longId });
  if (opts.includeStaticMixed && shortId !== undefined && longId !== undefined) {
    candidates.push({ route: 'live', writeId: shortId, staticWriteId: longId });
  }
  return { candidates: [...candidates, ...nonLiveCandidatesOf(profile)], baselineIndex: 0 };
};

export const WIRE_ROLLOUT_STEPS = 12;
/* Horizon of the fixed base policy mu used inside rollout; >=4 turns so mu
   crosses the amortization break-even of long-TTL cache writes. */
export const WIRE_BASE_POLICY_HORIZON = 6;
/* Validated switch-hysteresis default: stays inside the positive band below
   the kappa=0.3 cliff where pool-switch chattering resumes. */
export const WIRE_POOL_SWITCH_KAPPA = 0.2;
/* Horizon-invariant Schmitt margin default: fraction of ONE baseline turn cost. */
export const DEFAULT_WIRE_MIN_MARGIN = 0.02;
/* Caps the geometric session tail when terminalProb is tiny (bounds mean tail to 100 turns). */
const WIRE_TAIL_MIN_TERM_PROB = 0.01;

/* Pool-structured continuation state. Candidates sharing poolIndex share one
   physical cache pool (route tiers of a pool may carry different queue waits).
   Pool lives are wall-clock seconds of remaining pool entry life at the
   reference response-ready time BEFORE subtracting queue wait: a later read
   on candidate j survives iff idle gap G < R_pool - queueWaitSec_j. */
export type WireCandidateEval = {
  readonly costNowUsd: number;
  readonly nextCostHitUsd: number;
  readonly nextCostMissUsd: number;
  readonly poolIndex: number;
  readonly poolLivesAfterSec: readonly number[];
  readonly freshLifeSec: number;
  readonly floorLifeSec: number;
  readonly queueWaitSec: number;
  /* Mean wall seconds from previous response-ready to this turn's response-ready. */
  readonly wallAdvanceSec: number;
};

export type WireScoreOptions = {
  readonly terminalProb: number;
  /* Turn-indexed exit hazard after turn offset k (k=0 = gap after current
     candidate turn). Defaults to constant terminalProb when omitted. */
  readonly terminalProbAt?: (turnOffset: number) => number;
  /* Miss probability P(G > lifeLeftSec) at current features (= survival tail
     of non-terminal gap length beyond remaining cache life). */
  readonly missProbAtLife: (lifeLeftSec: number) => number;
  /* Optional miss probability P(G > life) at future rollout turn offset
     (feature progression). Defaults to missProbAtLife when omitted. */
  readonly missProbAtStep?: (futureTurnOffset: number, lifeLeftSec: number) => number;
  /* Unconditional pool-switch charge s(from,to): paid by candidates leaving
     incumbentPool and by base policy mu at every rollout pool change, so
     augmented-state rollout Q includes switching cost consistently. */
  readonly poolSwitchCostUsd: (fromPool: number, toPool: number) => number;
  /* Current pool; Schmitt gate compares best candidate vs best on this pool. */
  readonly incumbentPool: number;
  /* Per-decision memo for common-mu rollout keyed by (startPool, initialLives).
     Rollout depends only on those inputs plus shared opts/evals — never on
     candidate index — so equivalent candidates reuse one trajectory. */
  readonly rolloutCache?: Map<string, number>;
};

const expectedTurnCostUsd = (a: WireCandidateEval, missProb: number): number =>
  (1 - missProb) * a.nextCostHitUsd + missProb * a.nextCostMissUsd;

/* Pool max entry life never shrinks from writing a shorter-TTL entry: old entries
   stay until their own expiry, hit refreshes to at least floor, miss writes fresh. */
const nextPoolLifeSec = (a: WireCandidateEval, life: number, missProb: number): number => {
  const aged = life - a.wallAdvanceSec;
  return (1 - missProb) * Math.max(a.floorLifeSec, aged) + missProb * Math.max(a.freshLifeSec, aged);
};

type RolloutCtx = { opts: WireScoreOptions; weights: readonly number[] };

const hazardAt = (opts: WireScoreOptions, k: number): number => (opts.terminalProbAt ? opts.terminalProbAt(k) : opts.terminalProb);
const missAtOffset = (opts: WireScoreOptions, offset: number, life: number): number =>
  opts.missProbAtStep ? opts.missProbAtStep(offset, life) : opts.missProbAtLife(life);

/* weights[r] = P(session survives to future turn r): product of (1 - hazard_k)
   for k=0..r-1 (equals survival^r for constant hazard). Must extend to
   (R+1) + (H-1) so inner mu lookahead never indexes past the array. */
const rolloutWeightsOf = (opts: WireScoreOptions): readonly number[] => {
  const lastIndex = WIRE_ROLLOUT_STEPS + WIRE_BASE_POLICY_HORIZON + 1;
  const weights = [1];
  for (let r = 1; r <= lastIndex; r += 1) weights.push(weights[r - 1]! * (1 - hazardAt(opts, r - 1)));
  return weights;
};

/* Expected cost of repeating one candidate for H turns from scalar pool life. */
const pinnedHorizonCostUsd = (
  a: WireCandidateEval, initialLife: number, baseOffset: number, rc: RolloutCtx,
): number => {
  const w0 = rc.weights[baseOffset] ?? 1;
  let life = initialLife;
  let total = 0;
  for (let r = 0; r < WIRE_BASE_POLICY_HORIZON; r += 1) {
    const m = missAtOffset(rc.opts, baseOffset + r, Math.max(0, life - a.queueWaitSec));
    total += (rc.weights[baseOffset + r]! / w0) * expectedTurnCostUsd(a, m);
    life = nextPoolLifeSec(a, life, m);
  }
  return total;
};

/* Fixed base policy mu shared by ALL candidates (Bertsekas rollout requires a
   common mu): greedy over H-turn lookahead on pool life PLUS pool-switch charge
   from prevPool, so mu cannot hop pools inside rollout for free. */
const pickBaseAction = (
  evals: readonly WireCandidateEval[], lives: readonly number[], prevPool: number, baseOffset: number, rc: RolloutCtx,
): number => {
  let best = 0;
  let bestCost = Infinity;
  for (let j = 0; j < evals.length; j += 1) {
    const ev = evals[j]!;
    const cost = pinnedHorizonCostUsd(ev, lives[ev.poolIndex]!, baseOffset, rc) + rc.opts.poolSwitchCostUsd(prevPool, ev.poolIndex);
    if (cost < bestCost - 1e-12) { best = j; bestCost = cost; }
  }
  return best;
};

type BaseStepResult = { ev: WireCandidateEval; turnCostUsd: number; switchCostUsd: number; missProb: number };

const baseStep = (
  evals: readonly WireCandidateEval[], lives: readonly number[], prevPool: number, turnOffset: number, rc: RolloutCtx,
): BaseStepResult => {
  const ev = evals[pickBaseAction(evals, lives, prevPool, turnOffset, rc)]!;
  const missProb = missAtOffset(rc.opts, turnOffset, Math.max(0, lives[ev.poolIndex]! - ev.queueWaitSec));
  return { ev, turnCostUsd: expectedTurnCostUsd(ev, missProb), switchCostUsd: rc.opts.poolSwitchCostUsd(prevPool, ev.poolIndex), missProb };
};

const advanceVector = (lives: readonly number[], a: WireCandidateEval, missProb: number): number[] =>
  lives.map((life, p) => (p !== a.poolIndex ? Math.max(0, life - a.wallAdvanceSec) : nextPoolLifeSec(a, life, missProb)));

const rolloutLoopUsd = (
  evals: readonly WireCandidateEval[], initialLives: readonly number[], startPool: number, rc: RolloutCtx,
): { total: number; lives: number[]; prevPool: number } => {
  let lives = [...initialLives];
  let prevPool = startPool;
  let total = 0;
  for (let r = 1; r <= WIRE_ROLLOUT_STEPS; r += 1) {
    const step = baseStep(evals, lives, prevPool, r, rc);
    total += rc.weights[r]! * (step.turnCostUsd + step.switchCostUsd);
    lives = advanceVector(lives, step.ev, step.missProb);
    prevPool = step.ev.poolIndex;
  }
  return { total, lives, prevPool };
};

/* Deterministic mean-field rollout of base policy mu after action i. Weights
   on r-th future turn = P(session reaches global turn r+1): pure-$ */
const rolloutBasePolicyUsd = (
  evals: readonly WireCandidateEval[], initialLives: readonly number[], startPool: number, opts: WireScoreOptions,
): number => {
  const key = `${startPool}|${initialLives.join(',')}`;
  const hit = opts.rolloutCache?.get(key);
  if (hit !== undefined) return hit;
  const rc: RolloutCtx = { opts, weights: rolloutWeightsOf(opts) };
  const run = rolloutLoopUsd(evals, initialLives, startPool, rc);
  const end = baseStep(evals, run.lives, run.prevPool, WIRE_ROLLOUT_STEPS + 1, rc);
  const tailWeight = (rc.weights[WIRE_ROLLOUT_STEPS + 1] ?? 0) / Math.max(hazardAt(opts, WIRE_ROLLOUT_STEPS), WIRE_TAIL_MIN_TERM_PROB);
  /* Tail charges steady-state per-turn cost only: a one-time pool-switch fee
     must never be multiplied into every remaining turn of the session. */
  const value = run.total + tailWeight * end.turnCostUsd;
  opts.rolloutCache?.set(key, value);
  return value;
};

export const scoreWireCandidate = (
  evals: readonly WireCandidateEval[], index: number, opts: WireScoreOptions,
): number => {
  const a = evals[index]!;
  return a.costNowUsd + opts.poolSwitchCostUsd(opts.incumbentPool, a.poolIndex)
    + rolloutBasePolicyUsd(evals, a.poolLivesAfterSec, a.poolIndex, opts);
};

export const scoreWireCandidates = (evals: readonly WireCandidateEval[], opts: WireScoreOptions): number[] => {
  const shared: WireScoreOptions = { ...opts, rolloutCache: opts.rolloutCache ?? new Map() };
  return evals.map((_, i) => scoreWireCandidate(evals, i, shared));
};

export const bestOnPool = (evals: readonly WireCandidateEval[], scores: readonly number[], pool: number, fallback: number): number => {
  let best = fallback;
  let bestScore = Infinity;
  for (let i = 0; i < evals.length; i += 1) {
    if (evals[i]!.poolIndex === pool && scores[i]! < bestScore - 1e-12) { best = i; bestScore = scores[i]!; }
  }
  return best;
};

/* Pick the lowest expected-cost candidate unless the best candidate is on a
   different pool than the incumbent and fails the Schmitt gate: switch only if
   it beats the best candidate ON the incumbent pool by margin. margin is a
   fraction of ONE typical baseline turn cost (not whole-session sum) so the
   noise gate is horizon-invariant. */
export type WireGateDetail = {
  readonly scores: number[];
  readonly bestIndex: number;
  readonly refIndex: number;
  readonly turnCostUsd: number;
  readonly gateScoreUsd: number;
  readonly chosenIndex: number;
};

/* Pure gate arithmetic over precomputed rollout scores: shared by chooseWireAction
   and UI inspectors so displayed thresholds match the decision bit-for-bit. */
export const wireGateFromScores = (
  evals: readonly WireCandidateEval[], scores: readonly number[], opts: WireScoreOptions & {
    readonly baselineIndex: number;
    readonly margin: number;
  },
): WireGateDetail => {
  const base = evals[opts.baselineIndex]!;
  let best = 0;
  for (let i = 1; i < scores.length; i += 1) if (scores[i]! < scores[best]!) best = i;
  const bLife = Math.max(0, base.poolLivesAfterSec[base.poolIndex]! - base.queueWaitSec);
  const turnCost = expectedTurnCostUsd(base, opts.missProbAtLife(bLife));
  /* Schmitt gate: switch only if another pool beats the best candidate ON the
     incumbent pool (switch charge already in scores). */
  const ref = bestOnPool(evals, scores, opts.incumbentPool, opts.baselineIndex);
  const gate = scores[ref]! - opts.margin * turnCost - 1e-12;
  return { scores: [...scores], bestIndex: best, refIndex: ref, turnCostUsd: turnCost, gateScoreUsd: gate, chosenIndex: best !== ref && scores[best]! < gate ? best : ref };
};

export const chooseWireAction = (
  evals: readonly WireCandidateEval[], opts: WireScoreOptions & {
    readonly baselineIndex: number;
    readonly margin: number;
  },
): number => {
  const scores = scoreWireCandidates(evals, opts);
  return wireGateFromScores(evals, scores, opts).chosenIndex;
};
