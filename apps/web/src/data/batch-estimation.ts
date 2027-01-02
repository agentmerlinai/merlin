/* Batch estimator: turns workload aggregates + catalog pricing into queue,
   feasibility, and cost outputs. The estimator owns the ARITHMETIC only;
   every price/route/TTL fact comes from batch-catalog.ts and every workload
   fact from batch-workloads.ts.

   Model (per-turn):
   - A job is one workflow run with turnsPerJob model requests. Each turn is
     one provider request; aggregates are per turn.
   - Stage templates are spread over seed turns: per-turn tokens = stage
     tokens x stages/seedTurns. A preset reproduces its published stage-set
     total at seed turns. Adaptive scaling changes tokens/tool only; REQUEST
     COUNT is weighted full per-turn (weight x turns), never scaled.
   - Measured cache mode reads liveCache/batchCache/newTokenShare unchanged
     (no TTL decay, no survival). Estimated mode consumes caller predictions
     fitted on actual traffic: eligible prefix share + survival resolver
     (or direct read shares + sd), with written tokens priced per TTL
     class. Hit rates are observations, never assumed constants; the
     estimator never fits survival itself.
   - A frozen turn (batch/background) incurs one provider wait + one snapshot
     cycle (suspend + restore visits) PER ATTEMPT, OR a hold-resident variant:
     the slot stays occupied through the wait and pays wait x slot-rate x
     all-live baseline utilization instead of a snapshot.
   - Fan-out: fanoutChildren = children per parent (1:N); familySize = 1+N
     agents per run. Workload aggregates describe ONE agent. Each agent
     runs in its own VM, freezes at its own turn boundary, and routes
     per agent — no gang resume, no family epoch. Total turns, frozen
     visits, snapshot disk and slot load scale by familySize; completion
     is the per-member critical path (members run in parallel, desynced).
     Per-turn tool time (toolSecondsPerJob) is unchanged per member and
     drives fitted-survival age in estimated mode. The caller declares
     the route per step (EstimationInputs.mode or fixedRoutes). Snapshot $ is derived
     (freeze/restore seconds at the host slot rate + snapshot GiB write and
     wait storage), never a bare constant, unless an override is set.
   - External environments declared by a profile are the owner's systems,
     driven by lifecycle hooks. Their cost and RAM never enter this
     estimate: Merlin hosts none of them. A slot-occupied
     turn (live/priority/ultrafast) incurs one slot visit. Retries are expected events:
     'live' = one guaranteed live success after the first failure (slot time
     charged), 'resubmit' = geometric same-tier attempts (full wait, snapshot
     and service re-charged per attempt). Local snapshot cost is due on every
     frozen attempt even when the vendor bills nothing for the expiry.
   - costsPer1000 is the EXPECTED breakdown: clock-discounted (offPeakShare is
     a share of discounted spend, hence the harmonic factor), fee/storage/
     snapshot/holding included, blended over success/failure/retry events. Its parts
     sum to expectedCostPer1000 (the chosen plan). liveExpectedCostPer1000 and
     batchExpectedCostPer1000 are the all-live / all-batch expected-cost
     baselines on the same basis; they are reported whenever the profile
     offers that tier, independent of whether the chosen plan is feasible.
   - Queue: Erlang C over slot visits with Allen-Cunneen variation; offered
     load in slots. The fleet is partitioned into affinity shards (shared
     workspace / family); each shard is its own Erlang-C pool, so
     sharding costs pooling efficiency at equal total slots. Defaults
     (1 shard) reproduce the single-pool model exactly. A restore whose
     root/delta is not already local pays a transfer edge (time + $/GiB)
     on the miss share only; hit share 1 (default) pays nothing.
     Capacity, deadline and machine fit are screened BEFORE
     any saving is reported. An infeasible declared plan reports no cost.
     Window (expiry-bound) frozen
     sizing exists only when EVERY frozen turn has a hard expiry bound, and
     includes resume (restore) delay. */

import {
  CATALOG_DATE,
  DEFAULT_PROFILE,
  DEEPSEEK_OFF_PEAK_SHARE,
  OPENROUTER_FEES,
  priceFor,
  profileById,
  tierById,
  type CacheWrite,
  type ProviderProfile,
  type Route,
  type Tier,
} from './batch-catalog.ts';
import {
  HARDWARE,
  SIMULATION,
  STEPS,
  WORKLOADS,
  sizingJobs,
  type SlackQuantiles,
  type Step,
  type WorkloadId,
} from './batch-workloads.ts';
import { little, meanWaitPerVisit } from './batch-queue.ts';

export { CATALOG_DATE, DEFAULT_PROFILE, DEEPSEEK_OFF_PEAK_SHARE, priceFor, profileById, tierById };
export type { CacheWrite, ProviderProfile, Route, Tier };

export const SEED_TURNS: Readonly<Record<WorkloadId, number>> = {
  // TraceLab: 8.8 calls per request, median 38s, mean 4.3min; seeds below.
  triage: 2, documentation: 4, 'code-review': 6, tests: 9, migration: 9,
};
export const CUSTOM_SEED_TURNS = 9;

export type RetryPolicy = 'live' | 'resubmit';
export type Payment = 'card' | 'crypto' | 'business' | 'byok';
export type CacheMode = 'measured' | 'estimated';

/* Fitted cache-survival lookup supplied by the caller (gateway estimator or
   history-replay fit). The estimator owns arithmetic only; the resolver owns
   every fitted probability. Null resolver = no fitted evidence, no hits:
   hit rates are observations, never assumed. */
export type CacheSurvivalQuery = { tierId: Route; ttlClass: string; ageSec: number };
export type CacheSurvivalEstimate = { p: number; sd: number; n: number };
export type CacheSurvivalResolver = (q: CacheSurvivalQuery) => CacheSurvivalEstimate | undefined;

export type EstimationInputs = {
  jobsPerHour: number;
  activeSlots: number;
  vmMiB: number;
  snapshotMiB: number;
  suspendedKiB: number;
  machineRamGiB: number;
  machineDiskGiB: number;
  toolScale: number;
  serviceVariation: number;
  arrivalVariation: number;
  liveTokensPerSecond: number;
  prefillTokensPerSecond: number;
  liveFixedSeconds: number;
  freezeRestoreSeconds: number;
  /* Declared route for every step without a fixedRoutes pin; infeasible
     if the profile does not offer it. */
  mode: Route;
  profileId: string;
  /* Per-route wait override in seconds; empty uses catalog typicalWaitSeconds. */
  tierWaitSeconds: Partial<Record<Route, number>>;
  deadlineSeconds: number | null;
  cacheMode: CacheMode;
  /* Write-share override; null uses the measured step.newTokenShare seed. */
  writeShare: number | null;
  /* Children per parent (1:fanoutChildren); 0 = solo agent. */
  fanoutChildren: number;
  /* Affinity shards partitioning the fleet queue; 1 = single pool. */
  shards: number;
  /* Share of restores whose root + home delta are already on the claiming
     host (0..1); the miss share pays the transfer edge below. */
  rootCacheHitShare: number;
  /* Assumed transfer price and bandwidth for a cache-miss delta (USD/GiB,
     GiB/s). Labelled assumptions; inert at rootCacheHitShare 1. */
  transferUsdPerGiB: number;
  transferGiBPerSecond: number;
  /* Selected cache write per route; empty uses the tier default write. */
  cacheWriteIds: Partial<Record<Route, string>>;
  pricingDate: string;
  expiryRate: number;
  /* Share of EXPIRED requests the vendor still bills (only used when the
     tier's expiredBilling is 'unknown'; 'unbilled' tiers never bill). */
  expiryBilledShare: number;
  retryCount: number;
  retryDelaySeconds: number;
  retryPolicy: RetryPolicy;
  payment: Payment;
  creditPurchaseUsd: number;
  monthlyByokUsd: number;
  offPeakShare: number;
  /* Derived snapshot pricing inputs (labelled assumptions, USD). A flat
     per-attempt override (scaled by snapshotMiB/128) wins when set. */
  hostUsdPerSlotHour: number;
  diskWriteUsdPerGiB: number;
  storageUsdPerGiBMonth: number;
  snapshotCostOverrideUsd: number | null;
  /* Multiplier on measured batchCache for frozen/hold tiers (0..1):
     sensitivity dial for realized batch cache degradation. */
  batchCacheScale: number;
  /* Fitted survival resolver for estimated mode; null = no evidence, no hits. */
  survival: CacheSurvivalResolver | null;
};

export const ESTIMATION_DEFAULTS: EstimationInputs = {
  jobsPerHour: 1000,
  activeSlots: HARDWARE.activeSlots,
  vmMiB: HARDWARE.activeVmMiB,
  snapshotMiB: HARDWARE.snapshotMiB,
  suspendedKiB: HARDWARE.suspendedVmKiB,
  machineRamGiB: (HARDWARE.activeSlots * HARDWARE.activeVmMiB) / 1024,
  // Covers default sizing disk (~434 GiB at 1000 jobs/h) so the default
  // example is a feasible, fitting plan rather than a screened-out one.
  machineDiskGiB: 512,
  toolScale: 1,
  serviceVariation: 1.7,
  arrivalVariation: 1,
  liveTokensPerSecond: HARDWARE.tokensPerSecond,
  prefillTokensPerSecond: 10_000,
  liveFixedSeconds: HARDWARE.liveOverheadSeconds,
  freezeRestoreSeconds: 2,
  mode: 'live',
  profileId: DEFAULT_PROFILE.id,
  fanoutChildren: 0,
  shards: 1,
  rootCacheHitShare: 1,
  transferUsdPerGiB: 0.001,
  transferGiBPerSecond: 1,
  tierWaitSeconds: {},
  deadlineSeconds: null,
  cacheMode: 'measured',
  writeShare: null,
  cacheWriteIds: {},
  pricingDate: CATALOG_DATE,
  expiryRate: 0,
  expiryBilledShare: 0,
  retryCount: 1,
  retryDelaySeconds: 300,
  retryPolicy: 'live',
  payment: 'card',
  creditPurchaseUsd: 0,
  monthlyByokUsd: 0,
  offPeakShare: DEEPSEEK_OFF_PEAK_SHARE,
  hostUsdPerSlotHour: 0.01,
  diskWriteUsdPerGiB: 0.001,
  storageUsdPerGiBMonth: 0.02,
  snapshotCostOverrideUsd: null,
  batchCacheScale: 1,
  survival: null,
};

export type WorkloadSelection = 'mixed' | WorkloadId | 'custom';
/* Per-turn aggregates. Field names keep the published UI contract. */
export type WorkloadAggregates = {
  inputTokensPerJob: number;
  inputPerOutput: number;
  toolSecondsPerJob: number;
  turnsPerJob: number;
  liveCache: number;
  batchCache: number;
};
export type WorkloadSteps = {
  readonly steps: readonly Step[];
  readonly weights: readonly number[];
  readonly turnsPerStep: readonly number[];
};

/* Per-1000-job cost components (USD). Feasibility gates costs. */
export type CostBreakdown = {
  ordinary: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  storage: number;
  fee: number;
  snapshot: number;
  holding: number;
};

