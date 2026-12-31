/* Browser- and Node-safe stateful evaluation for the wire-gap Decision-A router.
   Single source of truth for candidate evaluation, pool topology, survival
   quadrature, and budget-filtered rollout selection shared by the replay
   simulator (scripts/simulate-public-cache.ts) and the routing-page lab island.
   No node:* imports. Pricing arithmetic belongs to priceStatefulTurn. */
import {
  ESTIMATION_DEFAULTS, cloneCacheState, createCacheState, priceStatefulTurn, sessionPoolWallLifeSec,
  type CacheState, type CacheTurnFacts, type CacheTurnOutcome, type EstimationInputs, type TurnPrice,
} from './batch-estimation.ts';
import type { ProviderProfile, Route } from './batch-catalog-shared.ts';
import type { Step } from './batch-workloads.ts';
import {
  DEFAULT_WIRE_MIN_MARGIN, WIRE_POOL_SWITCH_KAPPA, appendWireGap, wireDurationMs, wireIdleGapMs,
  medianOf, wireCandidates, wireLineageFeatures, wireGateFromScores,
  type WireActionCandidate, type WireCandidateEval, type WireGapFeatures, type WireGapModel, type WireTrigger,
} from './wire-router.ts';

import { continuationScores, type PlanningOptions } from './oxford-plan.ts';
import type { WireGapDistribution } from './wire-gap-distribution.ts';
import { replayWireSession, type WireReplayEvent } from './wire-replay.ts';
export { replayWireSession, type WireReplayEvent };

export type WireEvalSettings = {
  readonly pricingDate: string;
  readonly deadlinePenaltyUsd: number;
  readonly batchCacheScale: number;
  readonly tierWaitSeconds: Partial<Record<Route, number>>;
  readonly implicitTtlSeconds: number | undefined;
  readonly suffixOnly?: boolean;
  readonly fullLongRefresh?: boolean;
  readonly implicitRefresh?: boolean;
  readonly strictBlocks?: boolean;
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
  return clock.readyMs + wireIdleGapMs(prevTrace.startMs, prevTrace.endMs, t.startMs);
};

export const advanceWireClock = (
  clock: WireLineageClock | undefined, execEndMs: number, submittedMs: number,
): WireLineageClock => {
  const gapsSec = clock
    ? appendWireGap(clock.gapsSec, Math.max(0, (submittedMs - clock.readyMs) / 1000))
    : [];
  return { readyMs: execEndMs, gapsSec, poolIndex: clock?.poolIndex };
};

export const causalDurationMs = (pastDurMs: readonly number[]): number => medianOf(pastDurMs) || 15_000;
export const causalOutTokens = (pastOuts: readonly number[]): number => Math.max(1, Math.round(medianOf(pastOuts) || 512));

export type WireWriteOpts = { writeId?: string; staticWriteId?: string; writeEnabled?: boolean };
export type WireTurnEval = {
  state: CacheState; facts: CacheTurnFacts; outcome: CacheTurnOutcome; priced: TurnPrice; execEndMs: number; inputTokens: number;
};
export type PoolTopology = { pools: string[]; indexOf: Map<string, number>; minTokens: number[] };

export const durMs = ({ startMs, endMs }: Pick<WireReplayTurn, 'startMs' | 'endMs'>): number => wireDurationMs(startMs, endMs);
export const execEndOf = (outcome: CacheTurnOutcome, t: Pick<WireReplayTurn, 'startMs' | 'endMs'>): number =>
  outcome.execStartMs + durMs(t);

export const inputForSettings = (profileId: string, settings: WireEvalSettings): EstimationInputs => ({
  ...ESTIMATION_DEFAULTS, profileId, cacheMode: 'measured', pricingDate: settings.pricingDate,
  snapshotCostOverrideUsd: 0, deadlinePenaltyUsd: settings.deadlinePenaltyUsd,
  batchCacheScale: settings.batchCacheScale, tierWaitSeconds: { ...settings.tierWaitSeconds },
});
export const tierOf = (profile: ProviderProfile, route: Route) => profile.tiers.find((t) => t.id === route);

const isCompaction = (t: WireReplayTurn, prevT: WireReplayTurn | null): boolean =>
  t.mutationCause === 'compaction' || t.mutation === 'compaction'
  || ((t.mutation === 'mutation' || t.mutation === 'switch') && prevT !== null && t.tot < 0.6 * prevT.tot);
const roleSum = (t: WireReplayTurn): number => Object.values(t.roleTokens ?? {}).reduce((a, b) => a + Math.max(0, b), 0);
const scaledInput = (t: WireReplayTurn, settings: WireEvalSettings): number => Math.max(0, Math.round(t.tot * settings.tokenScale));

