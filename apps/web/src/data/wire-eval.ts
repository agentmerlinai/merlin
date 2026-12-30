/* Browser- and Node-safe stateful evaluation for the wire-gap Decision-A router.
   Single source of truth for candidate evaluation, pool topology, survival
   quadrature, and budget-filtered rollout selection shared by the replay
   simulator (scripts/simulate-public-cache.ts) and the routing-page lab island.
   No node:* imports. Pricing arithmetic belongs to priceStatefulTurn. */
import {
  ESTIMATION_DEFAULTS, cacheWriteRefreshFloorMs, cloneCacheState, createCacheState, priceStatefulTurn,
  type CacheState, type CacheTurnFacts, type CacheTurnOutcome, type EstimationInputs, type TurnPrice,
} from './batch-estimation.ts';
import type { ProviderProfile, Route } from './batch-catalog-shared.ts';
import type { Step } from './batch-workloads.ts';
import {
  DEFAULT_WIRE_MIN_MARGIN, WIRE_GAP_EDGES_SECONDS, WIRE_POOL_SWITCH_KAPPA, chooseWireAction, scoreWireCandidate, wireCandidates, wireGapFeatures,
  wireGateFromScores, type WireActionCandidate, type WireCandidateEval, type WireGapFeatures, type WireGapModel, type WireTrigger,
} from './wire-router.ts';

export type WireEvalSettings = {
  readonly pricingDate: string;
  readonly deadlinePenaltyUsd: number;
  readonly batchCacheScale: number;
  readonly tierWaitSeconds: Partial<Record<Route, number>>;
  readonly implicitTtlSeconds: number | undefined;
  readonly tokenScale: number;
  readonly outputScale: number;
  readonly staticScope: 'session' | 'harness';
  readonly openaiInstructions: 'developer' | 'top-level';
};

/* Mirrors simulate-public-cache.ts CLI defaults (pricing date, scales, waits). */
export const DEFAULT_WIRE_EVAL_SETTINGS: WireEvalSettings = {
  pricingDate: '2026-12-29',
  deadlinePenaltyUsd: 0.03,
  batchCacheScale: 1,
  tierWaitSeconds: {},
  implicitTtlSeconds: undefined,
  tokenScale: 1,
  outputScale: 1,
  staticScope: 'session',
  openaiInstructions: 'developer',
};

/* Canonical trace turn fields consumed by stateful cache pricing. */
export type WireReplayTurn = {
  session: string; lineageId: string; step: number; startMs: number; endMs: number;
  tot: number; out: number; diagCached: number; staticPrefixTokens: number;
  mutation: string | null; mutationCause: string | null; stepTrigger: string | null;
  lcpTokensVsPrevSameSession: number; lcpTokensRawO200k?: number; harness: string;
  roleTokens?: Record<string, number>;
};

export type WireWriteOpts = { writeId?: string; staticWriteId?: string; writeEnabled?: boolean };
export type WireTurnEval = {
  state: CacheState; outcome: CacheTurnOutcome; priced: TurnPrice; execEndMs: number; inputTokens: number;
};
export type PoolTopology = { pools: string[]; indexOf: Map<string, number>; minTokens: number[] };

export const durMs = (t: Pick<WireReplayTurn, 'startMs' | 'endMs'>): number => Math.max(0, t.endMs - t.startMs);
export const execEndOf = (outcome: CacheTurnOutcome, t: Pick<WireReplayTurn, 'startMs' | 'endMs'>): number =>
  outcome.execStartMs + durMs(t);

export const inputForSettings = (profileId: string, settings: WireEvalSettings): EstimationInputs => ({
  ...ESTIMATION_DEFAULTS, profileId, cacheMode: 'measured', pricingDate: settings.pricingDate,
  snapshotCostOverrideUsd: 0, deadlinePenaltyUsd: settings.deadlinePenaltyUsd,
  batchCacheScale: settings.batchCacheScale, tierWaitSeconds: { ...settings.tierWaitSeconds },
});
export const tierOf = (profile: ProviderProfile, route: Route) => profile.tiers.find((t) => t.id === route);