type Output = {
  feasible: boolean;
  reason: string | null;
  /* Expected failed turns per job (runs fail if any turn exhausts retries). */
  failureRate: number;
  stable: boolean;
  utilization: number | null;
  offeredLoad: number;
  /* Queue shards and effective fleet slots after per-shard rounding:
     shards x slots-per-shard; equals activeSlots at shards 1. */
  shards: number;
  fleetSlots: number;
  meanSlotWaitSeconds: number | null;
  meanCompletionSeconds: number | null;
  perTaskActiveSeconds: number;
  /* Run shape actually modelled: 1 + fanoutChildren independent agents. */
  fanoutChildren: number;
  familySize: number;
  batchVisitsPerJob: number;
  meanFrozenJobs: number | null;
  meanFrozenDiskGiB: number | null;
  sizingFrozenJobs: number | null;
  sizingFrozenDiskGiB: number | null;
  windowFrozenJobs: number | null;
  windowFrozenDiskGiB: number | null;
  peakRamGiB: number;
  fitsMachine: boolean;
  snapshotWritesGiBPer1000: number;
  routes: readonly { id: string; label: string; route: Route; tierLabel: string; endpoint: string }[];
  batchAvailable: boolean;
  /* Human-readable assumption labels (units, unscreened compares, modes). */
  notes: readonly string[];
  /* Expected-cost baselines (expiry/retry blended): present whenever the
     profile offers the tier, even if the chosen plan is infeasible. */
  liveExpectedCostPer1000: number | null;
  batchExpectedCostPer1000: number | null;
  /* Chosen-plan expected cost and saving: null when infeasible. */
  expectedCostPer1000: number | null;
  costsPer1000: CostBreakdown | null;
  savingVsLive: number | null;
  planRamHoursPer1000: number;
  liveRamHoursPer1000: number;
  ramSaving: number;
  /* Derived snapshot $ for one frozen attempt (batch tier scrubbed to the
     profile's batch wait; 0 when no frozen tier / override null-derived). */
  snapshotCostPerAttemptUsd: number;
  /* Live minus batch-API expected $/1,000 (batchExpected minus its snapshot
     portion). Negative means batch tokens alone cost more than live. */
  batchApiSavingPer1000: number | null;
  /* Break-even snapshot $/attempt for all-batch: batchApiSaving spread over
     weighted turns per 1,000 jobs. Null when no batch tier. */
  breakEvenSnapshotPerAttemptUsd: number | null;
};

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const pctLabel = (value: number): string => `${Math.round(clamp01(value) * 100)}%`;
const numLabel = (value: number): string => String(Number(value.toFixed(3)));
const stepsOf = (workload: WorkloadId): readonly Step[] => STEPS.filter((step) => step.workload === workload);
const stagesOf = (workload: WorkloadId): number => stepsOf(workload).length;
const meanSeedTurns = sum(WORKLOADS.map((w) => SEED_TURNS[w.id])) / WORKLOADS.length;

const weightOf = (selection: WorkloadSelection, step: Step): number =>
  selection === 'mixed' ? 0.2 / stagesOf(step.workload) : 1 / stagesOf(step.workload);
const scaleOf = (selection: WorkloadSelection, step: Step): number =>
  selection === 'custom' ? 1 : stagesOf(step.workload) / SEED_TURNS[step.workload];
const turnsOf = (selection: WorkloadSelection, aggregates: WorkloadAggregates, step: Step): number => {
  if (selection === 'mixed') return (aggregates.turnsPerJob * SEED_TURNS[step.workload]) / meanSeedTurns;
  return aggregates.turnsPerJob;
};

const perTurnAggregates = (selection: WorkloadSelection, templates: readonly Step[]): WorkloadAggregates => {
  const weights = templates.map((step) => weightOf(selection, step));
  const scales = templates.map((step) => scaleOf(selection, step));
  const input = sum(templates.map((step, i) => weights[i] * scales[i] * step.inputTokens));
  const output = sum(templates.map((step, i) => weights[i] * scales[i] * step.outputTokens));
  const tool = sum(templates.map((step, i) => weights[i] * scales[i] * step.toolSeconds));
  const liveCache = input === 0 ? 0 : sum(templates.map((step, i) => weights[i] * scales[i] * step.inputTokens * step.liveCache)) / input;
  const batchCache = input === 0 ? 0 : sum(templates.map((step, i) => weights[i] * scales[i] * step.inputTokens * step.batchCache)) / input;
  const seedTurns = selection === 'mixed' ? meanSeedTurns
    : selection === 'custom' ? CUSTOM_SEED_TURNS : SEED_TURNS[selection];
  return { inputTokensPerJob: input, inputPerOutput: output === 0 ? input : input / output, toolSecondsPerJob: tool, turnsPerJob: seedTurns, liveCache, batchCache };
};

export const WORKLOAD_AGGREGATES: Record<WorkloadSelection, WorkloadAggregates> = {
  mixed: perTurnAggregates('mixed', STEPS),
  triage: perTurnAggregates('triage', stepsOf('triage')),
  documentation: perTurnAggregates('documentation', stepsOf('documentation')),
  'code-review': perTurnAggregates('code-review', stepsOf('code-review')),
  tests: perTurnAggregates('tests', stepsOf('tests')),
  migration: perTurnAggregates('migration', stepsOf('migration')),
  // Custom seed is trace-median-like: 9 turns, small per-turn input/tool so
  // the default load stays stable. No trace => no assumed hits (shares 0);
  // the user supplies measured shares via the calculator sliders.
  custom: { inputTokensPerJob: 12_000, inputPerOutput: 20, toolSecondsPerJob: 2, turnsPerJob: CUSTOM_SEED_TURNS, liveCache: 0, batchCache: 0 },
};

type StepScaling = {
  selection: WorkloadSelection;
  templates: readonly Step[];
  aggregates: WorkloadAggregates;
  base: WorkloadAggregates;
  inputRatio: number;
  outputRatio: number;
  toolRatio: number;
  liveShift: number;
  batchShift: number;
};

const outputRatioFor = (base: WorkloadAggregates, aggregates: WorkloadAggregates): number => {
  const targetOutput = aggregates.inputPerOutput > 0 ? aggregates.inputTokensPerJob / aggregates.inputPerOutput : 0;
  const baseOutput = base.inputTokensPerJob === 0 ? 0 : base.inputTokensPerJob / base.inputPerOutput;
  return baseOutput === 0 ? 0 : targetOutput / baseOutput;
};

const scaledToolSeconds = (step: Step, scale: number, scaling: StepScaling): number =>
  scaling.base.toolSecondsPerJob === 0
    ? (scaling.aggregates.toolSecondsPerJob * scale) / scaling.templates.length
    : step.toolSeconds * scale * scaling.toolRatio;

const scaleStep = (step: Step, scaling: StepScaling): Step => {
  const scale = scaleOf(scaling.selection, step);
  return {
    ...step,
    inputTokens: step.inputTokens * scale * scaling.inputRatio,
    outputTokens: step.outputTokens * scale * scaling.outputRatio,
    toolSeconds: scaledToolSeconds(step, scale, scaling),
    liveCache: clamp01(step.liveCache + scaling.liveShift),
    batchCache: clamp01(step.batchCache + scaling.batchShift),
  };
};

const scaleSteps = (selection: WorkloadSelection, templates: readonly Step[], aggregates: WorkloadAggregates): readonly Step[] => {
  if (selection === 'custom') return templates;
  const base = perTurnAggregates(selection, templates);
  const scaling: StepScaling = {
    selection, templates, aggregates, base,
    inputRatio: base.inputTokensPerJob === 0 ? 0 : aggregates.inputTokensPerJob / base.inputTokensPerJob,
    outputRatio: outputRatioFor(base, aggregates),
    toolRatio: base.toolSecondsPerJob === 0 ? 0 : aggregates.toolSecondsPerJob / base.toolSecondsPerJob,
    liveShift: aggregates.liveCache - base.liveCache,
    batchShift: aggregates.batchCache - base.batchCache,
  };
  return templates.map((step) => scaleStep(step, scaling));
};

const customStep = (aggregates: WorkloadAggregates): Step => ({
  id: 'custom', workload: 'triage', label: 'Your workload',
  inputTokens: aggregates.inputTokensPerJob,
  outputTokens: aggregates.inputPerOutput > 0 ? aggregates.inputTokensPerJob / aggregates.inputPerOutput : 0,
  toolSeconds: aggregates.toolSecondsPerJob,
  liveCache: aggregates.liveCache,
  batchCache: aggregates.batchCache,
  newTokenShare: 0.05,
});

export const workloadSteps = (selection: WorkloadSelection, aggregates: WorkloadAggregates): WorkloadSteps => {
  if (selection === 'custom') {
    return {
      steps: [customStep(aggregates)],
      weights: [1],
      turnsPerStep: [aggregates.turnsPerJob],
    };
  }
  const templates = selection === 'mixed' ? STEPS : stepsOf(selection);
  return {
    steps: scaleSteps(selection, templates, aggregates),
    weights: templates.map((step) => weightOf(selection, step)),
    turnsPerStep: templates.map((step) => turnsOf(selection, aggregates, step)),
  };
};
const MIXED_WORKLOAD = workloadSteps('mixed', WORKLOAD_AGGREGATES.mixed);

const effectiveSnapshot = (input: EstimationInputs): number => Math.min(input.snapshotMiB, input.vmMiB);

/* Survival gap for slot-occupied tiers: tool + generation + fixed overhead;
   the fitted resolver maps this age to a survival probability. */
const survivalGap = (step: Step, input: EstimationInputs): number =>
  step.toolSeconds * input.toolScale + step.outputTokens / input.liveTokensPerSecond + input.liveFixedSeconds;

const tierWait = (tier: Tier, input: EstimationInputs): number =>
  input.tierWaitSeconds[tier.id] ?? tier.typicalWaitSeconds;

/* Catalog writes with an active futureWrite multiplier/TTL applied (e.g.
   Gemini implicit 1.25x/300s from 2027-01-12). Single place future writes
   are honoured; writePriceFor and classWritePrice both read from here. */
const effectiveWrites = (tier: Tier, input: EstimationInputs): readonly CacheWrite[] => {
  const future = tier.cache.futureWrite;
  if (!future || input.pricingDate < future.effectiveDate) return tier.cache.writes;
  return tier.cache.writes.map((w) => (w.id === 'implicit'
    ? { ...w, multiplier: future.multiplier, ttlSeconds: future.ttlSeconds ?? w.ttlSeconds }
    : w));
};

/* Selected cache write for a route. Empty cacheWriteIds falls back to the
   tier's FIRST listed write (its default); an explicit id must exist. */
const selectedWrite = (tier: Tier, input: EstimationInputs): CacheWrite | undefined => {
  const writes = effectiveWrites(tier, input);
  const id = input.cacheWriteIds[tier.id];
  if (id) {
    const write = writes.find((w) => w.id === id);
    if (!write) throw new Error(`cache write '${id}' not found on ${tier.id}`);
    return write;
  }
  return writes[0];
};

const retentionHours = (tier: Tier, input: EstimationInputs): number =>
  Math.max(0, tier.cache.retentionSeconds ?? selectedWrite(tier, input)?.ttlSeconds ?? 0) / 3600;

/* P(slack ≥ need) from fitted [p10, p25, p50, p75, p90] quantiles by
   monotone linear interpolation through (0,1) and each (q_f, 1-f), then 0
   beyond 2·p90. */
export const slackFeasibleProbability = (quantiles: SlackQuantiles, needSec: number): number => {
  const [p10, p25, p50, p75, p90] = [...quantiles].sort((a, b) => a - b) as unknown as SlackQuantiles;
  const pts: readonly (readonly [number, number])[] = [
    [0, 1], [p10, 0.9], [p25, 0.75], [p50, 0.5], [p75, 0.25], [p90, 0.1],
    [Math.max(p90 * 2, p90 + 1), 0],
  ];
  for (let i = 1; i < pts.length; i += 1) {
    const [x1, y1] = pts[i];
    if (needSec <= x1) {
      const [x0, y0] = pts[i - 1];
      return x1 > x0 ? clamp01(y0 + ((y1 - y0) * (needSec - x0)) / (x1 - x0)) : clamp01(y1);
    }
  }
  return 0;
};

/* Age at execution: previous request start to this execution start —
   local gap (tool+generation+fixed) PLUS provider wait for frozen tiers.
   Execution cannot start before submission, so frozen tiers age through
   both. One age definition for the fitted survival lookup. */
const survivalAge = (tier: Tier, step: Step, input: EstimationInputs): number =>
  survivalGap(step, input) + tierWait(tier, input);

/* Fitted survival wins when the caller supplies a resolver. */
const survivalEstimate = (tier: Tier, step: Step, input: EstimationInputs): CacheSurvivalEstimate | undefined =>
  input.survival?.({ tierId: tier.id, ttlClass: selectedWrite(tier, input)?.id ?? 'implicit', ageSec: survivalAge(tier, step, input) });

/* OpenRouter payment fee RATE applied to API token cost (per order). Card
   minimum amortizes over creditPurchaseUsd; BYOK is free up to the monthly
   allowance, then 5% of list spend above it. Non-OpenRouter profiles pay
   no fee. */