/* FI compares whole o200k blocks. Only an append matching every positive
   prior block can plausibly include the unobserved final 1–15 tokens.
   Pi local has no role counts: its message-chain proxy cannot prove a shrink. */
const rawCommonOf = (t: WireReplayTurn, prev: WireReplayTurn | null, priorRoles: number, roles: number, strict?: boolean): number => {
  if (!prev || prev.session !== t.session || prev.lineageId !== t.lineageId || !t.tot || !prev.tot) return 0;
  const raw = t.lcpTokensRawO200k ?? t.lcpTokensVsPrevSameSession;
  if (!(raw > 0)) return 0;
  if (!priorRoles && t.harness === 'pi' && (t.tot < prev.tot || isCompaction(t, prev))) return 0;
  const append = !strict && t.mutation === 'append' && raw === 16 * Math.floor(priorRoles / 16);
  if (append && (!roles || roles >= priorRoles)) return priorRoles;
  return Math.min(raw, priorRoles || prev.tot, roles || Infinity);
};

/* Length is coverage, never identity. Adjacent evidence limits both keys
   across all pools; separate keys let a proven static prefix survive a reset. */
export const wirePrefixKeysOf = (t: Pick<WireReplayTurn, 'session' | 'lineageId'>) => {
  const prefixKey = JSON.stringify([t.session, t.lineageId]);
  return { prefixKey, staticPrefixKey: `static:${prefixKey}` };
};
const isGpt62Plus = (modelId: string): boolean => {
  const m = /gpt-6\.(\d+)/.exec(modelId);
  return m !== null && Number(m[1]) >= 2;
};
export const validateWireScope = (settings: WireEvalSettings = DEFAULT_WIRE_EVAL_SETTINGS): void => {
  if (settings.staticScope !== 'session') throw new Error('Harness scope requires verified cross-session prefix identity');
};
const topLevel = (profile: ProviderProfile, settings: WireEvalSettings) =>
  settings.openaiInstructions === 'top-level' && isGpt62Plus(profile.modelId);
const prefixFacts = (state: CacheState, t: WireReplayTurn, prev: WireReplayTurn | null, settings: WireEvalSettings, moved: boolean) => {
  const inputTokens = scaledInput(t, settings);
  const roles = roleSum(t), priorRoles = prev ? roleSum(prev) : 0;
  const raw = rawCommonOf(t, prev, priorRoles, roles, settings.strictBlocks);
  const priorUnits = priorRoles || prev?.tot || 1, anchor = state.staticAnchor;
  // Forecast appends carry a full prior LCP but switch to provider units.
  const projected = !roles && t.lcpTokensRawO200k === undefined && anchor && t.staticPrefixTokens > 0 && t.mutation === 'append' && raw === priorUnits;
  const held = anchor && inputTokens >= anchor.tokens && (projected || (anchor.raw === t.staticPrefixTokens && raw >= anchor.raw));
  const scaled = t.staticPrefixTokens * (roles ? inputTokens : settings.tokenScale) / (roles || 1);
  const head = held ? anchor.tokens : Math.min(inputTokens, Math.max(0, Math.floor(scaled)));
  // Moving the head to the uncached tail shifts both token coordinates. Different offsets prove no match.
  const aligned = prev && (!moved || projected || prev.staticPrefixTokens === t.staticPrefixTokens);
  const common = aligned ? Math.floor(raw * scaledInput(prev, settings) / priorUnits) : 0;
  const trailingUncachedTokens = moved ? head : 0, offset = moved ? t.staticPrefixTokens : 0;
  return {
    inputTokens, trailingUncachedTokens, staticPrefixTokens: moved ? 0 : head,
    prefixTokens: Math.max(0, Math.min(inputTokens, common) - trailingUncachedTokens),
    rawInputTokens: roles ? roles - offset : undefined, rawStaticPrefixTokens: projected ? anchor.raw : roles ? t.staticPrefixTokens : undefined,
    rawPrefixTokens: priorRoles ? Math.max(0, aligned ? raw - (moved ? prev.staticPrefixTokens : 0) : 0) : undefined,
  };
};
type FactOpts = WireWriteOpts & { submittedStartMs: number; prevT: WireReplayTurn | null };
const factsOf = (state: CacheState, t: WireReplayTurn, profile: ProviderProfile, o: FactOpts, settings: WireEvalSettings): CacheTurnFacts => {
  validateWireScope(settings);
  return {
    submittedStartMs: o.submittedStartMs, ...prefixFacts(state, t, o.prevT, settings, topLevel(profile, settings)), ...wirePrefixKeysOf(t),
    compaction: isCompaction(t, o.prevT), writeId: o.writeId, staticWriteId: o.staticWriteId,
    writeEnabled: o.writeEnabled, implicitTtlSeconds: settings.implicitTtlSeconds,
    suffixOnly: settings.suffixOnly, fullLongRefresh: settings.fullLongRefresh, implicitRefresh: settings.implicitRefresh,
  };
};
const stepOf = (t: WireReplayTurn, prevT: WireReplayTurn | null, settings: WireEvalSettings): Step => ({
  id: 'public', workload: 'triage', label: t.session,
  inputTokens: scaledInput(t, settings), outputTokens: Math.max(0, Math.round(t.out * settings.outputScale)),
  liveCache: 0, batchCache: 0, newTokenShare: 0,
  toolSeconds: prevT ? Math.max(0, (t.startMs - prevT.endMs) / 1000) : 0,
  taskBoundary: t.stepTrigger === 'user',
});