const isCompaction = (t: WireReplayTurn, prevT: WireReplayTurn | null): boolean =>
  t.mutationCause === 'compaction'
  || ((t.mutation === 'mutation' || t.mutation === 'switch') && prevT !== null && prevT.tot > 0 && t.tot < 0.6 * prevT.tot);
const o200kTokens = (t: WireReplayTurn): number => {
  const s = Object.values(t.roleTokens ?? {}).reduce((a, b) => a + Math.max(0, b), 0);
  return s > 0 ? s : Math.max(1, t.tot);
};
/* LCP arrives in o200k 16-token blocks floored down, while tot is source
   tokenizer tokens. Convert LCP via prior turn's o200k->target ratio; inside
   one block of rounding noise on an append turn the full prior prompt matches. */
const prefixCapOf = (t: WireReplayTurn, prevT: WireReplayTurn | null, inputTokens: number, tokenScale: number): number => {
  if (!prevT || prevT.session !== t.session) return 0;
  const rawLcp = t.lcpTokensRawO200k ?? t.lcpTokensVsPrevSameSession ?? 0;
  const prevInput = Math.max(1, Math.round(prevT.tot * tokenScale));
  const ratio = prevInput / o200kTokens(prevT);
  const lcpScaled = rawLcp * ratio;
  const cap = prevInput - lcpScaled <= 20 * ratio ? prevInput : Math.floor(lcpScaled);
  return Math.min(inputTokens, Math.max(0, cap));
};
const scaled = (t: WireReplayTurn, prevT: WireReplayTurn | null, tokenScale: number) => {
  const inputTokens = Math.max(1, Math.round(t.tot * tokenScale));
  const prefixTokens = prefixCapOf(t, prevT, inputTokens, tokenScale);
  const staticTokens = Math.min(inputTokens, Math.max(0, Math.round(t.staticPrefixTokens * tokenScale)));
  return { inputTokens, prefixTokens, staticTokens };
};
const isGpt62Plus = (modelId: string): boolean => {
  const m = /gpt-6\.(\d+)/.exec(modelId);
  return m !== null && Number(m[1]) >= 2;
};
type FactOpts = { submittedStartMs: number; writeId?: string; staticWriteId?: string; writeEnabled?: boolean; prevT: WireReplayTurn | null };
const factsOf = (t: WireReplayTurn, profile: ProviderProfile, o: FactOpts, settings: WireEvalSettings): CacheTurnFacts => {
  const s = scaled(t, o.prevT, settings.tokenScale);
  const trailing = settings.openaiInstructions === 'top-level' && isGpt62Plus(profile.modelId) ? s.staticTokens : 0;
  return {
    submittedStartMs: o.submittedStartMs, inputTokens: s.inputTokens, prefixTokens: s.prefixTokens,
    prefixKey: t.lineageId || t.session,
    staticPrefixTokens: s.staticTokens,
    staticPrefixKey: settings.staticScope === 'harness' ? `${t.harness}|static:${512 * Math.floor(s.staticTokens / 512)}` : `${t.session}|static:${s.staticTokens}`,
    compaction: isCompaction(t, o.prevT), writeId: o.writeId, staticWriteId: o.staticWriteId,
    writeEnabled: o.writeEnabled, trailingUncachedTokens: trailing, implicitTtlSeconds: settings.implicitTtlSeconds,
  };
};
const stepOf = (t: WireReplayTurn, prevT: WireReplayTurn | null, settings: WireEvalSettings): Step => ({
  id: 'public', workload: 'triage', label: t.session,
  inputTokens: Math.max(1, Math.round(t.tot * settings.tokenScale)), outputTokens: Math.max(0, Math.round(t.out * settings.outputScale)),
  liveCache: 0, batchCache: 0, newTokenShare: 0,
  toolSeconds: prevT ? Math.max(0, (t.startMs - prevT.endMs) / 1000) : 0,
  taskBoundary: t.stepTrigger === 'user',
});