export const feeRateFor = (input: EstimationInputs, profile: ProviderProfile): number => {
  if (!profile.id.startsWith('openrouter')) return 0;
  const fee = OPENROUTER_FEES;
  switch (input.payment) {
    case 'card':
      return input.creditPurchaseUsd > 0 ? Math.max(fee.cardRate, fee.cardMinimum / input.creditPurchaseUsd) : fee.cardRate;
    case 'crypto':
      return fee.cryptoRate;
    case 'business':
      return fee.businessRate;
    case 'byok': {
      const monthly = Math.max(0, input.monthlyByokUsd);
      if (monthly <= fee.byokFreeMonthly) return 0;
      return fee.byokRate * (1 - fee.byokFreeMonthly / monthly);
    }
  }
};

const writePriceFor = (tier: Tier, price: { input: number; cacheWrite: number }, input: EstimationInputs): number => {
  const selected = selectedWrite(tier, input);
  return selected ? price.input * selected.multiplier : price.cacheWrite;
};

/* Per-class write price (USD per 1M tokens) for estimated mode: request
   intent picks the TTL class, so each class pays its catalog multiplier.
   An active futureWrite overrides non-implicit classes, as in
   writePriceFor. Unknown non-implicit class throws — a misspelled TTL id
   must never silently price at the default write. */
const classWritePrice = (tier: Tier, price: ReturnType<typeof priceFor>, input: EstimationInputs, classId: string): number => {
  const write = effectiveWrites(tier, input).find((w) => w.id === classId);
  if (write) return price.input * write.multiplier;
  if (classId === 'implicit') return writePriceFor(tier, price, input);
  throw new Error(`unknown cache write class '${classId}' on tier ${tier.id}`);
};

/* offPeakShare is the share of DISCOUNTED token spend occurring off-peak
   (the label the UI shows). If f is the off-peak share of face spend and m
   the off-peak multiplier, discounted share s = f*m/((1-f)+f*m); the price
   factor vs face is D = (1-f)+f*m = 1/(1-s+s/m). */
export const clockFactorFor = (profile: ProviderProfile, input: EstimationInputs): number => {
  if (!profile.clock) return 1;
  const m = profile.clock.offPeakMultiplier;
  const s = clamp01(input.offPeakShare);
  if (m <= 0) return 1 - s;
  return 1 / (1 - s + s / m);
};

export type TurnEval = {
  tier: Tier;
  /* Hold-resident variant of a frozen tier: slot stays occupied through
     the wait, no snapshot. Only generated for freezeWhileWaiting tiers. */
  hold: boolean;
  /* Expected breakdown over success/failure/retry events (clock-discounted,
     fee/storage/snapshot included). Parts sum to expectedCost. */
  cost: CostBreakdown;
  /* Single successful attempt, before any failure/retry blend. */
  face: CostBreakdown;
  faceCost: number;
  expectedCost: number;
  failureProb: number;
  /* Expected slot-active seconds, queue visits, frozen attempts. */
  segment: number;
  queueVisits: number;
  frozenVisits: number;
  /* Cache-prediction sd in USD (delta method on the read-vs-ordinary
     price gap); zero when the step carries no cache uncertainty. */
  expectedCostSd: number;
  /* Expected provider-wait latency (frozen wait / expiry wait) and other
     non-slot latency (retry delays). */
  latency: number;
  latencyExtra: number;
  /* Worst-case frozen attempts for expiry-bound sizing. */
  boundFrozenVisits: number;
  /* Evaluated identity: profile x tier x write class x effort. */
  profileId: string;
  tierId: Route;
  cacheWriteId: string | undefined;
  effort: number;
};

const breakdownSum = (b: CostBreakdown): number =>
  b.ordinary + b.cacheRead + b.cacheWrite + b.output + b.storage + b.fee + b.snapshot + b.holding;
const zeroBreakdown = (): CostBreakdown =>
  ({ ordinary: 0, cacheRead: 0, cacheWrite: 0, output: 0, storage: 0, fee: 0, snapshot: 0, holding: 0 });
const addScaled = (target: CostBreakdown, source: CostBreakdown, scale: number): void => {
  target.ordinary += source.ordinary * scale;
  target.cacheRead += source.cacheRead * scale;
  target.cacheWrite += source.cacheWrite * scale;
  target.output += source.output * scale;
  target.storage += source.storage * scale;
  target.fee += source.fee * scale;
  target.snapshot += source.snapshot * scale;
  target.holding += source.holding * scale;
};

/* Written tokens priced per TTL class (estimated mode). Shares are of
   input; the total caps at the uncached remainder, scaled pro-rata. The
   token-weighted average write price keeps downstream arithmetic
   single-priced. Null when the step carries no per-class shares. */
const classWriteSplit = (tier: Tier, step: Step, input: EstimationInputs, price: ReturnType<typeof priceFor>, cap: number) => {
  const shares = step.writeSharesByClass;
  if (!shares) return null;
  const entries: { id: string; tokens: number }[] = [];
  for (const [id, s] of Object.entries(shares)) {
    if (s !== undefined && s > 0) entries.push({ id, tokens: step.inputTokens * s });
  }
  const total = entries.reduce((sum, e) => sum + e.tokens, 0);
  if (total <= 0) return { written: 0, writePrice: writePriceFor(tier, price, input) };
  const scale = Math.min(1, Math.max(0, cap) / total);
  const writePrice = entries.reduce((sum, e) => sum + e.tokens * classWritePrice(tier, price, input, e.id), 0) / total;
  return { written: total * scale, writePrice };
};

/* Cacheable read tokens for a matched prefix: below the catalog minimum
   nothing is cacheable; Gemini-style trailing recompute is repaid at
   ordinary rate unless the turn already adds >= recomputeTokens new
   tokens past the matched prefix. Shared by estimated mode and the
   stateful replay API so both apply identical gate/recompute rules. */
const cacheableReadTokens = (tier: Tier, matchedTokens: number, deltaTokens: number): number => {
  if (matchedTokens < tier.cache.minTokens) return 0;
  const recompute = Math.max(0, tier.cache.recomputeTokens);
  const penalty = deltaTokens >= recompute ? 0 : Math.min(recompute, matchedTokens);
  return Math.max(0, matchedTokens - penalty);
};

/* Estimated mode: the caller predicts the eligible prefix share and
   supplies a fitted survival resolver, or predicts read shares directly.
   Sd travels with the prediction for caller-side uncertainty reporting. A
   resolver miss on the prefix path means no resident prefix: zero hits,
   never the heuristic. */
const prefixCacheRead = (tier: Tier, step: Step, input: EstimationInputs, prefixShare: number) => {
  const prefix = step.inputTokens * clamp01(prefixShare);
  const cacheable = cacheableReadTokens(tier, prefix, step.inputTokens - prefix);
  if (cacheable <= 0) return { cached: 0, cachedSd: 0 };
  const est = survivalEstimate(tier, step, input);
  if (!est) return { cached: 0, cachedSd: 0 };
  return { cached: cacheable * clamp01(est.p), cachedSd: cacheable * Math.max(0, est.sd) };
};

const directCacheRead = (tier: Tier, step: Step, input: EstimationInputs) => {
  const frozen = tier.freezeWhileWaiting;
  const share = clamp01(frozen ? step.batchCache * clamp01(input.batchCacheScale) : step.liveCache);
  const cached = step.inputTokens * share;
  const cachedSd = step.inputTokens * Math.max(0, frozen ? (step.batchCacheSd ?? 0) : (step.liveCacheSd ?? 0));
  return { cached, cachedSd };
};

const estimatedCacheRead = (tier: Tier, step: Step, input: EstimationInputs) =>
  input.survival && step.prefixShare !== undefined
    ? prefixCacheRead(tier, step, input, step.prefixShare)
    : directCacheRead(tier, step, input);

const estimatedSplit = (tier: Tier, step: Step, input: EstimationInputs, price: ReturnType<typeof priceFor>) => {
  const { cached, cachedSd } = estimatedCacheRead(tier, step, input);
  const uncached = Math.max(0, step.inputTokens - cached);
  const byClass = classWriteSplit(tier, step, input, price, uncached);
  const written = byClass?.written ?? Math.min(uncached, step.inputTokens * clamp01(input.writeShare ?? step.newTokenShare));
  const writePrice = byClass?.writePrice ?? writePriceFor(tier, price, input);
  return { price, cached, cachedSd, written, writePrice, ordinary: Math.max(0, step.inputTokens - cached - written) };
};

/* Cache token split for one turn.
   Measured: the observed read/write shares ARE the tokens; no minimum gate
   and no recompute cap are applied a second time to actual hits.
   Estimated: caller-predicted prefix/read shares (see estimatedSplit). */
const cacheSplit = (tier: Tier, step: Step, input: EstimationInputs, profile: ProviderProfile) => {
  const price = priceFor(profile, tier.id, step.inputTokens);
  if (input.cacheMode === 'estimated') return estimatedSplit(tier, step, input, price);
  const writeShare = clamp01(input.writeShare ?? step.newTokenShare);
  const fraction = clamp01(tier.freezeWhileWaiting ? step.batchCache * clamp01(input.batchCacheScale) : step.liveCache);
  const cached = step.inputTokens * fraction;
  const rawWritten = Math.min(Math.max(0, step.inputTokens - cached), step.inputTokens * writeShare);
  const byClass = classWriteSplit(tier, step, input, price, rawWritten);
  const written = byClass?.written ?? rawWritten;
  return { price, cached, cachedSd: 0, written, writePrice: byClass?.writePrice ?? writePriceFor(tier, price, input), ordinary: Math.max(0, step.inputTokens - cached - written) };
};

/* One state per lineage. Pool isolation limits reads, not evidence: an
   edit breaks continuity even in pools the current turn does not use. */
export type CacheTurnFacts = {
  readonly submittedStartMs: number;
  readonly inputTokens: number;
  /* Common prefix with the immediately preceding prompt, not a write target. */
  readonly prefixTokens: number;
  /* FI block evidence and provider billing use different tokenizers. */
  readonly rawPrefixTokens?: number;
  readonly rawInputTokens?: number;
  readonly rawStaticPrefixTokens?: number;
  /* Cache breakpoint position this turn (tokens newly eligible to be
     written). Defaults to inputTokens (end-of-prompt breakpoint). */
  readonly writeTargetTokens?: number;
  readonly prefixKey: string;
  readonly staticPrefixTokens?: number;
  readonly staticPrefixKey?: string;
  readonly compaction?: boolean;
  readonly warmerTouchesMs?: readonly number[];
  readonly writeId?: string;
  /* Optional distinct write class for the static breakpoint (e.g. '12h'
     static + '30m' conversation tail). */
  readonly staticWriteId?: string;
  /* False disables NEW writes while still allowing reads/refresh of live
     entries (Gemini cache_control mode=off semantics). Default true. */
  readonly writeEnabled?: boolean;
  /* Uncached tail after the last breakpoint (e.g. GPT-6.2+ top-level
     instructions): counted in inputTokens for band pricing, never read or
     written. */
  readonly trailingUncachedTokens?: number;
  /* Delay before a written entry becomes readable. Default 0. */
  readonly availabilityDelayMs?: number;
  /* Bracket TTL (seconds) for best-effort 'implicit' classes. */
  readonly implicitTtlSeconds?: number;
  /* Retention sensitivities: by default a paid suffix renews the whole
     breakpoint, a 12h read gets the short floor, and implicit hits refresh. */
  readonly suffixOnly?: boolean;
  readonly fullLongRefresh?: boolean;
  readonly implicitRefresh?: boolean;
};
export type CacheWriteSlice = { readonly classId: string; readonly tokens: number };
export type CacheTurnOutcome = {
  readonly readTokens: number;
  readonly writeTokens: number;
  readonly writeClasses: readonly CacheWriteSlice[];
  readonly writeClassId: string | undefined;
  readonly ordinaryTokens: number;
  readonly matchedTokens: number;
  readonly hit: boolean;
  readonly execStartMs: number;
};
type CacheKeys = Pick<CacheTurnFacts, 'prefixKey' | 'staticPrefixKey'> &
  Partial<Pick<CacheTurnFacts, 'prefixTokens' | 'rawPrefixTokens' | 'rawStaticPrefixTokens' | 'staticPrefixTokens' | 'compaction' | 'inputTokens' | 'trailingUncachedTokens'>>;
