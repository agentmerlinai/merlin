/* Browser- and Node-safe stateful evaluation for the wire-gap Decision-A router.
   Single source of truth for candidate evaluation, pool topology, survival
   quadrature, and budget-filtered rollout selection shared by the replay
   simulator (scripts/simulate-public-cache.ts) and the routing-page lab island.
   No node:* imports. Pricing arithmetic belongs to priceStatefulTurn. */
import {
  ESTIMATION_DEFAULTS, cacheWriteRefreshFloorMs, cloneCacheState, createCacheState, priceStatefulTurn, sessionPoolWallLifeSec,
  type CacheState, type CacheTurnFacts, type CacheTurnOutcome, type EstimationInputs, type TurnPrice,
} from './batch-estimation.ts';
import type { ProviderProfile, Route } from './batch-catalog-shared.ts';
import type { Step } from './batch-workloads.ts';
import {
  DEFAULT_WIRE_MIN_MARGIN, GAP_WINDOW, PRIOR_GAP_BAND_EDGES, WIRE_GAP_EDGES_SECONDS, WIRE_POOL_SWITCH_KAPPA,
  chooseWireAction, medianOf, scoreWireCandidates, wireCandidates, wireGapBandOf, wireGapFeatures,
  wireGateFromScores, type WireActionCandidate, type WireCandidateEval, type WireScoreOptions, type WireGateDetail, type WireGapFeatures, type WireGapModel, type WireTrigger,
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

export type WireLineageClock = { readyMs: number; gapsSec: number[]; poolIndex?: number };

export const wireArrivalMs = (
  clock: WireLineageClock | undefined, prevTrace: WireReplayTurn | undefined | null, t: WireReplayTurn,
): number => {
  if (!clock || !prevTrace) return t.startMs;
  return clock.readyMs + Math.max(0, t.startMs - prevTrace.endMs);
};

export const advanceWireClock = (
  clock: WireLineageClock | undefined, execEndMs: number, submittedMs: number,
): WireLineageClock => {
  const gapsSec = clock
    ? [...clock.gapsSec.slice(-(GAP_WINDOW - 1)), Math.max(0, (submittedMs - clock.readyMs) / 1000)]
    : [];
  return { readyMs: execEndMs, gapsSec, poolIndex: clock?.poolIndex };
};

export const causalDurationMs = (pastDurMs: readonly number[]): number => medianOf(pastDurMs) || 15_000;
export const causalOutTokens = (pastOuts: readonly number[]): number => Math.max(1, Math.round(medianOf(pastOuts) || 512));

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

/* Session-readable pool life at atMs — single source in batch-estimation so
   key namespacing stays in one module. Callers subtract queue wait at read. */
const poolLifeForFacts = (
  state: CacheState, profileId: string, pool: string, facts: CacheTurnFacts,
  minTokens: number, atMs: number,
): number => sessionPoolWallLifeSec(state, profileId, pool, facts, minTokens, atMs);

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
  const freshLife = poolLifeForFacts(base, profile.id, pool, facts, tier.cache.minTokens, outcome.execStartMs + durMs(stepTurn));
  return { costUsd: priced.expectedCost, freshPoolLifeSec: freshLife };
};

/* Turn 1 exact; continuation per-turn hit/miss costs from candidate's own pool
   (nextCostHit/Miss priced at G=0 on post-turn vs empty state). freshLifeSec comes
   from the real post-miss-write pool state; floorLifeSec from write refresh floor. */
/* Read-only candidates never write on a miss: floor life is 0. */
const floorLifeSecOf = (
  profile: ProviderProfile, tier: NonNullable<ReturnType<typeof tierOf>>,
  cand: WireWriteOpts, settings: WireEvalSettings, durSec: number,
): number => cand.writeEnabled !== false
  ? Math.max(0, cacheWriteRefreshFloorMs(tier, cand.writeId, inputForSettings(profile.id, settings), settings.implicitTtlSeconds) / 1000 - durSec)
  : 0;