/* Advances `base` in place: pass cloneCacheState copies for alternatives. */
export const evalWireTurn = (
  base: CacheState, profile: ProviderProfile, route: Route, t: WireReplayTurn, prevT: WireReplayTurn | null,
  submittedStartMs: number, o: WireWriteOpts, settings: WireEvalSettings = DEFAULT_WIRE_EVAL_SETTINGS,
): WireTurnEval => {
  const facts = factsOf(t, profile, { submittedStartMs, prevT, ...o }, settings);
  const { outcome, priced } = priceStatefulTurn(base, profile, route, stepOf(t, prevT, settings), facts, inputForSettings(profile.id, settings), false, 0);
  return { state: base, outcome, priced, execEndMs: execEndOf(outcome, t), inputTokens: facts.inputTokens };
};

/* Pool wall-clock life (seconds of best-entry life beyond atMs) — never mixes queue
   waits into stored state; callers subtract queueWaitSec at the moment of reading. */
export const poolWallLifeSec = (after: CacheState, profileId: string, pool: string, minTokens: number, atMs: number): number => {
  const prefix = `${profileId}|${pool}|`;
  let maxExpiry = atMs;
  for (const [k, entries] of after) {
    if (!k.startsWith(prefix)) continue;
    for (const e of entries) if (e.expiryMs > atMs && e.prefixTokens >= minTokens) maxExpiry = Math.max(maxExpiry, e.expiryMs);
  }
  return (maxExpiry - atMs) / 1000;
};

const poolTopoByProfile = new Map<string, PoolTopology>();
export const poolTopologyOf = (profile: ProviderProfile): PoolTopology => {
  const cached = poolTopoByProfile.get(profile.id);
  if (cached) return cached;
  const pools = [...new Set(profile.tiers.map((t) => t.cachePool ?? 'shared'))];
  const minTokens = pools.map((p) => profile.tiers.find((t) => (t.cachePool ?? 'shared') === p)!.cache.minTokens ?? 0);
  const topo = { pools, indexOf: new Map(pools.map((p, i) => [p, i])), minTokens };
  poolTopoByProfile.set(profile.id, topo);
  return topo;
};
export const livePoolIndexOf = (profile: ProviderProfile, topo: PoolTopology = poolTopologyOf(profile)): number =>
  topo.indexOf.get(tierOf(profile, 'live')!.cachePool ?? 'shared')!;

/* Expected idle gap E[G] = integral of P(G>t) by trapezoidal quadrature. */
export const expectedIdleGapSec = (missProbAtLife: (s: number) => number): number => {
  const edges = WIRE_GAP_EDGES_SECONDS;
  let area = 0;
  for (let i = 1; i < edges.length; i += 1) {
    area += 0.5 * (missProbAtLife(edges[i - 1]!) + missProbAtLife(edges[i]!)) * (edges[i]! - edges[i - 1]!);
  }
  const last = edges[edges.length - 1]!;
  return area + missProbAtLife(last) * last;
};

/* Continuation priced on candidate's route/write TTLs with prefix = full input. */
const continuationRouteCost = (
  after: CacheState | null, profile: ProviderProfile, route: Route, writeOpts: WireWriteOpts,
  stepTurn: WireReplayTurn, prevT: WireReplayTurn | null, arrivalMs: number, settings: WireEvalSettings,
): { costUsd: number; freshPoolLifeSec: number } => {
  const base = after ? cloneCacheState(after) : createCacheState();
  const inputTokens = Math.max(1, Math.round(stepTurn.tot * settings.tokenScale));
  const facts = { ...factsOf(stepTurn, profile, { submittedStartMs: arrivalMs, prevT, ...writeOpts }, settings), inputTokens, prefixTokens: inputTokens };
  const { outcome, priced } = priceStatefulTurn(base, profile, route, stepOf(stepTurn, prevT, settings), facts, inputForSettings(profile.id, settings), false, 0);
  const tier = tierOf(profile, route)!;
  const pool = tier.cachePool ?? 'shared';
  return { costUsd: priced.expectedCost, freshPoolLifeSec: poolWallLifeSec(base, profile.id, pool, tier.cache.minTokens, outcome.execStartMs + durMs(stepTurn)) };
};