export type CacheEntryState = {
  readonly prefixKey: string;
  readonly staticPrefixKey?: string;
  readonly prefixTokens: number;
  readonly rawTokens?: number;
  readonly classId: string;
  readonly ttlSeconds: number;
  readonly expiryMs: number;
  readonly createdMs: number;
  readonly refreshFloorMs: number;
};
/* Replace changed entries and lists. Cloned states can share everything else. */
export type CacheState = Map<string, readonly CacheEntryState[]> & {
  /* A lineage's tokenizer estimate survives pool switches and expiry. */
  staticAnchor?: { readonly raw: number; readonly tokens: number };
};
export const createCacheState = (): CacheState => new Map();
export const cloneCacheState = (state: CacheState): CacheState => Object.assign(new Map(state), state);
const poolKey = (profileId: string, pool: string): string => `${profileId}|${pool}`;
const readable = (e: CacheEntryState, atMs: number): boolean => e.createdMs <= atMs && atMs < e.expiryMs;
const eligibleInput = (keys: CacheKeys): number =>
  Math.max(0, (keys.inputTokens ?? Infinity) - Math.max(0, keys.trailingUncachedTokens ?? 0));
const commonTokens = (keys: CacheKeys): number => Math.min(keys.prefixTokens ?? Infinity, eligibleInput(keys));

/* An explicit write proves exactly one boundary. Implicit caching can
   reuse a shorter common prefix, but cannot recover discarded tokens. */
const coverage = (e: CacheEntryState, keys: CacheKeys, cap: number): number => {
  if (e.prefixKey !== keys.prefixKey) return 0;
  const raw = keys.rawPrefixTokens ?? Infinity;
  if (e.staticPrefixKey !== undefined) {
    if (e.staticPrefixKey !== keys.staticPrefixKey || (e.rawTokens ?? 0) > (keys.rawStaticPrefixTokens ?? Infinity)) return 0;
    // A proven static position is more precise than the changing whole-prompt ratio.
    if (e.rawTokens && e.rawTokens === keys.rawStaticPrefixTokens && (keys.rawPrefixTokens ?? 0) >= e.rawTokens) cap = eligibleInput(keys);
    cap = Math.min(cap, keys.staticPrefixTokens ?? (keys.compaction ? 0 : Infinity));
  } else if (keys.compaction) return 0;
  if (e.rawTokens && e.rawTokens > raw) cap = Math.min(cap, Math.floor(raw * e.prefixTokens / e.rawTokens));
  if (e.prefixTokens <= cap) return e.prefixTokens;
  return e.classId === 'implicit' ? cap : 0;
};
const clipped = (e: CacheEntryState, keys: CacheKeys, n: number): CacheEntryState => {
  if (n === e.prefixTokens) return e;
  const rawTokens = e.rawTokens && Math.min(e.rawTokens, keys.rawPrefixTokens ?? Infinity);
  return { ...e, prefixTokens: n, rawTokens };
};

/* Longest remaining lease. Pass current facts before execution and just
   the keys afterwards: the previous LCP does not cap a new write. */
export const longestSessionEntry = (
  state: CacheState, profileId: string, pool: string, keys: CacheKeys, minTokens: number, atMs: number,
): CacheEntryState | undefined => {
  const cap = commonTokens(keys);
  let best: CacheEntryState | undefined;
  for (const e of state.get(poolKey(profileId, pool)) ?? []) {
    if (!readable(e, atMs)) continue;
    const n = coverage(e, keys, cap);
    if (n <= 0 || n < minTokens) continue;
    if (!best || e.expiryMs > best.expiryMs || (e.expiryMs === best.expiryMs && n > best.prefixTokens)) {
      best = clipped(e, keys, n);
    }
  }
  return best;
};

export const sessionPoolWallLifeSec = (
  state: CacheState, profileId: string, pool: string, keys: CacheKeys, minTokens: number, atMs: number,
): number => {
  const e = longestSessionEntry(state, profileId, pool, keys, minTokens, atMs);
  return e ? (e.expiryMs - atMs) / 1000 : 0;
};

const replacePool = (state: CacheState, key: string, entries: CacheEntryState[]): void => {
  if (entries.length) state.set(key, entries); else state.delete(key);
};
export const pruneCacheState = (state: CacheState, atMs: number): void => {
  for (const [key, entries] of state) {
    if (entries.some(e => e.expiryMs <= atMs)) replacePool(state, key, entries.filter(e => e.expiryMs > atMs));
  }
};

const refreshFloorMsFor = (tier: Tier, write: CacheWrite): number =>
  (write.id === '12h' ? tier.cache.retentionSeconds ?? write.ttlSeconds : write.ttlSeconds) * 1000;
const resolveWriteById = (
  tier: Tier, id: string | undefined, input: EstimationInputs, implicitTtlSeconds?: number,
): CacheWrite => {
  const writes = effectiveWrites(tier, input);
  const targetId = id ?? writes[0]?.id;
  const write = writes.find((w) => w.id === targetId);
  if (!write) throw new Error(`cache write '${targetId}' not found on ${tier.id}`);
  if (write.id !== 'implicit' || implicitTtlSeconds === undefined) return write;
  if (!Number.isFinite(implicitTtlSeconds) || implicitTtlSeconds < 0) throw new Error('Invalid implicit TTL');
  return { ...write, ttlSeconds: implicitTtlSeconds };
};

const refresh = (e: CacheEntryState, atMs: number, facts: CacheTurnFacts): CacheEntryState => {
  if (e.classId === 'implicit' && facts.implicitRefresh === false) return e;
  const restart = facts.fullLongRefresh && e.classId === '12h' &&
    (facts.writeId === '12h' || (facts.staticWriteId === '12h' && e.prefixTokens <= (facts.staticPrefixTokens ?? 0)));
  const expiryMs = atMs + (restart ? e.ttlSeconds * 1000 : e.refreshFloorMs);
  return expiryMs > e.expiryMs ? { ...e, expiryMs } : e;
};

/* Apply adjacent evidence even to pending writes and idle pools. Only
   copy an idle list if this turn changed what it can still match. */
const continuousEntries = (
  entries: readonly CacheEntryState[], facts: CacheTurnFacts, cap: number, active: boolean, atMs: number,
): CacheEntryState[] | undefined => {
  const touches = active && facts.warmerTouchesMs ? [...facts.warmerTouchesMs].sort((a, b) => a - b) : undefined;
  let kept: CacheEntryState[] | undefined = active ? [] : undefined;
  for (let i = 0; i < entries.length; i++) {
    let e = entries[i];
    const n = coverage(e, facts, cap);
    if (touches) for (const t of touches) if (t <= atMs && readable(e, t)) e = refresh(e, t, facts);
    if (!kept && n === e.prefixTokens) continue;
    kept ??= entries.slice(0, i);
    if (n > 0 && (!active || atMs < e.expiryMs)) kept.push(clipped(e, facts, n));
  }
  return kept;
};
const currentPool = (state: CacheState, key: string, facts: CacheTurnFacts, atMs: number): CacheEntryState[] => {
  const cap = commonTokens(facts);
  let current: CacheEntryState[] | undefined;
  for (const [k, entries] of state) {
    const kept = continuousEntries(entries, facts, cap, k === key, atMs);
    if (k === key) current = kept;
    else if (kept) replacePool(state, k, kept);
  }
  return current ?? [];
};

const breakpoints = (tier: Tier, facts: CacheTurnFacts, input: EstimationInputs) => {
  const tail = resolveWriteById(tier, facts.writeId, input, facts.implicitTtlSeconds);
  const target = Math.min(eligibleInput(facts), facts.writeTargetTokens ?? Infinity);
  const selected = facts.staticWriteId === undefined ? undefined : resolveWriteById(tier, facts.staticWriteId, input);
  const n = facts.staticPrefixTokens ?? 0;
  const boundary = selected && selected.id !== 'implicit' && n >= tier.cache.minTokens && n <= target ? n : 0;
  if (boundary && selected?.id === '5m' && tail.id === '1h') throw new Error('1h breakpoint must precede 5m');
  // OpenAI applies the longest overlapping lifetime to each selected write.
  const head = boundary && selected && tail.id !== '12h' ? selected : tail;
  const enabled = facts.writeEnabled !== false && target >= tier.cache.minTokens;
  const longEnd = tail.id === '12h' || tail.id === '1h' ? target : boundary;
  return { tail, head, target, boundary, enabled, longEnd: enabled ? longEnd : 0 };
};
type Breakpoints = ReturnType<typeof breakpoints>;
const wider = (e: CacheEntryState, best?: CacheEntryState): boolean => !best || e.prefixTokens > best.prefixTokens ||
  (e.prefixTokens === best.prefixTokens && (e.ttlSeconds > best.ttlSeconds || (e.ttlSeconds === best.ttlSeconds && e.expiryMs > best.expiryMs)));

const lookup = (entries: CacheEntryState[], plan: Breakpoints, atMs: number, minimum: number) => {
  let hit: CacheEntryState | undefined;
  let long: CacheEntryState | undefined;
  let stat: CacheEntryState | undefined;
  for (const e of entries) {
    if (!readable(e, atMs) || e.prefixTokens > plan.target || e.prefixTokens < minimum) continue;
    if (wider(e, hit)) hit = e;
    if ((e.classId === '12h' || e.classId === '1h') && wider(e, long)) long = e;
    if (e.staticPrefixKey !== undefined && wider(e, stat)) stat = e;
  }
  // Anthropic excludes a 5m hit only if a later 1h breakpoint misses.
  if (hit?.classId === '5m' && hit.prefixTokens < plan.longEnd && plan.head.id === '1h') hit = long;
  const matched = hit?.prefixTokens ?? 0;
  // OpenAI bills upgrades, not the already-long portion or a short tail beyond the upgrade.
  const upgrade = plan.head.id === '12h' ? Math.max(0, Math.min(matched, plan.longEnd) - (long?.prefixTokens ?? 0)) : 0;
  return { hit, long, stat, matched, upgrade };
};
type Lookup = ReturnType<typeof lookup>;

const refreshHits = (entries: CacheEntryState[], found: Lookup, facts: CacheTurnFacts, atMs: number): number => {
  const { hit, long, stat, matched, upgrade } = found;
  if (matched === upgrade) return Infinity;
  let dependency = Infinity;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if ((e !== hit && e !== long && e !== stat) || e.prefixTokens > matched) continue;
    if (upgrade && e.classId === '30m' && e.prefixTokens <= upgrade + (long?.prefixTokens ?? 0)) continue;
    const updated = refresh(e, atMs, facts);
    entries[i] = updated;
    if (e === long || e.classId === 'implicit') dependency = updated.expiryMs;
  }
  return dependency;
};

/* Assume the most recent 20 conversation writes are reachable lookup
   positions. Static breakpoints are selected separately. Implicit matches
   need only the longest currently available prefix and pending writes. */
const LOOKBACK = 20;
const retainEntry = (entries: CacheEntryState[], next: CacheEntryState, atMs: number): void => {
  if (next.createdMs >= next.expiryMs) return;
  if (next.classId === 'implicit') {
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e.prefixTokens <= next.prefixTokens && e.expiryMs <= next.expiryMs && next.createdMs <= Math.max(atMs, e.createdMs)) entries.splice(i, 1);
    }
  } else if (entries.length >= LOOKBACK) {
    const stat = next.staticPrefixKey !== undefined;
    let count = 0;
    for (let i = entries.length - 1; i >= 0; i--) {
      if ((entries[i].staticPrefixKey !== undefined) === stat && ++count >= LOOKBACK) entries.splice(i, 1);
    }
  }
  entries.push(next);
};