export const candidateWireEval = (
  ev: WireTurnEval, profile: ProviderProfile, cand: WireWriteOpts & { route: Route }, stepTurn: WireReplayTurn, prevT: WireReplayTurn | null,
  submitted: number, topo: PoolTopology, meanGapSec: number, settings: WireEvalSettings = DEFAULT_WIRE_EVAL_SETTINGS,
): WireCandidateEval => {
  const tier = tierOf(profile, cand.route)!;
  const durSec = durMs(stepTurn) / 1000;
  const queueWaitSec = (ev.outcome.execStartMs - submitted) / 1000;
  const hit = continuationRouteCost(ev.state, profile, cand.route, cand, stepTurn, prevT, ev.execEndMs, settings);
  const miss = continuationRouteCost(null, profile, cand.route, cand, stepTurn, prevT, ev.execEndMs, settings);
  const facts = factsOf(stepTurn, profile, { submittedStartMs: submitted, prevT, ...cand }, settings);
  const floorSec = floorLifeSecOf(profile, tier, cand, settings, durSec);
  return {
    costNowUsd: ev.priced.expectedCost, nextCostHitUsd: hit.costUsd, nextCostMissUsd: miss.costUsd,
    poolIndex: topo.indexOf.get(tier.cachePool ?? 'shared')!,
    poolLivesAfterSec: topo.pools.map((p, q) => poolLifeForFacts(ev.state, profile.id, p, facts, topo.minTokens[q]!, ev.execEndMs)),
    freshLifeSec: miss.freshPoolLifeSec, floorLifeSec: floorSec,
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
  readonly terminalProbAt: (turnOffset: number) => number;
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

type PricingPack = {
  settings: WireEvalSettings; scoringTurn: WireReplayTurn; topo: PoolTopology;
  candidates: WireActionCandidate[]; baselineIndex: number; meanGapSec: number; livePoolIndex: number;
  candEvals: WireTurnEval[]; evals: WireCandidateEval[];
};

const priceDecisionCandidates = (
  input: WireDecisionInput, settings: WireEvalSettings, missProbAtLife: (s: number) => number,
): PricingPack => {
  const { profile, state, prevT, submittedMs } = input;
  const scoringTurn: WireReplayTurn = { ...input.t, startMs: submittedMs, endMs: submittedMs + input.durMsEst, out: input.outEst };
  const { candidates, baselineIndex } = wireCandidates(profile, { includeStaticMixed: input.t.staticPrefixTokens > 0 });
  const candEvals = candidates.map((c) => evalWireTurn(cloneCacheState(state), profile, c.route, scoringTurn, prevT, submittedMs, c, settings));
  const meanGapSec = expectedIdleGapSec(missProbAtLife);
  const topo = poolTopologyOf(profile);
  const evals = candEvals.map((ev, i) => candidateWireEval(ev, profile, candidates[i]!, scoringTurn, prevT, submittedMs, topo, meanGapSec, settings));
  return { settings, scoringTurn, topo, candidates, baselineIndex, meanGapSec, livePoolIndex: livePoolIndexOf(profile, topo), candEvals, evals };
};

/* Cold start = no live cache entry readable by THIS lineage's keys in any
   pool. Physical cache test (not gap count) handles resumed sessions too. */
const isColdSession = (
  input: WireDecisionInput, settings: WireEvalSettings, topo: PoolTopology,
): boolean => {
  const { profile, state, prevT, submittedMs } = input;
  const facts = factsOf(input.t, profile, { submittedStartMs: submittedMs, prevT }, settings);
  return topo.pools.every((pool, q) => poolLifeForFacts(state, profile.id, pool, facts, topo.minTokens[q]!, submittedMs) <= 0);
};

const allowedWireIndices = (input: WireDecisionInput, pack: PricingPack): number[] => {
  const budgetSec = input.sessionWaitBudgetSec ?? 0;
  const usedFrozen = input.usedFrozenWaitSec ?? 0;
  return pack.candidates.map((_, i) => i).filter((i) => {
    if (budgetSec <= 0) return true;
    const tier = tierOf(input.profile, pack.candidates[i]!.route)!;
    return !tier.freezeWhileWaiting || usedFrozen + pack.candEvals[i]!.priced.waitSeconds <= budgetSec;
  });
};

const runSubGate = (
  pack: PricingPack, allowedIndices: number[], incumbentPool: number, kappa: number, margin: number,
  scoreBase: Pick<WireScoreOptions, 'missProbAtLife' | 'missProbAtStep' | 'terminalProb' | 'terminalProbAt'>,
): { poolSwitchCostUsd: (f: number, t: number) => number; recreatePremium: number; subEvals: WireCandidateEval[]; gate: WireGateDetail } => {
  const recreatePremium = Math.max(0, pack.evals[pack.baselineIndex]!.nextCostMissUsd - pack.evals[pack.baselineIndex]!.nextCostHitUsd);
  const poolSwitchCostUsd = (from: number, to: number): number => (from === to ? 0 : kappa * recreatePremium);
  const subEvals = allowedIndices.map((i) => pack.evals[i]!);
  const scoreOpts: WireScoreOptions = { ...scoreBase, poolSwitchCostUsd, incumbentPool, rolloutCache: new Map() };
  const subBaseline = allowedIndices.indexOf(pack.baselineIndex);
  const scores = scoreWireCandidates(subEvals, scoreOpts);
  const gate = wireGateFromScores(subEvals, scores, { ...scoreOpts, baselineIndex: subBaseline, margin });
  return { poolSwitchCostUsd, recreatePremium, subEvals, gate };
};

/* Full Decision-A step: price candidates on cloned cache state, filter optional
   session wait budget, run common-mu rollout + Schmitt gate on the permitted set.
   `state` is never mutated. Pure-$ by default (no budget cap, kappa=0.2). */
const decisionResultOf = (
  pack: PricingPack, features: WireGapFeatures, missProbAtLife: WireDecisionResult['missProbAtLife'],
  terminalProbAt: (k: number) => number, ctx: { allowedIndices: number[]; incumbentPool: number; kappa: number; margin: number },
  missProbAtStep?: WireScoreOptions['missProbAtStep'],
): WireDecisionResult => {
  const { allowedIndices, incumbentPool, kappa, margin } = ctx;
  const { poolSwitchCostUsd, recreatePremium, subEvals, gate } = runSubGate(pack, allowedIndices, incumbentPool, kappa, margin, { missProbAtLife, missProbAtStep, terminalProb: terminalProbAt(0), terminalProbAt });
  const chosenIndex = allowedIndices[gate.chosenIndex]!;
  return {
    candidates: pack.candidates, baselineIndex: pack.baselineIndex, features, terminalProb: terminalProbAt(0), terminalProbAt, missProbAtLife,
    meanGapSec: pack.meanGapSec, poolTopology: pack.topo, livePoolIndex: pack.livePoolIndex,
    incumbentPool, kappa, margin, recreatePremiumUsd: recreatePremium, poolSwitchCostUsd, evals: pack.evals, candEvals: pack.candEvals,
    allowedIndices, subEvals, scores: gate.scores, chosenSubIndex: gate.chosenIndex, chosenIndex,
    rawBestSubIndex: gate.bestIndex, refSubIndex: gate.refIndex, gateScoreUsd: gate.gateScoreUsd,
    turnCostUsd: gate.turnCostUsd, gateOpened: gate.chosenIndex !== gate.bestIndex,
  };
};

/* Future rollout turns are not anchored to the just-observed pause: mean-revert
   priorGapBand toward the model's expected-gap band (half-life 1 turn). LODO
   train+test gain at 3h queue; cold sessions keep trigger-marginal survival. */
const progressedMissProbFn = (
  model: WireGapModel, features: WireGapFeatures, meanGapSec: number, cold: boolean,
): WireScoreOptions['missProbAtStep'] => {
  if (cold) return undefined;
  const eqBand = wireGapBandOf(meanGapSec, PRIOR_GAP_BAND_EDGES);
  return (offset, life) => {
    if (life <= 0) return 1;
    const w = 1 - 0.5 ** offset;
    const pg = Math.round(features.priorGapBand + (eqBand - features.priorGapBand) * w);
    return model.lookupMissProb({ ...features, priorGapBand: pg }, life);
  };
};

export const evaluateWireDecision = (input: WireDecisionInput): WireDecisionResult => {
  const settings = input.settings ?? DEFAULT_WIRE_EVAL_SETTINGS;
  const { model, t } = input;
  const features = wireGapFeatures({ trigger: t.stepTrigger === 'user' ? 'user' : 'tool', priorIdleGapSec: input.priorIdleGapSec, pastIdleGapsSec: input.pastIdleGapsSec });
  const topo = poolTopologyOf(input.profile);
  const cold = isColdSession(input, settings, topo);
  const missProbAtLife = cold
    ? (lifeSec: number): number => model.lookupTriggerSurvival(features.trigger, lifeSec)
    : (lifeSec: number): number => model.lookupMissProb(features, lifeSec);
  /* Decision for the turn at lineage index N faces exit hazard of the gap
     AFTER that turn: k=0 hazard is for turnIndex N. */
  const baseTurnIndex = input.pastIdleGapsSec.length;
  const terminalProbAt = (turnOffset: number): number => model.terminalProbability(features.trigger, baseTurnIndex + turnOffset);
  const pack = priceDecisionCandidates(input, settings, missProbAtLife);
  /* Cold start has no warm incumbent: no kappa rebuild charge or Schmitt margin. */
  const kappa = cold ? 0 : (input.kappa ?? WIRE_POOL_SWITCH_KAPPA), margin = cold ? 0 : (input.margin ?? DEFAULT_WIRE_MIN_MARGIN);
  const ctx = { allowedIndices: allowedWireIndices(input, pack), incumbentPool: input.incumbentPool ?? pack.livePoolIndex, kappa, margin };
  return decisionResultOf(pack, features, missProbAtLife, terminalProbAt, ctx, progressedMissProbFn(model, features, pack.meanGapSec, cold));
};

export type WireConversationCandidate = WireActionCandidate;

/* A serializable decision snapshot plus the realized commit for one turn.
   costNowUsd/queueWaitSec are realized; decision* fields price the estimator's
   scoring turn and feed the inspector without replaying the decision. */
export type WireConversationRow = {
  readonly turnIndex: number;
  readonly session: string;
  readonly lineageId: string;
  readonly stepTrigger: string | null;
  readonly submittedMs: number;
  readonly priorIdleGapSec: number;
  readonly pastIdleGapsSec: readonly number[];
  readonly chosenIndex: number;
  readonly chosenLabelRoute: Route;
  readonly chosenWriteId?: string;
  readonly chosenStaticWriteId?: string;
  readonly writeEnabled?: boolean;
  readonly poolIndex: number;
  readonly incumbentPool: number;
  readonly switchedPool: boolean;
  readonly kappa: number;
  readonly margin: number;
  readonly costNowUsd: number;
  readonly queueWaitSec: number;
  readonly decisionCostNowUsd: number;
  readonly decisionQueueWaitSec: number;
  readonly missProbAtLife: number;
  readonly scores: readonly number[];
  readonly candidates: readonly WireConversationCandidate[];
  readonly candidateRoutes: readonly Route[];
  readonly candidateWriteIds: readonly (string | undefined)[];
  readonly candidateStaticWriteIds: readonly (string | undefined)[];
  readonly candidateWriteEnabled: readonly (boolean | undefined)[];
  /* Aligned with candidates: estimator cost-now and pool per candidate, so the
     inspector decomposes Q scores without replaying the decision. */
  readonly candidateCostNowUsd: readonly number[];
  readonly candidatePoolIndices: readonly number[];
  readonly allowedIndices: readonly number[];
  readonly chosenSubIndex: number;
  readonly rawBestSubIndex: number;
  readonly refSubIndex: number;
  readonly baselineIndex: number;
  readonly livePoolIndex: number;
  readonly meanGapSec: number;
  readonly poolLivesAfterSec: readonly number[];
  readonly poolNames: readonly string[];
  readonly gateOpened: boolean;
  readonly gateScoreUsd: number;
  readonly turnCostUsd: number;
  readonly recreatePremiumUsd: number;
  readonly terminalProb: number;
};

export type WireConversationResult = {
  rows: WireConversationRow[];
  readonly totalCostUsd: number;
  readonly liveDefaultCostUsd: number;
  readonly savingsVsLivePct: number;
  readonly waitSecTotal: number;
  readonly readTokens: number;
  /* Same hit-rate numerator as the simulator's readTokens / totalTokens. */
  readonly hitTokens: number;
  readonly writeTokens: number;
  readonly ordinaryTokens: number;
  readonly totalTokens: number;
};

export type WireConversationOptions = {
  readonly profile: ProviderProfile;
  readonly turns: readonly WireReplayTurn[];
  readonly model: WireGapModel;
  readonly settings?: WireEvalSettings;
  readonly kappa?: number;
  readonly margin?: number;
  readonly sessionWaitBudgetSec?: number;
};
export type WireConversationOpts = WireConversationOptions;

type WireConversationContext = {
  readonly profile: ProviderProfile;
  readonly model: WireGapModel;
  readonly settings: WireEvalSettings;
  readonly kappa?: number;
  readonly margin?: number;
  readonly sessionWaitBudgetSec?: number;
};
type WireConversationCursor = {
  state: CacheState;
  clocks: Map<string, WireLineageClock>;
  prevTraceByLineage: Map<string, WireReplayTurn>;
  pastDurMs: number[];
  pastOuts: number[];
  frozenWaitBySession: Map<string, number>;
};
type WireConversationArrival = {
  readonly lineage: string;
  readonly clock: WireLineageClock | undefined;
  readonly prevT: WireReplayTurn | null;
  readonly submittedMs: number;
};

const newWireConversationCursor = (): WireConversationCursor => ({
  state: createCacheState(), clocks: new Map(), prevTraceByLineage: new Map(),
  pastDurMs: [], pastOuts: [], frozenWaitBySession: new Map(),
});
const conversationContextOf = (opts: WireConversationOptions): WireConversationContext => ({
  profile: opts.profile, model: opts.model, settings: opts.settings ?? DEFAULT_WIRE_EVAL_SETTINGS,
  kappa: opts.kappa, margin: opts.margin, sessionWaitBudgetSec: opts.sessionWaitBudgetSec,
});
const conversationLineageOf = (t: WireReplayTurn): string => t.lineageId || t.session;
const conversationArrivalOf = (cursor: WireConversationCursor, t: WireReplayTurn): WireConversationArrival => {
  const lineage = conversationLineageOf(t);
  const clock = cursor.clocks.get(lineage);
  const prevT = cursor.prevTraceByLineage.get(lineage) ?? null;
  return { lineage, clock, prevT, submittedMs: wireArrivalMs(clock, prevT, t) };
};
const priorIdleGapSecOf = (arrival: WireConversationArrival): number => arrival.clock
  ? Math.max(0, (arrival.submittedMs - arrival.clock.readyMs) / 1000)
  : 0;
const commitConversationCursor = (
  cursor: WireConversationCursor, t: WireReplayTurn, arrival: WireConversationArrival,
  execEndMs: number, poolIndex?: number,
): void => {
  const next = advanceWireClock(arrival.clock, execEndMs, arrival.submittedMs);
  if (poolIndex !== undefined) next.poolIndex = poolIndex;
  cursor.clocks.set(arrival.lineage, next);
  cursor.prevTraceByLineage.set(arrival.lineage, t);
};

const decideConversationTurn = (
  cursor: WireConversationCursor, t: WireReplayTurn, arrival: WireConversationArrival, ctx: WireConversationContext,
): WireDecisionResult => evaluateWireDecision({
  profile: ctx.profile, state: cursor.state, t, prevT: arrival.prevT, submittedMs: arrival.submittedMs,
  durMsEst: causalDurationMs(cursor.pastDurMs), outEst: causalOutTokens(cursor.pastOuts),
  priorIdleGapSec: priorIdleGapSecOf(arrival), pastIdleGapsSec: arrival.clock?.gapsSec ?? [], model: ctx.model,
  settings: ctx.settings, margin: ctx.margin, kappa: ctx.kappa, incumbentPool: arrival.clock?.poolIndex,
  sessionWaitBudgetSec: ctx.sessionWaitBudgetSec,
  usedFrozenWaitSec: cursor.frozenWaitBySession.get(t.session) ?? 0,
});
const commitPolicyConversationTurn = (
  cursor: WireConversationCursor, t: WireReplayTurn, arrival: WireConversationArrival,
  decision: WireDecisionResult, ctx: WireConversationContext,
): WireTurnEval => {
  const index = decision.chosenIndex;
  const candidate = decision.candidates[index]!;
  const committed = evalWireTurn(cursor.state, ctx.profile, candidate.route, t, arrival.prevT, arrival.submittedMs, candidate, ctx.settings);
  cursor.state = committed.state;
  if (committed.priced.tier.freezeWhileWaiting) {
    const used = cursor.frozenWaitBySession.get(t.session) ?? 0;
    cursor.frozenWaitBySession.set(t.session, used + committed.priced.waitSeconds);
  }
  commitConversationCursor(cursor, t, arrival, committed.execEndMs, decision.evals[index]!.poolIndex);
  return committed;
};
const commitLiveConversationTurn = (
  cursor: WireConversationCursor, t: WireReplayTurn, arrival: WireConversationArrival, ctx: WireConversationContext,
): WireTurnEval => {
  const committed = evalWireTurn(cursor.state, ctx.profile, 'live', t, arrival.prevT, arrival.submittedMs, {}, ctx.settings);
  cursor.state = committed.state;
  commitConversationCursor(cursor, t, arrival, committed.execEndMs);
  return committed;
};
const advanceConversationCausalWindow = (cursor: WireConversationCursor, t: WireReplayTurn): void => {
  cursor.pastDurMs = [...cursor.pastDurMs.slice(-31), durMs(t)];
  cursor.pastOuts = [...cursor.pastOuts.slice(-31), t.out];
};

const candidateSummaryOf = (decision: WireDecisionResult) => ({
  candidates: decision.candidates.map((c) => ({ ...c })),
  candidateRoutes: decision.candidates.map((c) => c.route),
  candidateWriteIds: decision.candidates.map((c) => c.writeId),
  candidateStaticWriteIds: decision.candidates.map((c) => c.staticWriteId),
  candidateWriteEnabled: decision.candidates.map((c) => c.writeEnabled),
  candidateCostNowUsd: decision.evals.map((e) => e.costNowUsd),
  candidatePoolIndices: decision.evals.map((e) => e.poolIndex),
});
const decisionSummaryOf = (decision: WireDecisionResult, chosen: WireCandidateEval) => {
  const lifeSec = Math.max(0, chosen.poolLivesAfterSec[chosen.poolIndex]! - chosen.queueWaitSec);
  return {
    ...candidateSummaryOf(decision), scores: [...decision.scores], allowedIndices: [...decision.allowedIndices],
    chosenSubIndex: decision.chosenSubIndex, rawBestSubIndex: decision.rawBestSubIndex, refSubIndex: decision.refSubIndex,
    baselineIndex: decision.baselineIndex, livePoolIndex: decision.livePoolIndex, meanGapSec: decision.meanGapSec,
    poolLivesAfterSec: [...chosen.poolLivesAfterSec], poolNames: [...decision.poolTopology.pools],
    gateOpened: decision.gateOpened, gateScoreUsd: decision.gateScoreUsd, turnCostUsd: decision.turnCostUsd,
    recreatePremiumUsd: decision.recreatePremiumUsd, terminalProb: decision.terminalProb,
    missProbAtLife: decision.missProbAtLife(lifeSec), decisionCostNowUsd: chosen.costNowUsd,
    decisionQueueWaitSec: chosen.queueWaitSec,
  };
};
const conversationRowOf = (
  turnIndex: number, t: WireReplayTurn, arrival: WireConversationArrival,
  decision: WireDecisionResult, committed: WireTurnEval,
): WireConversationRow => {
  const index = decision.chosenIndex;
  const candidate = decision.candidates[index]!;
  const chosen = decision.evals[index]!;
  return {
    turnIndex, session: t.session, lineageId: arrival.lineage, stepTrigger: t.stepTrigger,
    submittedMs: arrival.submittedMs, priorIdleGapSec: priorIdleGapSecOf(arrival),
    pastIdleGapsSec: [...(arrival.clock?.gapsSec ?? [])], chosenIndex: index, chosenLabelRoute: candidate.route,
    chosenWriteId: candidate.writeId, chosenStaticWriteId: candidate.staticWriteId, writeEnabled: candidate.writeEnabled,
    poolIndex: chosen.poolIndex, incumbentPool: decision.incumbentPool,
    switchedPool: chosen.poolIndex !== decision.incumbentPool, kappa: decision.kappa, margin: decision.margin,
    costNowUsd: committed.priced.expectedCost, queueWaitSec: committed.priced.waitSeconds,
    ...decisionSummaryOf(decision, chosen),
  };
};

type WireConversationTotals = {
  totalCostUsd: number; liveDefaultCostUsd: number; waitSecTotal: number;
  readTokens: number; writeTokens: number; ordinaryTokens: number; totalTokens: number;
};
const newWireConversationTotals = (): WireConversationTotals => ({
  totalCostUsd: 0, liveDefaultCostUsd: 0, waitSecTotal: 0,
  readTokens: 0, writeTokens: 0, ordinaryTokens: 0, totalTokens: 0,
});
const addConversationTotals = (totals: WireConversationTotals, committed: WireTurnEval): void => {
  totals.totalCostUsd += committed.priced.expectedCost;
  totals.waitSecTotal += committed.priced.waitSeconds;
  totals.readTokens += committed.outcome.readTokens;
  totals.writeTokens += committed.outcome.writeTokens;
  totals.ordinaryTokens += committed.outcome.ordinaryTokens;
  totals.totalTokens += committed.inputTokens;
};
const conversationResultOf = (rows: WireConversationRow[], totals: WireConversationTotals): WireConversationResult => ({
  rows, totalCostUsd: totals.totalCostUsd, liveDefaultCostUsd: totals.liveDefaultCostUsd,
  savingsVsLivePct: totals.liveDefaultCostUsd > 0 ? 100 * (1 - totals.totalCostUsd / totals.liveDefaultCostUsd) : 0,
  waitSecTotal: totals.waitSecTotal, readTokens: totals.readTokens, hitTokens: totals.readTokens,
  writeTokens: totals.writeTokens, ordinaryTokens: totals.ordinaryTokens, totalTokens: totals.totalTokens,
});

/* Replay one profile over one ordered conversation. The live arm has independent
   cache/clock state, so its arrivals and commits mirror runFixed live-default. */
export const runWireConversation = (opts: WireConversationOptions): WireConversationResult => {
  const ctx = conversationContextOf(opts);
  const policy = newWireConversationCursor();
  const live = newWireConversationCursor();
  const totals = newWireConversationTotals();
  const rows: WireConversationRow[] = [];
  for (const [turnIndex, t] of opts.turns.entries()) {
    const arrival = conversationArrivalOf(policy, t);
    const decision = decideConversationTurn(policy, t, arrival, ctx);
    const committed = commitPolicyConversationTurn(policy, t, arrival, decision, ctx);
    const liveArrival = conversationArrivalOf(live, t);
    const liveCommitted = commitLiveConversationTurn(live, t, liveArrival, ctx);
    rows.push(conversationRowOf(turnIndex, t, arrival, decision, committed));
    addConversationTotals(totals, committed);
    totals.liveDefaultCostUsd += liveCommitted.priced.expectedCost;
    advanceConversationCausalWindow(policy, t);
  }
  return conversationResultOf(rows, totals);
};

/* Narrow helper for UI labels keyed by trigger kind. */
export const wireTriggerOf = (t: Pick<WireReplayTurn, 'stepTrigger'>): WireTrigger => (t.stepTrigger === 'user' ? 'user' : 'tool');
export { chooseWireAction };