/* Advances `base` in place: pass cloneCacheState copies for alternatives. */
export const evalWireTurn = (
  base: CacheState, profile: ProviderProfile, route: Route, t: WireReplayTurn, prevT: WireReplayTurn | null,
  submittedStartMs: number, o: WireWriteOpts, settings: WireEvalSettings = DEFAULT_WIRE_EVAL_SETTINGS,
): WireTurnEval => {
  const duration = durMs(t);
  if (!Number.isFinite(submittedStartMs) || submittedStartMs < 0) throw new Error('Invalid wire submission clock');
  const facts = factsOf(base, t, profile, { submittedStartMs, prevT, ...o }, settings);
  const { outcome, priced } = priceStatefulTurn(base, profile, route, stepOf(t, prevT, settings), facts, inputForSettings(profile.id, settings), false, 0);
  const execEndMs = outcome.execStartMs + duration;
  if (!Number.isFinite(execEndMs) || outcome.execStartMs < submittedStartMs) throw new Error('Invalid wire execution clock');
  base.staticAnchor = facts.rawStaticPrefixTokens && facts.inputTokens
    ? { raw: facts.rawStaticPrefixTokens, tokens: facts.staticPrefixTokens || facts.trailingUncachedTokens || 0 } : undefined;
  return { state: base, facts, outcome, priced, execEndMs, inputTokens: facts.inputTokens };
};

const requireTier = (profile: ProviderProfile, route: Route) => {
  const tier = tierOf(profile, route);
  if (!tier) throw new Error(`Missing tier ${profile.id}/${route}`);
  return tier;
};
const poolIndexOf = (topo: PoolTopology, pool = 'shared'): number => {
  const index = topo.indexOf.get(pool);
  if (index === undefined) throw new Error(`Unknown cache pool ${pool}`);
  return index;
};
const poolTopoByProfile = new WeakMap<ProviderProfile, PoolTopology>();
export const poolTopologyOf = (profile: ProviderProfile): PoolTopology => {
  const cached = poolTopoByProfile.get(profile);
  if (cached) return cached;
  const minimum = new Map<string, number>();
  for (const tier of profile.tiers) {
    const pool = tier.cachePool ?? 'shared';
    minimum.set(pool, Math.min(minimum.get(pool) ?? Infinity, tier.cache.minTokens));
  }
  const pools = [...minimum.keys()];
  const topo = { pools, indexOf: new Map(pools.map((p, i) => [p, i])), minTokens: [...minimum.values()] };
  poolTopoByProfile.set(profile, topo);
  return topo;
};
export const livePoolIndexOf = (profile: ProviderProfile, topo: PoolTopology = poolTopologyOf(profile)): number =>
  poolIndexOf(topo, requireTier(profile, 'live').cachePool);

/* Pool lives are inspector metadata. Planning carries the actual entries. */
const candidateSummary = (ev: WireTurnEval, profile: ProviderProfile, topo: PoolTopology): WireCandidateEval => {
  const { prefixKey, staticPrefixKey } = ev.facts;
  const keys = { prefixKey, staticPrefixKey };
  return {
    costNowUsd: ev.priced.expectedCost, poolIndex: poolIndexOf(topo, ev.priced.tier.cachePool),
    poolLivesAfterSec: topo.pools.map((p, q) => sessionPoolWallLifeSec(ev.state, profile.id, p, keys, topo.minTokens[q], ev.execEndMs)),
    queueWaitSec: ev.priced.waitSeconds,
  };
};