const storeWrite = (
  entries: CacheEntryState[], tier: Tier, facts: CacheTurnFacts, atMs: number, dependency: number,
  prefixTokens: number, write: CacheWrite, staticPrefixKey?: string,
): void => {
  const restricted = (write.id === '12h' && facts.suffixOnly) || (write.id === 'implicit' && facts.implicitRefresh === false);
  const expiryMs = Math.min(atMs + write.ttlSeconds * 1000, restricted ? dependency : Infinity);
  retainEntry(entries, {
    prefixKey: facts.prefixKey, staticPrefixKey, prefixTokens, classId: write.id, ttlSeconds: write.ttlSeconds,
    rawTokens: staticPrefixKey ? facts.rawStaticPrefixTokens : facts.rawInputTokens,
    expiryMs, createdMs: atMs + (facts.availabilityDelayMs ?? 0), refreshFloorMs: refreshFloorMsFor(tier, write),
  }, atMs);
};

const billWrites = (plan: Breakpoints, found: Lookup) => {
  const { head, tail, boundary, target, enabled } = plan;
  const covered = head.id === '12h' ? found.long?.prefixTokens ?? 0 : found.matched;
  const first = enabled ? Math.max(0, boundary - covered) : 0;
  const writeTokens = enabled ? target - found.matched + found.upgrade : 0;
  const last = writeTokens - first;
  const writeClasses: CacheWriteSlice[] = [];
  if (first && last && head.id !== tail.id) writeClasses.push({ classId: head.id, tokens: first }, { classId: tail.id, tokens: last });
  else if (writeTokens) writeClasses.push({ classId: first ? head.id : tail.id, tokens: writeTokens });
  const writeClassId = writeTokens ? (first >= last ? head.id : tail.id) : undefined;
  return { first, last, writeTokens, writeClassId, writeClasses };
};

const executionStart = (tier: Tier, facts: CacheTurnFacts, input: EstimationInputs): number => {
  const atMs = facts.submittedStartMs + (tier.freezeWhileWaiting ? tierWait(tier, input) * 1000 : 0);
  const delay = facts.availabilityDelayMs ?? 0;
  if (!Number.isFinite(atMs + delay) || atMs < facts.submittedStartMs || delay < 0) throw new Error('Invalid cache clock');
  return atMs;
};

export const advanceCacheTurn = (
  state: CacheState, profile: ProviderProfile, tier: Tier, facts: CacheTurnFacts, input: EstimationInputs,
): CacheTurnOutcome => {
  const execStartMs = executionStart(tier, facts, input);
  const key = poolKey(profile.id, tier.cachePool ?? 'shared');
  const plan = breakpoints(tier, facts, input);
  const entries = currentPool(state, key, facts, execStartMs);
  const found = lookup(entries, plan, execStartMs, tier.cache.minTokens);
  const { first, last, writeTokens, writeClasses, writeClassId } = billWrites(plan, found);
  const dependency = refreshHits(entries, found, facts, execStartMs);
  if (first && facts.staticPrefixKey) storeWrite(entries, tier, facts, execStartMs, dependency, plan.boundary, plan.head, facts.staticPrefixKey);
  if (last) storeWrite(entries, tier, facts, execStartMs, dependency, plan.target, plan.tail);
  replacePool(state, key, entries);
  const matchedTokens = found.matched;
  const reads = cacheableReadTokens(tier, matchedTokens, facts.inputTokens - matchedTokens) - found.upgrade;
  const readTokens = tier.freezeWhileWaiting ? reads * clamp01(input.batchCacheScale) : reads;
  const ordinaryTokens = facts.inputTokens - readTokens - writeTokens;
  return { readTokens, writeTokens, writeClasses, writeClassId, ordinaryTokens, matchedTokens, hit: readTokens > 0, execStartMs };
};

/* Measured-mode Step carrying a stateful outcome's exact token split. */
export const cacheOutcomeStep = (base: Step, outcome: CacheTurnOutcome): Step => {
  const inputTokens = outcome.readTokens + outcome.writeTokens + outcome.ordinaryTokens;
  const share = (n: number): number => (inputTokens > 0 ? n / inputTokens : 0);
  const writeSharesByClass: Record<string, number> | undefined = outcome.writeTokens ? {} : undefined;
  if (writeSharesByClass) for (const slice of outcome.writeClasses) writeSharesByClass[slice.classId] = share(slice.tokens);
  return {
    ...base, inputTokens, liveCache: share(outcome.readTokens), batchCache: share(outcome.readTokens),
    newTokenShare: share(outcome.writeTokens), liveCacheSd: 0, batchCacheSd: 0,
    writeSharesByClass,
  };
};

/* Derived $ for one suspend+restore cycle: machine time for both edges at
   the host slot rate, snapshot GiB written once, and GiB-months of disk
   residency over the provider wait (Little: mean frozen jobs are sized
   from the same waits in assess()). A flat override scaled by MiB/128
   replaces the derivation when set. */
/* WHY floor per shard: Erlang C is defined for integer servers; the
   remainder slots are the honest pooling loss of partitioning. */
const poolShape = (input: EstimationInputs) => {
  const shards = Math.max(1, Math.floor(input.shards) || 1);
  const perShardSlots = shards === 1 ? input.activeSlots
    : input.activeSlots > 0 ? Math.max(1, Math.floor(input.activeSlots / shards)) : 0;
  return { shards, perShardSlots, fleetSlots: perShardSlots * shards };
};

/* Cache-miss share of one delta: seconds to transfer it once per cycle. */
const transferSeconds = (input: EstimationInputs, snapshotMiB: number): number => {
  const miss = 1 - clamp01(input.rootCacheHitShare);
  const rate = Math.max(0, input.transferGiBPerSecond);
  return miss > 0 && rate > 0 ? miss * (Math.max(0, snapshotMiB) / 1024) / rate : 0;
};

/* One suspend+restore cycle: both edges plus any miss transfer. */
const cycleSeconds = (input: EstimationInputs, snapshotMiB: number): number =>
  2 * Math.max(0, input.freezeRestoreSeconds) + transferSeconds(input, snapshotMiB);

const derivedSnapshotUsd = (input: EstimationInputs, snapshotMiB: number, waitSeconds: number): number => {
  const snapshotGiB = Math.max(0, snapshotMiB) / 1024;
  const timeUsd = (cycleSeconds(input, snapshotMiB) / 3600) * Math.max(0, input.hostUsdPerSlotHour);
  const writeUsd = snapshotGiB * Math.max(0, input.diskWriteUsdPerGiB);
  const transferUsd = (1 - clamp01(input.rootCacheHitShare)) * snapshotGiB * Math.max(0, input.transferUsdPerGiB);
  const storageUsd = snapshotGiB * (Math.max(0, input.storageUsdPerGiBMonth) / 730) * (Math.max(0, waitSeconds) / 3600);
  return timeUsd + writeUsd + transferUsd + storageUsd;
};

const snapshotCostForAttempt = (input: EstimationInputs, waitSeconds: number): number => {
  const snapshotMiB = effectiveSnapshot(input);
  if (input.snapshotCostOverrideUsd !== null) {
    return Math.max(0, input.snapshotCostOverrideUsd) * snapshotMiB / SIMULATION.suspendReferenceMiB;
  }
  return derivedSnapshotUsd(input, snapshotMiB, waitSeconds);
};

/* One successful attempt: discounted API parts, fee on discounted API,
   storage, and snapshot when frozen (0 for hold-resident: the caller sets
   holding instead). */
const successBreakdown = (tier: Tier, step: Step, input: EstimationInputs, profile: ProviderProfile, split: ReturnType<typeof cacheSplit>, snapshotUsd: number): CostBreakdown => {
  const f = clockFactorFor(profile, input);
  const writePrice = split.writePrice;
  const api = {
    ordinary: (split.ordinary * split.price.input * f) / 1_000_000,
    cacheRead: (split.cached * split.price.cacheRead * f) / 1_000_000,
    cacheWrite: (split.written * writePrice * f) / 1_000_000,
    output: (step.outputTokens * split.price.output * f) / 1_000_000,
  };
  const storageRate = tier.cache.storageUsdPerMillionTokenHour;
  const storage = storageRate !== undefined && split.cached > 0
    ? (split.cached / 1_000_000) * storageRate * retentionHours(tier, input) : 0;
  return {
    ...api,
    storage,
    fee: (api.ordinary + api.cacheRead + api.cacheWrite + api.output) * feeRateFor(input, profile),
    snapshot: snapshotUsd,
    holding: 0,
  };
};

/* Billed share of a FAILED attempt: vendor API parts scaled by the billed
   share (0 for unbilled expiry), fee on the billed part,
   but the local snapshot is always due on a frozen attempt. */
const failureBreakdown = (tier: Tier, face: CostBreakdown, input: EstimationInputs, profile: ProviderProfile): CostBreakdown => {
  const billed = tier.id === 'batch' && tier.expiredBilling === 'unknown' ? clamp01(input.expiryBilledShare) : 0;
  const api = (face.ordinary + face.cacheRead + face.cacheWrite + face.output) * billed;
  return {
    ordinary: face.ordinary * billed,
    cacheRead: face.cacheRead * billed,
    cacheWrite: face.cacheWrite * billed,
    output: face.output * billed,
    storage: 0,
    fee: api * feeRateFor(input, profile),
    snapshot: face.snapshot,
    holding: face.holding,
  };
};

type Attempt = {
  breakdown: CostBreakdown;
  segment: number;
  queueVisits: number;
  frozenVisits: number;
  latency: number;
};

type TurnTotals = {
  cost: CostBreakdown;
  segment: number;
  queueVisits: number;
  frozenVisits: number;
  latency: number;
  latencyExtra: number;
  failureProb: number;
};

const zeroTurnTotals = (): TurnTotals => ({
  cost: zeroBreakdown(), segment: 0, queueVisits: 0, frozenVisits: 0,
  latency: 0, latencyExtra: 0, failureProb: 0,
});

const addAttempt = (totals: TurnTotals, prob: number, attempt: Attempt): void => {
  if (prob <= 0) return;
  addScaled(totals.cost, attempt.breakdown, prob);
  totals.segment += prob * attempt.segment;
  totals.queueVisits += prob * attempt.queueVisits;
  totals.frozenVisits += prob * attempt.frozenVisits;
  totals.latency += prob * attempt.latency;
};

const addRetryDelay = (totals: TurnTotals, prob: number, delay: number): void => {
  totals.latencyExtra += prob * delay;
};

const buildAttempts = (tier: Tier, step: Step, input: EstimationInputs, face: CostBreakdown, fail: CostBreakdown, split: ReturnType<typeof cacheSplit>, frozen: boolean, hold: boolean, wait: number) => {
  const tool = step.toolSeconds * input.toolScale;
  const prefill = (split.ordinary + split.written) / input.prefillTokensPerSecond;
  const baseLive = input.liveFixedSeconds + step.outputTokens / input.liveTokensPerSecond + prefill + tool;
  const success: Attempt = hold
    ? { breakdown: face, segment: wait + input.freezeRestoreSeconds + tool, queueVisits: 1, frozenVisits: 0, latency: 0 }
    : frozen
      ? { breakdown: face, segment: cycleSeconds(input, effectiveSnapshot(input)) + tool, queueVisits: 2, frozenVisits: 1, latency: wait }
      : { breakdown: face, segment: baseLive, queueVisits: 1, frozenVisits: 0, latency: 0 };
  const failLatency = tier.id === 'batch' ? (tier.expirySeconds ?? tier.targetSeconds ?? wait) : 0;
  const failure: Attempt = {
    breakdown: fail, segment: success.segment, queueVisits: success.queueVisits,
    frozenVisits: success.frozenVisits, latency: frozen && !hold ? failLatency : 0,
  };
  return { success, failure };
};

const blendLiveFallback = (totals: TurnTotals, success: Attempt, failure: Attempt, liveEv: TurnEval, p: number, delay: number): void => {
  addAttempt(totals, 1 - p, success);
  addAttempt(totals, p, failure);
  addRetryDelay(totals, p, delay);
  // One live success ends the turn; do not blend its failure probability again.
  addScaled(totals.cost, liveEv.face, p);
  totals.segment += p * liveEv.segment;
  totals.queueVisits += p * liveEv.queueVisits;
  totals.latencyExtra += p * liveEv.latencyExtra;
};

