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
  DEFAULT_WIRE_MIN_MARGIN, PRIOR_GAP_BAND_EDGES, WIRE_GAP_EDGES_SECONDS, WIRE_POOL_SWITCH_KAPPA,
  chooseWireAction, scoreWireCandidates, wireCandidates, wireGapBandOf, wireGapFeatures,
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

/* Narrow helper for UI labels keyed by trigger kind. */
export const wireTriggerOf = (t: Pick<WireReplayTurn, 'stepTrigger'>): WireTrigger => (t.stepTrigger === 'user' ? 'user' : 'tool');
export { chooseWireAction };