export type WireDecisionInput = PlanningOptions & {
  readonly profile: ProviderProfile;
  readonly state: CacheState;
  readonly t: WireReplayTurn;
  readonly prevT: WireReplayTurn | null;
  readonly submittedMs: number;
  readonly turnIndex?: number;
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

export type PricingPack = {
  settings: WireEvalSettings; scoringTurn: WireReplayTurn; topo: PoolTopology;
  candidates: WireActionCandidate[]; baselineIndex: number; meanGapSec: number; livePoolIndex: number;
  candEvals: WireTurnEval[]; evals: WireCandidateEval[];
};

const priceDecisionCandidates = (
  input: WireDecisionInput, settings: WireEvalSettings, meanGapSec: number,
): PricingPack => {
  const { profile, state, prevT, submittedMs } = input;
  const scoringTurn: WireReplayTurn = { ...input.t, startMs: submittedMs, endMs: submittedMs + input.durMsEst, out: input.outEst };
  const { candidates, baselineIndex } = wireCandidates(profile, { includeStaticMixed: input.t.staticPrefixTokens > 0 && !topLevel(profile, settings) });
  const candEvals = candidates.map((c) => evalWireTurn(cloneCacheState(state), profile, c.route, scoringTurn, prevT, submittedMs, c, settings));
  const topo = poolTopologyOf(profile);
  const evals = candEvals.map(ev => candidateSummary(ev, profile, topo));
  return { settings, scoringTurn, topo, candidates, baselineIndex, meanGapSec, livePoolIndex: livePoolIndexOf(profile, topo), candEvals, evals };
};

/* Cold start = no live cache entry readable by THIS lineage's keys in any
   pool. Physical cache test (not gap count) handles resumed sessions too. */
const isColdSession = (
  input: WireDecisionInput, settings: WireEvalSettings, topo: PoolTopology,
): boolean => {
  const { profile, state, prevT, submittedMs } = input;
  const facts = factsOf(state, input.t, profile, { submittedStartMs: submittedMs, prevT }, settings);
  return topo.pools.every((pool, q) => sessionPoolWallLifeSec(state, profile.id, pool, facts, topo.minTokens[q], submittedMs) <= 0);
};

export const wireWaitAllowed = (priced: TurnPrice, budgetSec = 0, usedFrozen = 0): boolean =>
  !budgetSec || !priced.tier.freezeWhileWaiting || usedFrozen + priced.waitSeconds <= budgetSec;
const allowedWireIndices = (input: WireDecisionInput, pack: PricingPack): number[] =>
  pack.candEvals.flatMap(({ priced }, i) => wireWaitAllowed(priced, input.sessionWaitBudgetSec, input.usedFrozenWaitSec) ? [i] : []);

/* Optional switching friction is measured against a cold Live quote, never billed. */
const decisionResultOf = (
  input: WireDecisionInput, pack: PricingPack, features: WireGapFeatures, law: WireGapDistribution,
  terminalProbAt: (k: number) => number, ctx: { allowedIndices: number[]; incumbentPool: number; kappa: number; margin: number },
): WireDecisionResult => {
  const { allowedIndices, incumbentPool, kappa, margin } = ctx;
  const missProbAtLife = law.survival;
  const recreatePremium = kappa ? Math.max(0, evalWireTurn(createCacheState(), input.profile, 'live', pack.scoringTurn,
    input.prevT, input.submittedMs, {}, pack.settings).priced.expectedCost - pack.evals[pack.baselineIndex].costNowUsd) : 0;
  const poolSwitchCostUsd = (from: number, to: number) => from === to ? 0 : kappa * recreatePremium;
  const subEvals = allowedIndices.map(i => pack.evals[i]);
  const scores = continuationScores(input, pack, law, allowedIndices).map((s, i) => s + poolSwitchCostUsd(incumbentPool, subEvals[i].poolIndex));
  const gate = wireGateFromScores(subEvals, scores, { incumbentPool, margin, baselineIndex: allowedIndices.indexOf(pack.baselineIndex) });
  const chosenIndex = allowedIndices[gate.chosenIndex];
  return {
    candidates: pack.candidates, baselineIndex: pack.baselineIndex, features, terminalProb: terminalProbAt(0), terminalProbAt, missProbAtLife,
    meanGapSec: pack.meanGapSec, poolTopology: pack.topo, livePoolIndex: pack.livePoolIndex,
    incumbentPool, kappa, margin, recreatePremiumUsd: recreatePremium, poolSwitchCostUsd, evals: pack.evals, candEvals: pack.candEvals,
    allowedIndices, subEvals, scores: gate.scores, chosenSubIndex: gate.chosenIndex, chosenIndex,
    rawBestSubIndex: gate.bestIndex, refSubIndex: gate.refIndex, gateScoreUsd: gate.gateScoreUsd,
    turnCostUsd: gate.turnCostUsd, gateOpened: gate.chosenIndex !== gate.bestIndex,
  };
};

export const evaluateWireDecision = (input: WireDecisionInput): WireDecisionResult => {
  const settings = input.settings ?? DEFAULT_WIRE_EVAL_SETTINGS;
  const { model, t } = input;
  const features = wireLineageFeatures({ trigger: wireTriggerOf(t), turnIndex: input.turnIndex ?? 0,
    priorIdleGapSec: input.priorIdleGapSec, pastIdleGapsSec: input.pastIdleGapsSec });
  const topo = poolTopologyOf(input.profile);
  const cold = isColdSession(input, settings, topo);
  const law = model.distribution(features.turnIndex === 0 ? features.trigger : features);
  const terminalProbAt = (turnOffset: number): number => model.terminalProbability(features.trigger, features.turnIndex + turnOffset);
  const pack = priceDecisionCandidates(input, settings, law.meanSec);
  /* Cold start has no warm incumbent: switch penalty and margin are zero. */
  const kappa = cold ? 0 : (input.kappa ?? WIRE_POOL_SWITCH_KAPPA), margin = cold ? 0 : (input.margin ?? DEFAULT_WIRE_MIN_MARGIN);
  const ctx = { allowedIndices: allowedWireIndices(input, pack), incumbentPool: input.incumbentPool ?? pack.livePoolIndex, kappa, margin };
  return decisionResultOf(input, pack, features, law, terminalProbAt, ctx);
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
  readonly execEndMs: number;
  readonly readTokens: number;
  readonly writeTokens: number;
  readonly ordinaryTokens: number;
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

export type WireConversationOptions = PlanningOptions & {
  readonly profile: ProviderProfile;
  readonly turns: readonly WireReplayTurn[];
  readonly model: WireGapModel;
  readonly settings?: WireEvalSettings;
  readonly kappa?: number;
  readonly margin?: number;
  readonly sessionWaitBudgetSec?: number;
};
export type WireConversationOpts = WireConversationOptions;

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
  const lifeSec = Math.max(0, chosen.poolLivesAfterSec[chosen.poolIndex] - chosen.queueWaitSec);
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
const conversationRowOf = (event: WireReplayEvent): WireConversationRow => {
  const { t, sourceIndex, submittedMs, priorIdleGapSec, pastIdleGapsSec, decision, committed } = event;
  if (!decision) throw new Error('Missing conversation decision');
  const index = decision.chosenIndex;
  const candidate = decision.candidates[index];
  const chosen = decision.evals[index];
  const { readTokens, writeTokens, ordinaryTokens } = committed.outcome;
  return {
    turnIndex: sourceIndex, session: t.session, lineageId: t.lineageId || t.session, stepTrigger: t.stepTrigger,
    submittedMs, priorIdleGapSec, readTokens, writeTokens, ordinaryTokens, execEndMs: committed.execEndMs,
    pastIdleGapsSec: [...pastIdleGapsSec], chosenIndex: index, chosenLabelRoute: candidate.route,
    chosenWriteId: candidate.writeId, chosenStaticWriteId: candidate.staticWriteId, writeEnabled: candidate.writeEnabled,
    poolIndex: chosen.poolIndex, incumbentPool: decision.incumbentPool,
    switchedPool: chosen.poolIndex !== decision.incumbentPool, kappa: decision.kappa, margin: decision.margin,
    costNowUsd: committed.priced.expectedCost, queueWaitSec: committed.priced.waitSeconds,
    ...decisionSummaryOf(decision, chosen),
  };
};

/* Independent sessions: queue waits can change the submission order. */
export const runWireConversation = (opts: WireConversationOptions): WireConversationResult => {
  const rows: WireConversationRow[] = [];
  const bill = replayWireSession({ ...opts, onTurn: event => rows.push(conversationRowOf(event)) });
  const { totalCostUsd: liveDefaultCostUsd } = replayWireSession({ ...opts, fixed: { route: 'live' } });
  const { totalCostUsd, waitSecTotal, readTokens, writeTokens, ordinaryTokens, totalTokens } = bill;
  return {
    rows, totalCostUsd, liveDefaultCostUsd, waitSecTotal, readTokens, hitTokens: readTokens, writeTokens, ordinaryTokens, totalTokens,
    savingsVsLivePct: liveDefaultCostUsd > 0 ? 100 * (1 - totalCostUsd / liveDefaultCostUsd) : 0,
  };
};

export const wireTriggerOf = (t: Pick<WireReplayTurn, 'stepTrigger'>): WireTrigger => (t.stepTrigger === 'user' ? 'user' : 'tool');