const blendResubmit = (totals: TurnTotals, success: Attempt, failure: Attempt, p: number, n: number, delay: number): void => {
  let reach = 1;
  for (let k = 0; k <= n; k++) {
    addAttempt(totals, reach * (1 - p), success);
    addAttempt(totals, reach * p, failure);
    if (k < n) addRetryDelay(totals, reach * p, delay);
    reach *= p;
  }
  totals.failureProb = reach;
};

const blendAttempts = (
  totals: TurnTotals, success: Attempt, failure: Attempt, tier: Tier,
  input: EstimationInputs, liveEv: TurnEval | null, p: number, n: number, delay: number,
): void => {
  if (p <= 0) {
    addAttempt(totals, 1, success);
  } else if (n > 0 && input.retryPolicy === 'live' && liveEv && liveEv.tier.id !== tier.id) {
    blendLiveFallback(totals, success, failure, liveEv, p, delay);
  } else {
    blendResubmit(totals, success, failure, p, n, delay);
  }
};

const turnEvalResult = (
  tier: Tier, input: EstimationInputs, profile: ProviderProfile, hold: boolean,
  face: CostBreakdown, totals: TurnTotals, boundFrozenVisits: number, expectedCostSd: number,
): TurnEval => ({
  tier, hold, cost: totals.cost, face,
  faceCost: breakdownSum(face),
  expectedCost: breakdownSum(totals.cost),
  expectedCostSd,
  failureProb: totals.failureProb, segment: totals.segment, queueVisits: totals.queueVisits,
  frozenVisits: totals.frozenVisits, latency: totals.latency, latencyExtra: totals.latencyExtra,
  boundFrozenVisits,
  profileId: profile.id, tierId: tier.id, cacheWriteId: selectedWrite(tier, input)?.id,
  effort: 1,
});

const evalTurn = (tier: Tier, step: Step, input: EstimationInputs, profile: ProviderProfile, liveEv: TurnEval | null, hold = false, holdRatePerSecond = 0): TurnEval => {
  const frozen = tier.freezeWhileWaiting;
  const split = cacheSplit(tier, step, input, profile);
  const wait = tierWait(tier, input);
  const face = successBreakdown(tier, step, input, profile, split, frozen && !hold ? snapshotCostForAttempt(input, wait) : 0);
  /* Hold-resident time replaces a snapshot with utilization-scaled slot cost. */
  if (hold) face.holding = wait * Math.max(0, holdRatePerSecond);
  const fail = failureBreakdown(tier, face, input, profile);
  const { success, failure } = buildAttempts(tier, step, input, face, fail, split, frozen, hold, wait);
  const p = tier.id === 'batch' ? clamp01(input.expiryRate) : 0;
  const n = Math.max(0, Math.floor(input.retryCount));
  const delay = Math.max(0, input.retryDelaySeconds);
  const totals = zeroTurnTotals();
  blendAttempts(totals, success, failure, tier, input, liveEv, p, n, delay);
  const boundFrozenVisits = !frozen || hold ? 0 : (p > 0 && input.retryPolicy === 'resubmit' ? n + 1 : 1);
  /* Retry blending conservatively keeps the single-attempt cache sd. */
  const expectedCostSd = (split.cachedSd * Math.max(0, split.price.input - split.price.cacheRead) * clockFactorFor(profile, input)) / 1_000_000;
  return turnEvalResult(tier, input, profile, hold, face, totals, boundFrozenVisits, expectedCostSd);
};

/* Per-turn public pricing for replay/simulation. Same arithmetic as
   estimateQueue's per-turn eval; callers pass the hold rate (host slot
   rate x baseline utilization) because utilization is queue-wide. */
export type TurnPrice = {
  breakdown: CostBreakdown;
  face: CostBreakdown;
  expectedCost: number;
  expectedCostSd: number;
  faceCost: number;
  tier: Tier;
  /* Hold-resident variant of a frozen tier (no snapshot, pays holding). */
  hold: boolean;
  /* Provider wait for this tier (tierWaitSeconds override or catalog seed). */
  waitSeconds: number;
};

export const priceTurn = (
  profile: ProviderProfile,
  route: Route,
  step: Step,
  input: EstimationInputs,
  hold = false,
  holdRatePerSecond = 0,
): TurnPrice => {
  const tier = tierById(profile, route);
  const liveIdx = Math.max(0, profile.tiers.findIndex((t) => t.id === 'live'));
  const liveEv = route !== 'live' && input.retryPolicy === 'live'
    ? evalTurn(profile.tiers[liveIdx], step, input, profile, null)
    : null;
  const ev = evalTurn(tier, step, input, profile, liveEv, hold, holdRatePerSecond);
  return { breakdown: ev.cost, face: ev.face, expectedCost: ev.expectedCost, expectedCostSd: ev.expectedCostSd, faceCost: ev.faceCost, tier, hold, waitSeconds: tierWait(tier, input) };
};

/* Advance a stateful cache turn and price it in measured mode. Advances
   the GIVEN state: callers evaluating alternative routes for one turn
   pass cloneCacheState copies and commit only the chosen copy. */
export const priceStatefulTurn = (
  state: CacheState, profile: ProviderProfile, route: Route, baseStep: Step,
  facts: CacheTurnFacts, input: EstimationInputs, hold = false, holdRatePerSecond = 0,
): { outcome: CacheTurnOutcome; priced: TurnPrice } => {
  const tier = tierById(profile, route);
  const outcome = advanceCacheTurn(state, profile, tier, facts, input);
  const shaped: EstimationInputs = {
    // The stateful outcome already moved degraded reads into ordinary input.
    ...input, profileId: profile.id, cacheMode: 'measured', batchCacheScale: 1,
    cacheWriteIds: outcome.writeClassId ? { ...input.cacheWriteIds, [route]: outcome.writeClassId } : input.cacheWriteIds,
  };
  const priced = priceTurn(profile, route, cacheOutcomeStep(baseStep, outcome), shaped, hold, holdRatePerSecond);
  return { outcome, priced };
};

/* Cost of switching provider/model mid-session: the cached prefix is read at
   ordinary input instead of cache-read price, plus any cache-write premium
   to re-establish the prefix on the next provider's live tier. */
export const switchCostUsd = (
  prev: ProviderProfile,
  next: ProviderProfile,
  cachedPrefixTokens: number,
  input: EstimationInputs = ESTIMATION_DEFAULTS,
): number => {
  const tokens = Math.max(0, cachedPrefixTokens);
  if (prev.id === next.id || tokens === 0) return 0;
  const tier = next.tiers.find((t) => t.id === 'live') ?? next.tiers[0];
  const price = priceFor(next, tier.id, tokens);
  const writePrice = writePriceFor(tier, price, input);
  const lostRead = tokens * Math.max(0, price.input - price.cacheRead);
  const writePremium = tokens * Math.max(0, writePrice - price.input);
  return (lostRead + writePremium) / 1_000_000;
};

type Mix = {
  profile: ProviderProfile;
  assignment: readonly number[];
  active: number;
  liveActive: number;
  visits: number;
  queueVisits: number;
  frozenLatencyTotal: number;
  latencyExtraTotal: number;
  costPer1000: number;
  failurePerJob: number;
  boundWindowWaitPerJob: number;
  boundFrozenVisitsPerJob: number;
  allFrozenBounded: boolean;
  hasFrozen: boolean;
  brk: CostBreakdown;
  routes: Output['routes'];
  liveExpectedPer1000: number;
  batchExpectedPer1000: number | null;
  batchSnapshotPer1000: number | null;
  turnsPer1000: number;
  batchAvailable: boolean;
  forcedRouteOffered: boolean;
  sizingDiskGiB: number | null;
};

type Assess = {
  mix: Mix;
  offeredLoad: number;
  stable: boolean;
  meanVisitWait: number | null;
  meanCompletionSeconds: number | null;
  meanFrozenJobs: number | null;
  meanFrozenDiskGiB: number | null;
  sizingFrozenJobs: number | null;
  sizingFrozenDiskGiB: number | null;
  windowFrozenJobs: number | null;
  windowFrozenDiskGiB: number | null;
  fitsMachine: boolean;
  feasible: boolean;
  reason: string | null;
  violation: number;
};


const batchCacheScaleNote = (scale: number): string | null =>
  scale === 1 ? null : `batchCacheScale ${scale.toFixed(2)}: measured batchCache scaled down for frozen/hold tiers (realized-discount sensitivity)`;

type EstimateBase = {
  input: EstimationInputs;
  fanoutChildren: number;
  familySize: number;
  selected: WorkloadSteps;
  profile: ProviderProfile;
  offered: ReadonlySet<Route>;
  forcedRouteOffered: boolean;
  liveTier: Tier;
  lambda: number;
  snapshot: number;
  pool: ReturnType<typeof poolShape>;
  peakRamGiB: number;
};

type EstimateContext = EstimateBase & {
  baselineUtil: number;
  matrix: TurnEval[][];
  liveOptIdx: number[];
  fixedIdx: (number | null)[];
  fixedInvalid: boolean;
};

/* Fan-out scales total work, while completion remains the member critical path. */
const workloadForEstimate = (input: EstimationInputs, workload?: WorkloadSteps) => {
  const fanoutChildren = Math.max(0, Math.floor(input.fanoutChildren || 0));
  const familySize = fanoutChildren + 1;
  const baseWorkload = workload ?? MIXED_WORKLOAD;
  const selected: WorkloadSteps = familySize === 1 ? baseWorkload : {
    ...baseWorkload,
    turnsPerStep: baseWorkload.turnsPerStep.map((t) => t * familySize),
  };
  return { fanoutChildren, familySize, selected };
};

const estimateBaseContext = (input: EstimationInputs, workload?: WorkloadSteps): EstimateBase => {
  const shape = workloadForEstimate(input, workload);
  const profile = profileById(input.profileId);
  const offered = new Set(profile.tiers.map((t) => t.id));
  const forcedRouteOffered = offered.has(input.mode);
  const liveIdx = Math.max(0, profile.tiers.findIndex((t) => t.id === 'live'));
  const liveTier = profile.tiers[liveIdx];
  return {
    input, ...shape, profile, offered, forcedRouteOffered, liveTier,
    lambda: input.jobsPerHour / 3600,
    snapshot: effectiveSnapshot(input),
    pool: poolShape(input),
    peakRamGiB: input.activeSlots * input.vmMiB / 1024,
  };
};

const liveEvalsFor = (context: EstimateBase): TurnEval[] =>
  context.selected.steps.map((step) => evalTurn(context.liveTier, step, context.input, context.profile, null));

const baselineUtilization = (context: EstimateBase, liveEvals: readonly TurnEval[]): number =>
  context.input.activeSlots > 0
    ? clamp01(context.lambda * context.selected.steps.reduce((sum, _step, i) => sum + context.selected.weights[i] * context.selected.turnsPerStep[i] * liveEvals[i].segment, 0) / context.input.activeSlots)
    : 0;

/* Hold pricing uses all-live utilization so declared-plan costs stay comparable. */
const stepEvaluations = (context: EstimateBase, step: Step, i: number, liveEvals: readonly TurnEval[], holdRatePerSecond: number): TurnEval[] => {
  const liveEv = liveEvals[i];
  const evals: TurnEval[] = [];
  for (const tier of context.profile.tiers) {
    if (tier.id === 'live') { evals.push(liveEv); continue; }
    evals.push(evalTurn(tier, step, context.input, context.profile, liveEv));
    if (tier.freezeWhileWaiting) evals.push(evalTurn(tier, step, context.input, context.profile, liveEv, true, holdRatePerSecond));
  }
  return evals;
};

const matrixFor = (context: EstimateBase, liveEvals: readonly TurnEval[], holdRatePerSecond: number): TurnEval[][] =>
  context.selected.steps.map((step, i) => stepEvaluations(context, step, i, liveEvals, holdRatePerSecond));

const optIdxOf = (matrix: readonly (readonly TurnEval[])[], i: number, route: Route, hold: boolean): number =>
  matrix[i].findIndex((e) => e.tier.id === route && e.hold === hold);