/* Turn 1 exact; continuation per-turn hit/miss costs from candidate's own pool
   (nextCostHit/Miss priced at G=0 on post-turn vs empty state). freshLifeSec comes
   from the real post-miss-write pool state; floorLifeSec from write refresh floor. */
export const candidateWireEval = (
  ev: WireTurnEval, profile: ProviderProfile, cand: WireWriteOpts & { route: Route }, stepTurn: WireReplayTurn, prevT: WireReplayTurn | null,
  submitted: number, topo: PoolTopology, meanGapSec: number, settings: WireEvalSettings = DEFAULT_WIRE_EVAL_SETTINGS,
): WireCandidateEval => {
  const tier = tierOf(profile, cand.route)!;
  const durSec = durMs(stepTurn) / 1000;
  const queueWaitSec = (ev.outcome.execStartMs - submitted) / 1000;
  const hit = continuationRouteCost(ev.state, profile, cand.route, cand, stepTurn, prevT, ev.execEndMs, settings);
  const miss = continuationRouteCost(null, profile, cand.route, cand, stepTurn, prevT, ev.execEndMs, settings);
  return {
    costNowUsd: ev.priced.expectedCost, nextCostHitUsd: hit.costUsd, nextCostMissUsd: miss.costUsd,
    poolIndex: topo.indexOf.get(tier.cachePool ?? 'shared')!,
    poolLivesAfterSec: topo.pools.map((p, q) => poolWallLifeSec(ev.state, profile.id, p, topo.minTokens[q]!, ev.execEndMs)),
    freshLifeSec: miss.freshPoolLifeSec,
    floorLifeSec: Math.max(0, cacheWriteRefreshFloorMs(tier, cand.writeId, inputForSettings(profile.id, settings), settings.implicitTtlSeconds) / 1000 - durSec),
    queueWaitSec, wallAdvanceSec: queueWaitSec + durSec + meanGapSec,
  };
};

export type WireDecisionInput = {
  readonly profile: ProviderProfile;
  readonly state: CacheState;
  readonly t: WireReplayTurn;
  readonly prevT: WireReplayTurn | null;
  readonly submittedMs: number;
  readonly durMsEst: number;
  readonly outEst: number;
  readonly priorIdleGapSec: number;
  readonly pastIdleGapsSec: readonly number[];
  readonly model: WireGapModel;
  readonly settings?: WireEvalSettings;
  readonly margin?: number;
  readonly kappa?: number;
  readonly incumbentPool?: number;
  readonly sessionWaitBudgetSec?: number;
  readonly usedFrozenWaitSec?: number;
};

export type WireDecisionResult = {
  readonly candidates: WireActionCandidate[];
  readonly baselineIndex: number;
  readonly features: WireGapFeatures;
  readonly terminalProb: number;
  readonly missProbAtLife: (lifeSec: number) => number;
  readonly meanGapSec: number;
  readonly poolTopology: PoolTopology;
  readonly livePoolIndex: number;
  readonly incumbentPool: number;
  readonly kappa: number;
  readonly margin: number;
  readonly recreatePremiumUsd: number;
  readonly poolSwitchCostUsd: (from: number, to: number) => number;
  readonly evals: WireCandidateEval[];
  readonly candEvals: WireTurnEval[];
  readonly allowedIndices: number[];
  readonly subEvals: WireCandidateEval[];
  readonly scores: number[];
  readonly chosenSubIndex: number;
  readonly chosenIndex: number;
  readonly rawBestSubIndex: number;
  readonly refSubIndex: number;
  readonly gateScoreUsd: number;
  readonly turnCostUsd: number;
  readonly gateOpened: boolean;
};

/* Full Decision-A step: price candidates on cloned cache state, filter optional
   session wait budget, run common-mu rollout + Schmitt gate on the permitted set.
   `state` is never mutated. Pure-$ by default (no budget cap, kappa=0.2). */