const fixedIndices = (context: EstimateBase, matrix: TurnEval[][], fixedRoutes?: Readonly<Record<string, Route>>): (number | null)[] =>
  context.selected.steps.map((step, i) => {
    const route = fixedRoutes?.[step.id];
    if (!route) return null;
    const idx = optIdxOf(matrix, i, route, false);
    return idx >= 0 ? idx : -2;
  });

const createEstimateContext = (input: EstimationInputs, workload?: WorkloadSteps, fixedRoutes?: Readonly<Record<string, Route>>): EstimateContext => {
  const base = estimateBaseContext(input, workload);
  const liveEvals = liveEvalsFor(base);
  const baselineUtil = baselineUtilization(base, liveEvals);
  const holdRatePerSecond = Math.max(0, input.hostUsdPerSlotHour) / 3600 * baselineUtil;
  const matrix = matrixFor(base, liveEvals, holdRatePerSecond);
  const liveOptIdx: number[] = matrix.map((evals) => Math.max(0, evals.findIndex((e) => e.tier.id === 'live')));
  const fixedIdx = fixedIndices(base, matrix, fixedRoutes);
  return { ...base, baselineUtil, matrix, liveOptIdx, fixedIdx, fixedInvalid: fixedIdx.includes(-2) };
};

// Declared assignment: fixed pin wins; otherwise the declared mode route.
const preferredAssignment = (context: EstimateContext): number[] =>
  context.selected.steps.map((_step, i) => {
    const fixed = context.fixedIdx[i];
    if (fixed !== null && fixed >= 0) return fixed;
    const idx = optIdxOf(context.matrix, i, context.input.mode, false);
    return idx >= 0 ? idx : context.liveOptIdx[i];
  });

type AggregateTotals = {
  active: number;
  liveActive: number;
  visits: number;
  queueVisits: number;
  frozenLatencyTotal: number;
  latencyExtraTotal: number;
  costPer1000: number;
  failurePerJob: number;
  liveExpectedPer1000: number;
  batchExpected: number;
  batchSnapshot: number;
  turnsPer1000: number;
  hasBatch: boolean;
  boundWindowWaitPerJob: number;
  boundFrozenVisitsPerJob: number;
  allFrozenBounded: boolean;
  hasFrozen: boolean;
  brk: CostBreakdown;
  routes: Mix['routes'][number][];
};

const zeroAggregateTotals = (): AggregateTotals => ({
  active: 0, liveActive: 0, visits: 0, queueVisits: 0,
  frozenLatencyTotal: 0, latencyExtraTotal: 0, costPer1000: 0, failurePerJob: 0,
  liveExpectedPer1000: 0, batchExpected: 0, batchSnapshot: 0, turnsPer1000: 0, hasBatch: false,
  boundWindowWaitPerJob: 0, boundFrozenVisitsPerJob: 0, allFrozenBounded: true, hasFrozen: false,
  brk: zeroBreakdown(), routes: [],
});

const addChosenTotals = (totals: AggregateTotals, chosen: TurnEval, liveEv: TurnEval, m: number): void => {
  totals.turnsPer1000 += m * 1000;
  totals.active += m * chosen.segment;
  totals.liveActive += m * liveEv.segment;
  totals.visits += m * chosen.frozenVisits;
  totals.queueVisits += m * chosen.queueVisits;
  totals.frozenLatencyTotal += m * chosen.latency;
  totals.latencyExtraTotal += m * chosen.latencyExtra;
  totals.costPer1000 += m * chosen.expectedCost * 1000;
  totals.failurePerJob += m * chosen.failureProb;
};

const addFrozenBound = (totals: AggregateTotals, chosen: TurnEval, m: number): void => {
  if (chosen.tier.freezeWhileWaiting && !chosen.hold) {
    totals.hasFrozen = true;
    totals.boundFrozenVisitsPerJob += m * chosen.boundFrozenVisits;
    if (chosen.tier.expirySeconds != null) {
      totals.boundWindowWaitPerJob += m * chosen.boundFrozenVisits * chosen.tier.expirySeconds;
    } else totals.allFrozenBounded = false;
  }
};

const addRouteAndBreakdown = (totals: AggregateTotals, step: Step, chosen: TurnEval, liveEv: TurnEval, m: number): void => {
  addScaled(totals.brk, chosen.cost, m * 1000);
  totals.routes.push({ id: step.id, label: step.label, route: chosen.tier.id, tierLabel: chosen.hold ? `${chosen.tier.label} · hold` : chosen.tier.label, endpoint: chosen.tier.endpoint });
  totals.liveExpectedPer1000 += m * liveEv.expectedCost * 1000;
};

const addBatchBaseline = (context: EstimateContext, i: number, m: number, totals: AggregateTotals): void => {
  const batchOptIdx = optIdxOf(context.matrix, i, 'batch', false);
  if (batchOptIdx >= 0) {
    totals.hasBatch = true;
    totals.batchExpected += m * context.matrix[i][batchOptIdx].expectedCost * 1000;
    totals.batchSnapshot += m * context.matrix[i][batchOptIdx].cost.snapshot * 1000;
  }
};

const aggregateStep = (context: EstimateContext, assignment: readonly number[], i: number, totals: AggregateTotals): void => {
  const step = context.selected.steps[i];
  const m = context.selected.weights[i] * context.selected.turnsPerStep[i];
  const chosen = context.matrix[i][assignment[i]];
  const liveEv = context.matrix[i][context.liveOptIdx[i]];
  addChosenTotals(totals, chosen, liveEv, m);
  addFrozenBound(totals, chosen, m);
  addRouteAndBreakdown(totals, step, chosen, liveEv, m);
  addBatchBaseline(context, i, m, totals);
};

const mixFromTotals = (context: EstimateContext, assignment: readonly number[], totals: AggregateTotals): Mix => ({
  profile: context.profile, assignment,
  active: totals.active, liveActive: totals.liveActive, visits: totals.visits, queueVisits: totals.queueVisits,
  frozenLatencyTotal: totals.frozenLatencyTotal, latencyExtraTotal: totals.latencyExtraTotal, costPer1000: totals.costPer1000,
  failurePerJob: totals.failurePerJob, boundWindowWaitPerJob: totals.boundWindowWaitPerJob, boundFrozenVisitsPerJob: totals.boundFrozenVisitsPerJob,
  allFrozenBounded: totals.allFrozenBounded && totals.hasFrozen, hasFrozen: totals.hasFrozen, brk: totals.brk, routes: totals.routes,
  liveExpectedPer1000: totals.liveExpectedPer1000, batchExpectedPer1000: totals.hasBatch ? totals.batchExpected : null,
  batchSnapshotPer1000: totals.hasBatch ? totals.batchSnapshot : null, turnsPer1000: totals.turnsPer1000,
  batchAvailable: context.offered.has('batch'), forcedRouteOffered: context.forcedRouteOffered,
  sizingDiskGiB: null,
});

const aggregate = (context: EstimateContext, assignment: readonly number[]): Mix => {
  const totals = zeroAggregateTotals();
  for (let i = 0; i < context.selected.steps.length; i++) {
    aggregateStep(context, assignment, i, totals);
  }
  return mixFromTotals(context, assignment, totals);
};

type AssessmentFacts = {
  offeredLoad: number;
  stable: boolean;
  meanVisitWait: number | null;
  completion: number | null;
  meanFrozenJobs: number | null;
  meanFrozenDiskGiB: number | null;
  sizingFrozenJobs: number | null;
  sizingFrozenDiskGiB: number | null;
  windowFrozenJobs: number | null;
  windowFrozenDiskGiB: number | null;
  fitsMachine: boolean;
  effectivePeakRamGiB: number;
};

const queueAssessment = (context: EstimateContext, mix: Mix) => {
  const offeredLoad = context.lambda * mix.active;
  const stable = context.pool.perShardSlots > 0 && offeredLoad / context.pool.shards < context.pool.perShardSlots;
  const meanVisitWait = stable ? meanWaitPerVisit(
    context.pool.perShardSlots, offeredLoad / context.pool.shards, mix.active / Math.max(1e-9, mix.queueVisits),
    context.input.arrivalVariation, context.input.serviceVariation,
  ) : null;
  const visitWaitTotal = stable && meanVisitWait !== null ? mix.queueVisits * meanVisitWait : 0;
  const completion = stable
    ? (mix.active + visitWaitTotal + mix.frozenLatencyTotal + mix.latencyExtraTotal) / context.familySize : null;
  return { offeredLoad, stable, meanVisitWait, completion };
};

/* Frozen residency includes restore service and the restore visit's queue wait. */
const resumePerJobFor = (context: EstimateContext, mix: Mix, stable: boolean, meanVisitWait: number | null): number =>
  stable && meanVisitWait !== null
    ? mix.visits * (context.input.freezeRestoreSeconds + transferSeconds(context.input, context.snapshot) + meanVisitWait)
    : mix.visits * (context.input.freezeRestoreSeconds + transferSeconds(context.input, context.snapshot));

const meanFrozenAssessment = (context: EstimateContext, mix: Mix, stable: boolean, meanVisitWait: number | null) => {
  const resumePerJob = resumePerJobFor(context, mix, stable, meanVisitWait);
  const meanFrozenJobs = stable && mix.visits > 0 ? little(context.lambda, mix.frozenLatencyTotal + resumePerJob) : null;
  const meanFrozenDiskGiB = meanFrozenJobs === null ? null : meanFrozenJobs * context.snapshot / 1024;
  const sizingFrozenJobs = meanFrozenJobs === null ? null : sizingJobs(meanFrozenJobs);
  const sizingFrozenDiskGiB = sizingFrozenJobs === null ? null : sizingFrozenJobs * context.snapshot / 1024;
  return { meanFrozenJobs, meanFrozenDiskGiB, sizingFrozenJobs, sizingFrozenDiskGiB };
};

const windowFrozenAssessment = (context: EstimateContext, mix: Mix, stable: boolean, meanVisitWait: number | null) => {
  const boundResume = mix.boundFrozenVisitsPerJob * (context.input.freezeRestoreSeconds + transferSeconds(context.input, context.snapshot) + (meanVisitWait ?? 0));
  const windowFrozenJobs = stable && mix.allFrozenBounded
    ? little(context.lambda, mix.boundWindowWaitPerJob + boundResume) : null;
  const windowFrozenDiskGiB = windowFrozenJobs === null ? null : windowFrozenJobs * context.snapshot / 1024;
  return { windowFrozenJobs, windowFrozenDiskGiB };
};

const machineFitFor = (context: EstimateContext, sizingFrozenDiskGiB: number | null, effectivePeakRamGiB: number): boolean =>
  effectivePeakRamGiB <= context.input.machineRamGiB
  && (sizingFrozenDiskGiB === null || sizingFrozenDiskGiB <= context.input.machineDiskGiB);

const infeasibilityReason = (context: EstimateContext, facts: AssessmentFacts): string | null => {
  if (!context.forcedRouteOffered) return `route '${context.input.mode}' not offered by ${context.profile.id}`;
  if (context.fixedInvalid) return `fixed route not offered by ${context.profile.id}`;
  if (!facts.stable) return `overloaded (offered ${facts.offeredLoad.toFixed(1)} of ${context.pool.fleetSlots} slots)`;
  if (context.input.deadlineSeconds !== null && facts.completion !== null && facts.completion > context.input.deadlineSeconds) {
    return `deadline unmet (mean completion ${Math.round(facts.completion)}s > ${context.input.deadlineSeconds}s)`;
  }
  if (!facts.fitsMachine) return facts.effectivePeakRamGiB > context.input.machineRamGiB
    ? `peak RAM ${context.peakRamGiB.toFixed(1)} GiB exceeds machine ${context.input.machineRamGiB} GiB`
    : `sizing disk ${facts.sizingFrozenDiskGiB?.toFixed(1)} GiB exceeds machine ${context.input.machineDiskGiB} GiB`;
  return null;
};

const violationFor = (context: EstimateContext, facts: AssessmentFacts): number => {
  let violation = 0;
  if (context.pool.fleetSlots > 0) violation += Math.max(0, facts.offeredLoad / context.pool.fleetSlots - 1);
  if (context.input.deadlineSeconds !== null && facts.completion !== null && context.input.deadlineSeconds > 0) {
    violation += Math.max(0, facts.completion / context.input.deadlineSeconds - 1);
  }
  if (facts.sizingFrozenDiskGiB !== null && context.input.machineDiskGiB > 0) {
    violation += Math.max(0, facts.sizingFrozenDiskGiB / context.input.machineDiskGiB - 1);
  }
  if (facts.effectivePeakRamGiB > context.input.machineRamGiB && context.input.machineRamGiB > 0) {
    violation += Math.max(0, facts.effectivePeakRamGiB / context.input.machineRamGiB - 1);
  }
  return violation;
};

const assess = (context: EstimateContext, mix: Mix): Assess => {
  const queue = queueAssessment(context, mix);
  const frozen = meanFrozenAssessment(context, mix, queue.stable, queue.meanVisitWait);
  const window = windowFrozenAssessment(context, mix, queue.stable, queue.meanVisitWait);
  const effectivePeakRamGiB = context.peakRamGiB;
  const fitsMachine = machineFitFor(context, frozen.sizingFrozenDiskGiB, effectivePeakRamGiB);
  const facts: AssessmentFacts = { ...queue, ...frozen, ...window, effectivePeakRamGiB, fitsMachine };
  const reason = infeasibilityReason(context, facts);
  const violation = violationFor(context, facts);
  mix.sizingDiskGiB = facts.sizingFrozenDiskGiB;
  return {
    mix, offeredLoad: facts.offeredLoad, stable: facts.stable, meanVisitWait: facts.meanVisitWait,
    meanCompletionSeconds: facts.completion,
    meanFrozenJobs: facts.meanFrozenJobs, meanFrozenDiskGiB: facts.meanFrozenDiskGiB,
    sizingFrozenJobs: facts.sizingFrozenJobs, sizingFrozenDiskGiB: facts.sizingFrozenDiskGiB,
    windowFrozenJobs: facts.windowFrozenJobs, windowFrozenDiskGiB: facts.windowFrozenDiskGiB, fitsMachine,
    feasible: reason === null, reason, violation,
  };
};

type Economics = {
  snapshotCostPerAttemptUsd: number;
  batchApiSavingPer1000: number | null;
  breakEvenSnapshotPerAttemptUsd: number | null;
  liveRamHours: number;
  planRamHours: number;
};

const economicSummary = (context: EstimateContext, mix: Mix): Economics => {
  const batchTier = context.profile.tiers.find((t) => t.id === 'batch') ?? context.profile.tiers.find((t) => t.freezeWhileWaiting);
  const snapshotCostPerAttemptUsd = batchTier ? snapshotCostForAttempt(context.input, tierWait(batchTier, context.input)) : 0;
  const batchApiSavingPer1000 = mix.batchExpectedPer1000 !== null && mix.batchSnapshotPer1000 !== null
    ? mix.liveExpectedPer1000 - (mix.batchExpectedPer1000 - mix.batchSnapshotPer1000) : null;
  const breakEvenSnapshotPerAttemptUsd = batchApiSavingPer1000 === null ? null
    : mix.turnsPer1000 > 0 ? Math.max(0, batchApiSavingPer1000) / mix.turnsPer1000 : 0;
  const liveRamHours = 1000 * (mix.liveActive * context.input.vmMiB / 1024) / 3600;
  const planRamHours = 1000 * (mix.active * context.input.vmMiB / 1024 + mix.visits * context.input.freezeRestoreSeconds * context.input.suspendedKiB / 1_048_576 + mix.frozenLatencyTotal * context.input.suspendedKiB / 1_048_576) / 3600;
  return { snapshotCostPerAttemptUsd, batchApiSavingPer1000, breakEvenSnapshotPerAttemptUsd, liveRamHours, planRamHours };
};

type CostSummary = Pick<Output, 'liveExpectedCostPer1000' | 'batchExpectedCostPer1000' | 'expectedCostPer1000' | 'costsPer1000' | 'savingVsLive'>;

// Baselines stay unscreened; only chosen-plan cost and saving are feasibility-gated.
const costSummary = (mix: Mix, final: Assess): CostSummary => ({
  liveExpectedCostPer1000: mix.liveExpectedPer1000,
  batchExpectedCostPer1000: mix.batchExpectedPer1000,
  expectedCostPer1000: final.feasible ? mix.costPer1000 : null,
  costsPer1000: final.feasible ? mix.brk : null,
  savingVsLive: final.feasible && mix.liveExpectedPer1000 > 0
    ? 1 - mix.costPer1000 / mix.liveExpectedPer1000 : null,
});

const baseNotes = (context: EstimateContext, mix: Mix): string[] => {
  const notes: string[] = [];
  notes.push('failureRate: expected failed turns per job (runs fail when any turn exhausts retries; live fallback succeeds once on live when retryCount>=1)');
  notes.push('costsPer1000: expected breakdown (clock-discounted, expiry/retry blended); parts sum to expectedCostPer1000 (chosen plan)');
  notes.push(`liveExpectedCostPer1000: unscreened all-live expected cost (expiry/retry blended) for ${mix.profile.id}; reported even when the chosen plan is infeasible`);
  if (mix.batchExpectedPer1000 !== null) notes.push(`batchExpectedCostPer1000: unscreened all-batch expected cost (expiry/retry blended) for ${mix.profile.id}; reported even when the chosen plan is infeasible`);
  else notes.push('batchExpectedCostPer1000: null — profile offers no batch API');
  notes.push(context.input.cacheMode === 'measured'
    ? 'cacheMode measured: liveCache/batchCache/newTokenShare read as measured — no TTL decay, no second minimum/recompute gate on actual hits'
    : 'cacheMode estimated: caller-predicted prefix/read shares with fitted survival and per-class write pricing');
  notes.push(`payment ${context.input.payment}: fee ${(feeRateFor(context.input, mix.profile) * 100).toFixed(2)}% on discounted API token cost`);
  if (mix.profile.clock) notes.push(`offPeakShare ${context.input.offPeakShare.toFixed(4)}: share of discounted token spend at ${mix.profile.clock.offPeakMultiplier}x (harmonic factor ${clockFactorFor(mix.profile, context.input).toFixed(4)})`);
  return notes;
};

const addFrozenNotes = (notes: string[], mix: Mix): void => {
  if (mix.hasFrozen && !mix.allFrozenBounded) notes.push('windowFrozen*: null — not every frozen turn has a hard expiry bound (no extrapolation from mixed tiers)');
  if (mix.hasFrozen && mix.allFrozenBounded) notes.push('windowFrozen*: expiry-bound residency; includes resume (restore) delay');
};

const addSnapshotNotes = (context: EstimateContext, notes: string[], snapshotCostPerAttemptUsd: number): void => {
  notes.push(context.input.snapshotCostOverrideUsd !== null
    ? `snapshotCostPerAttemptUsd: $${snapshotCostPerAttemptUsd.toFixed(5)} (flat override, scaled by snapshotMiB/128)`
    : `snapshotCostPerAttemptUsd: $${snapshotCostPerAttemptUsd.toFixed(5)} derived (2×freezeRestoreSeconds at $${context.input.hostUsdPerSlotHour}/slot-hour + snapshot GiB write/storage); hold-resident turns pay wait×slot-rate×baseline utilization (${(context.baselineUtil * 100).toFixed(0)}%) instead`);
  const cacheScaleNote = batchCacheScaleNote(context.input.batchCacheScale);
  if (cacheScaleNote) notes.push(cacheScaleNote);
};

const addShapeNotes = (context: EstimateContext, notes: string[]): void => {
  if (context.fanoutChildren > 0) notes.push(`fanout 1:${context.fanoutChildren}: ${context.familySize} independent agents per run, one VM each; turns, frozen visits, snapshot disk and slot load scale x${context.familySize}; completion is the per-member critical path; each agent claims its next turn-job individually — no gang resume, no lockstep freeze`);
  if (context.pool.shards > 1) notes.push(`queue shards ${context.pool.shards}: each shard is its own pool of ${context.pool.perShardSlots} slots (fleet ${context.pool.fleetSlots}); equal total slots wait longer than one pool — the pooling cost of affinity partitioning`);
  if (clamp01(context.input.rootCacheHitShare) < 1) notes.push(`root cache hit share ${pctLabel(context.input.rootCacheHitShare)}: the miss share pays delta transfer ($${numLabel(context.input.transferUsdPerGiB)}/GiB at ${numLabel(context.input.transferGiBPerSecond)} GiB/s) on every snapshot cycle`);
};

const estimateNotes = (context: EstimateContext, mix: Mix, snapshotCostPerAttemptUsd: number): string[] => {
  const notes = baseNotes(context, mix);
  addFrozenNotes(notes, mix);
  addSnapshotNotes(context, notes, snapshotCostPerAttemptUsd);
  addShapeNotes(context, notes);
  return notes;
};

const planStatusOutput = (context: EstimateContext, mix: Mix, final: Assess, notes: string[]) => ({
  feasible: final.feasible,
  reason: final.reason,
  failureRate: mix.failurePerJob,
  notes,
  stable: final.stable,
  utilization: final.feasible && final.stable && context.pool.fleetSlots > 0 ? final.offeredLoad / context.pool.fleetSlots : null,
  offeredLoad: final.offeredLoad,
  shards: context.pool.shards,
  fleetSlots: context.pool.fleetSlots,
  meanSlotWaitSeconds: final.feasible && final.meanVisitWait !== null ? final.meanVisitWait : null,
  meanCompletionSeconds: final.feasible ? final.meanCompletionSeconds : null,
});

const workloadOutput = (context: EstimateContext, mix: Mix, final: Assess) => ({
  perTaskActiveSeconds: mix.active,
  fanoutChildren: context.fanoutChildren,
  familySize: context.familySize,
  batchVisitsPerJob: mix.visits,
  meanFrozenJobs: final.feasible ? final.meanFrozenJobs : null,
  meanFrozenDiskGiB: final.feasible ? final.meanFrozenDiskGiB : null,
  sizingFrozenJobs: final.feasible ? final.sizingFrozenJobs : null,
  sizingFrozenDiskGiB: final.feasible ? final.sizingFrozenDiskGiB : null,
  windowFrozenJobs: final.feasible ? final.windowFrozenJobs : null,
  windowFrozenDiskGiB: final.feasible ? final.windowFrozenDiskGiB : null,
});

const machineOutput = (context: EstimateContext, mix: Mix, final: Assess) => ({
  peakRamGiB: context.peakRamGiB,
  fitsMachine: final.fitsMachine,
  snapshotWritesGiBPer1000: mix.visits * 1000 * context.snapshot / 1024,
  routes: mix.routes,
  batchAvailable: mix.batchAvailable,
});

const ramOutput = (economics: Economics) => ({
  planRamHoursPer1000: economics.planRamHours,
  liveRamHoursPer1000: economics.liveRamHours,
  ramSaving: 1 - economics.planRamHours / economics.liveRamHours,
});

const snapshotOutput = (economics: Economics) => ({
  snapshotCostPerAttemptUsd: economics.snapshotCostPerAttemptUsd,
  batchApiSavingPer1000: economics.batchApiSavingPer1000,
  breakEvenSnapshotPerAttemptUsd: economics.breakEvenSnapshotPerAttemptUsd,
});

const outputFor = (context: EstimateContext, mix: Mix, final: Assess, economics: Economics, costs: CostSummary, notes: string[]): Output => ({
  ...planStatusOutput(context, mix, final, notes),
  ...workloadOutput(context, mix, final),
  ...machineOutput(context, mix, final),
  ...costs,
  ...ramOutput(economics),
  ...snapshotOutput(economics),
});

export const estimateQueue = (input: EstimationInputs = ESTIMATION_DEFAULTS, workload?: WorkloadSteps, fixedRoutes?: Readonly<Record<string, Route>>): Output => {
  const context = createEstimateContext(input, workload, fixedRoutes);
  const preferred = preferredAssignment(context);
  const mix = aggregate(context, preferred);
  const final = assess(context, mix);
  const economics = economicSummary(context, mix);
  const costs = costSummary(mix, final);
  const notes = estimateNotes(context, mix, economics.snapshotCostPerAttemptUsd);
  return outputFor(context, mix, final, economics, costs, notes);
};