export const evaluateWireDecision = (input: WireDecisionInput): WireDecisionResult => {
  const settings = input.settings ?? DEFAULT_WIRE_EVAL_SETTINGS;
  const kappa = input.kappa ?? WIRE_POOL_SWITCH_KAPPA;
  const margin = input.margin ?? DEFAULT_WIRE_MIN_MARGIN;
  const budgetSec = input.sessionWaitBudgetSec ?? 0;
  const usedFrozen = input.usedFrozenWaitSec ?? 0;
  const { profile, model, t } = input;
  const { state, prevT, submittedMs } = input;
  const features = wireGapFeatures({
    trigger: t.stepTrigger === 'user' ? 'user' : 'tool',
    priorIdleGapSec: input.priorIdleGapSec,
    pastIdleGapsSec: input.pastIdleGapsSec,
  });
  const scoringTurn: WireReplayTurn = { ...t, startMs: submittedMs, endMs: submittedMs + input.durMsEst, out: input.outEst };
  const { candidates, baselineIndex } = wireCandidates(profile, { includeStaticMixed: t.staticPrefixTokens > 0 });
  const candEvals = candidates.map((c) => evalWireTurn(cloneCacheState(state), profile, c.route, scoringTurn, prevT, submittedMs, c, settings));
  const missProbAtLife = (lifeSec: number): number => model.lookupMissProb(features, lifeSec);
  const meanGapSec = expectedIdleGapSec(missProbAtLife);
  const topo = poolTopologyOf(profile);
  const livePool = livePoolIndexOf(profile, topo);
  const incumbentPool = input.incumbentPool ?? livePool;
  const evals = candEvals.map((ev, i) => candidateWireEval(ev, profile, candidates[i]!, scoringTurn, prevT, submittedMs, topo, meanGapSec, settings));
  const allowedIndices = candidates.map((_, i) => i).filter((i) => {
    if (budgetSec <= 0) return true;
    const tier = tierOf(profile, candidates[i]!.route)!;
    return !tier.freezeWhileWaiting || usedFrozen + candEvals[i]!.priced.waitSeconds <= budgetSec;
  });
  const subEvals = allowedIndices.map((i) => evals[i]!);
  const recreatePremium = Math.max(0, evals[baselineIndex]!.nextCostMissUsd - evals[baselineIndex]!.nextCostHitUsd);
  const poolSwitchCostUsd = (from: number, to: number): number => (from === to ? 0 : kappa * recreatePremium);
  const scoreOpts = {
    missProbAtLife, terminalProb: model.terminalProbability(features.trigger),
    poolSwitchCostUsd, incumbentPool,
  };
  const subBaseline = allowedIndices.indexOf(baselineIndex);
  const scores = subEvals.map((_, i) => scoreWireCandidate(subEvals, i, scoreOpts));
  const gate = wireGateFromScores(subEvals, scores, { ...scoreOpts, baselineIndex: subBaseline, margin });
  const chosenIndex = allowedIndices[gate.chosenIndex]!;
  return {
    candidates, baselineIndex, features, terminalProb: scoreOpts.terminalProb, missProbAtLife, meanGapSec,
    poolTopology: topo, livePoolIndex: livePool, incumbentPool, kappa, margin,
    recreatePremiumUsd: recreatePremium, poolSwitchCostUsd, evals, candEvals, allowedIndices, subEvals,
    scores: gate.scores, chosenSubIndex: gate.chosenIndex, chosenIndex,
    rawBestSubIndex: gate.bestIndex, refSubIndex: gate.refIndex, gateScoreUsd: gate.gateScoreUsd,
    turnCostUsd: gate.turnCostUsd, gateOpened: gate.chosenIndex !== gate.bestIndex,
  };
};

/* Narrow helper for UI labels keyed by trigger kind. */
export const wireTriggerOf = (t: Pick<WireReplayTurn, 'stepTrigger'>): WireTrigger => (t.stepTrigger === 'user' ? 'user' : 'tool');
export { chooseWireAction };
