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
     (no TTL decay, no survival). Forecast mode applies prefix reuse, TTL
     survival, write share, and per-route wait decay as labeled assumptions.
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
     remains the TTL-survival driver in forecast mode. Auto chooses per
     step among live / freeze / hold by expected cost. Snapshot $ is derived
     (freeze/restore seconds at the host slot rate + snapshot GiB write and
     wait storage), never a bare constant, unless an override is set.
   - Shared cluster VM: at most one dedicated service VM per run (family),
     driven externally by the agents. 'idle' freezes it between uses (one
     snapshot cycle per run); 'resident' holds it for the whole turnaround.
     Its cost is constant per run by construction — never scaled by
     familySize, because the family shares the one VM. A slot-occupied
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
     workspace / family cluster); each shard is its own Erlang-C pool, so
     sharding costs pooling efficiency at equal total slots. Defaults
     (1 shard) reproduce the single-pool model exactly. A restore whose
     root/delta is not already local pays a transfer edge (time + $/GiB)
     on the miss share only; hit share 1 (default) pays nothing.
     Capacity, deadline and machine fit are screened BEFORE
     any saving is reported. Auto enumerates nondominated per-step routes and
     picks the cheapest feasible mix; all-live is the fallback unless a
     discounted mix beats it by TIE_MARGIN. Window (expiry-bound) frozen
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
  TIE_MARGIN,
  WORKLOADS,
  sizingJobs,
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

export type ClusterMode = 'none' | 'idle' | 'resident';
export type RetryPolicy = 'live' | 'resubmit';
export type Payment = 'card' | 'crypto' | 'business' | 'byok';
export type CacheMode = 'measured' | 'forecast';

export type EstimationInputs = {
  jobsPerHour: number;
  activeSlots: number;
  vmMiB: number;
  snapshotMiB: number;
  suspendedKiB: number;
  machineRamGiB: number;
  machineDiskGiB: number;
  toolScale: number;
  toolVariance: number;
  serviceVariation: number;
  arrivalVariation: number;
  liveTokensPerSecond: number;
  prefillTokensPerSecond: number;
  liveFixedSeconds: number;
  freezeRestoreSeconds: number;
  /* 'auto' picks the cheapest tier per step (TIE_MARGIN gated); any other
     value forces that route and is infeasible if the profile does not offer it. */
  mode: 'auto' | Route;
  profileId: string;
  /* Per-route wait override in seconds; empty uses catalog typicalWaitSeconds. */
  tierWaitSeconds: Partial<Record<Route, number>>;
  deadlineSeconds: number | null;
  cacheMode: CacheMode;
  /* Forecast write share; null uses the measured step.newTokenShare seed. */
  writeShare: number | null;
  /* Forecast reusable prefix share of input (0..1). */
  prefixShare: number;
  /* Children per parent (1:fanoutChildren); 0 = solo agent. */
  fanoutChildren: number;
  /* Shared cluster service VM, one per run. 'none' adds nothing. */
  clusterMode: ClusterMode;
  clusterVmMiB: number;
  clusterSnapshotMiB: number;
  /* Idle only: expected share of run turnaround the cluster VM is live. */
  clusterLiveShare: number;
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
  toolVariance: 0.5,
  serviceVariation: 1.7,
  arrivalVariation: 1,
  liveTokensPerSecond: HARDWARE.tokensPerSecond,
  prefillTokensPerSecond: 10_000,
  liveFixedSeconds: HARDWARE.liveOverheadSeconds,
  freezeRestoreSeconds: 2,
  mode: 'auto',
  profileId: DEFAULT_PROFILE.id,
  fanoutChildren: 0,
  clusterMode: 'none',
  clusterVmMiB: HARDWARE.clusterVmMiB,
  clusterSnapshotMiB: HARDWARE.clusterSnapshotMiB,
  clusterLiveShare: 0.3,
  shards: 1,
  rootCacheHitShare: 1,
  transferUsdPerGiB: 0.001,
  transferGiBPerSecond: 1,
  tierWaitSeconds: {},
  deadlineSeconds: null,
  cacheMode: 'measured',
  writeShare: null,
  prefixShare: 0.8,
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
  /* Shared cluster VM, per run (never scaled by familySize). */
  cluster: number;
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
  /* Shared cluster VM RAM in the peak screen: 0 when clusterMode is 'none'. */
  clusterRamGiB: number;
  /* Shared cluster VM cost per 1000 runs; 0 when 'none'. Per run, not per agent. */
  clusterCostPer1000: number;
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
  autoRamHoursPer1000: number;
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
  // the default load stays stable. The step IS the per-turn aggregate.
  custom: { inputTokensPerJob: 12_000, inputPerOutput: 20, toolSecondsPerJob: 2, turnsPerJob: CUSTOM_SEED_TURNS, liveCache: 0.5, batchCache: 0.3 },
};

/* Uniform tool time survives when its request starts before the cache TTL
   expires. Forecast-only; measured mode never calls this. */
export const cacheSurvival = (meanToolSeconds: number, variance: number, ttl: number): number => {
  if (ttl <= 0) return 0;
  if (meanToolSeconds <= 0) return 1;
  if (variance <= 0) return meanToolSeconds < ttl ? 1 : 0;
  return clamp01((ttl - meanToolSeconds * (1 - variance)) / (2 * meanToolSeconds * variance));
};

const scaleSteps = (selection: WorkloadSelection, templates: readonly Step[], aggregates: WorkloadAggregates): readonly Step[] => {
  if (selection === 'custom') return templates;
  const base = perTurnAggregates(selection, templates);
  const inputRatio = base.inputTokensPerJob === 0 ? 0 : aggregates.inputTokensPerJob / base.inputTokensPerJob;
  const targetOutput = aggregates.inputPerOutput > 0 ? aggregates.inputTokensPerJob / aggregates.inputPerOutput : 0;
  const baseOutput = base.inputTokensPerJob === 0 ? 0 : base.inputTokensPerJob / base.inputPerOutput;
  const outputRatio = baseOutput === 0 ? 0 : targetOutput / baseOutput;
  const toolRatio = base.toolSecondsPerJob === 0 ? 0 : aggregates.toolSecondsPerJob / base.toolSecondsPerJob;
  const liveShift = aggregates.liveCache - base.liveCache;
  const batchShift = aggregates.batchCache - base.batchCache;
  return templates.map((step) => {
    const scale = scaleOf(selection, step);
    return {
      ...step,
      inputTokens: step.inputTokens * scale * inputRatio,
      outputTokens: step.outputTokens * scale * outputRatio,
      toolSeconds: base.toolSecondsPerJob === 0
        ? (aggregates.toolSecondsPerJob * scale) / templates.length
        : step.toolSeconds * scale * toolRatio,
      liveCache: clamp01(step.liveCache + liveShift),
      batchCache: clamp01(step.batchCache + batchShift),
    };
  });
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

/* Survival gap for slot-occupied forecast caching: tool + generation + fixed
   overhead. TTL comes from the selected write (or the tier retention). */
const survivalGap = (step: Step, input: EstimationInputs): number =>
  step.toolSeconds * input.toolScale + step.outputTokens / input.liveTokensPerSecond + input.liveFixedSeconds;

const tierWait = (tier: Tier, input: EstimationInputs): number =>
  input.tierWaitSeconds[tier.id] ?? tier.typicalWaitSeconds;

/* Selected cache write for a route. Empty cacheWriteIds falls back to the
   tier's FIRST listed write (its default); an explicit id must exist. */
const selectedWrite = (tier: Tier, input: EstimationInputs): CacheWrite | undefined => {
  const id = input.cacheWriteIds[tier.id];
  if (id) {
    const write = tier.cache.writes.find((w) => w.id === id);
    if (!write) throw new Error(`cache write '${id}' not found on ${tier.id}`);
    return write;
  }
  return tier.cache.writes[0];
};

const selectedWriteTtl = (tier: Tier, input: EstimationInputs): number =>
  (selectedWrite(tier, input)?.ttlSeconds ?? tier.cache.retentionSeconds ?? 0);

const retentionHours = (tier: Tier, input: EstimationInputs): number =>
  Math.max(0, tier.cache.retentionSeconds ?? selectedWrite(tier, input)?.ttlSeconds ?? 0) / 3600;

/* Unknown retention forecasts no hits. A frozen tier uses TTL/wait as a planning assumption, not a vendor rule. */
const forecastSurvival = (tier: Tier, step: Step, input: EstimationInputs): number => {
  const ttl = selectedWriteTtl(tier, input);
  if (ttl <= 0) return 0;
  const wait = tierWait(tier, input);
  if (tier.freezeWhileWaiting) return wait > 0 ? Math.min(1, ttl / wait) : 1;
  return cacheSurvival(survivalGap(step, input) + wait, input.toolVariance, ttl);
};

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
  let writePrice = selected ? price.input * selected.multiplier : price.cacheWrite;
  const future = tier.cache.futureWrite;
  if (future && input.pricingDate >= future.effectiveDate) writePrice = price.input * future.multiplier;
  return writePrice;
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

type TurnEval = {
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
  /* Expected provider-wait latency (frozen wait / expiry wait) and other
     non-slot latency (retry delays). */
  latency: number;
  latencyExtra: number;
  /* Worst-case frozen attempts for expiry-bound sizing. */
  boundFrozenVisits: number;
};

const breakdownSum = (b: CostBreakdown): number =>
  b.ordinary + b.cacheRead + b.cacheWrite + b.output + b.storage + b.fee + b.snapshot + b.holding + b.cluster;
const zeroBreakdown = (): CostBreakdown =>
  ({ ordinary: 0, cacheRead: 0, cacheWrite: 0, output: 0, storage: 0, fee: 0, snapshot: 0, holding: 0, cluster: 0 });
const addScaled = (target: CostBreakdown, source: CostBreakdown, scale: number): void => {
  target.ordinary += source.ordinary * scale;
  target.cacheRead += source.cacheRead * scale;
  target.cacheWrite += source.cacheWrite * scale;
  target.output += source.output * scale;
  target.storage += source.storage * scale;
  target.fee += source.fee * scale;
  target.snapshot += source.snapshot * scale;
  target.holding += source.holding * scale;
  target.cluster += source.cluster * scale;
};

/* Cache token split for one turn.
   Measured: the observed read/write shares ARE the tokens; no minimum gate
   and no recompute cap are applied a second time to actual hits.
   Forecast: eligibility gates on the reusable PREFIX length (not total
   input); reads come from the prefix minus the trailing recompute tokens;
   the same uncached remainder drives prefill time in evalTurn. */
const cacheSplit = (tier: Tier, step: Step, input: EstimationInputs, profile: ProviderProfile) => {
  const price = priceFor(profile, tier.id, step.inputTokens);
  const writeShare = clamp01(input.writeShare ?? step.newTokenShare);
  let cached = 0;
  let written = 0;
  if (input.cacheMode === 'measured') {
    const fraction = clamp01(tier.freezeWhileWaiting ? step.batchCache * clamp01(input.batchCacheScale) : step.liveCache);
    cached = step.inputTokens * fraction;
    written = Math.min(Math.max(0, step.inputTokens - cached), step.inputTokens * writeShare);
  } else {
    const prefix = step.inputTokens * clamp01(input.prefixShare);
    if (prefix >= tier.cache.minTokens) {
      const cacheable = Math.max(0, prefix - Math.max(0, tier.cache.recomputeTokens));
      cached = cacheable * forecastSurvival(tier, step, input);
      written = Math.min(Math.max(0, step.inputTokens - cached), step.inputTokens * writeShare);
    }
  }
  return { price, cached, written, ordinary: Math.max(0, step.inputTokens - cached - written) };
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

/* WHY one cycle per run in idle: the cluster VM is frozen once per family
   wave, however many agents share it; clusterLiveShare sizes only the
   frozen storage residency, it does not multiply cycles. WHY turnaround
   (not queue wait) for resident: the VM is held from run start to end. */
const clusterCostPerRunUsd = (input: EstimationInputs, turnaroundSeconds: number): number => {
  if (input.clusterMode === 'none') return 0;
  const turnaround = Math.max(0, turnaroundSeconds);
  if (input.clusterMode === 'resident') {
    const slots = input.vmMiB > 0 ? Math.max(0, input.clusterVmMiB) / input.vmMiB : 0;
    return slots * Math.max(0, input.hostUsdPerSlotHour) * turnaround / 3600;
  }
  const frozenSeconds = (1 - clamp01(input.clusterLiveShare)) * turnaround;
  const snapshotMiB = Math.min(Math.max(0, input.clusterSnapshotMiB), Math.max(0, input.clusterVmMiB));
  return derivedSnapshotUsd(input, snapshotMiB, frozenSeconds);
};

/* One successful attempt: discounted API parts, fee on discounted API,
   storage, and snapshot when frozen (0 for hold-resident: the caller sets
   holding instead). */
const successBreakdown = (tier: Tier, step: Step, input: EstimationInputs, profile: ProviderProfile, split: ReturnType<typeof cacheSplit>, snapshotUsd: number): CostBreakdown => {
  const f = clockFactorFor(profile, input);
  const writePrice = writePriceFor(tier, split.price, input);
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
    cluster: 0,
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
    cluster: face.cluster,
  };
};

type Attempt = {
  breakdown: CostBreakdown;
  segment: number;
  queueVisits: number;
  frozenVisits: number;
  latency: number;
};

const evalTurn = (tier: Tier, step: Step, input: EstimationInputs, profile: ProviderProfile, liveEv: TurnEval | null, hold = false, holdRatePerSecond = 0): TurnEval => {
  const frozen = tier.freezeWhileWaiting;
  const split = cacheSplit(tier, step, input, profile);
  const wait = tierWait(tier, input);
  const face = successBreakdown(tier, step, input, profile, split, frozen && !hold ? snapshotCostForAttempt(input, wait) : 0);
  /* Hold-resident: slot time through the whole wait is the local cost
     (rate already utilization-scaled by the caller); no snapshot. */
  if (hold) face.holding = wait * Math.max(0, holdRatePerSecond);
  const fail = failureBreakdown(tier, face, input, profile);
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
    breakdown: fail,
    segment: success.segment,
    queueVisits: success.queueVisits,
    frozenVisits: success.frozenVisits,
    latency: frozen && !hold ? failLatency : 0,
  };

  const p = tier.id === 'batch' ? clamp01(input.expiryRate) : 0;
  const n = Math.max(0, Math.floor(input.retryCount));
  const delay = Math.max(0, input.retryDelaySeconds);
  const cost = zeroBreakdown();
  let segment = 0, queueVisits = 0, frozenVisits = 0, latency = 0, latencyExtra = 0, failureProb = 0;
  const add = (prob: number, a: Attempt): void => {
    if (prob <= 0) return;
    addScaled(cost, a.breakdown, prob);
    segment += prob * a.segment;
    queueVisits += prob * a.queueVisits;
    frozenVisits += prob * a.frozenVisits;
    latency += prob * a.latency;
  };
  const addDelay = (prob: number): void => {
    latencyExtra += prob * delay;
  };

  if (p <= 0) {
    add(1, success);
  } else if (n > 0 && input.retryPolicy === 'live' && liveEv && liveEv.tier.id !== tier.id) {
    add(1 - p, success);
    add(p, failure);
    addDelay(p);
    // One live success ends the turn; p is not applied to the live attempt.
    addScaled(cost, liveEv.face, p);
    segment += p * liveEv.segment;
    queueVisits += p * liveEv.queueVisits;
    latencyExtra += p * liveEv.latencyExtra;
  } else {
    let reach = 1;
    for (let k = 0; k <= n; k++) {
      add(reach * (1 - p), success);
      add(reach * p, failure);
      if (k < n) addDelay(reach * p);
      reach *= p;
    }
    failureProb = reach;
  }

  const boundFrozenVisits = !frozen || hold ? 0 : (p > 0 && input.retryPolicy === 'resubmit' ? n + 1 : 1);
  return {
    tier, hold, cost, face,
    faceCost: breakdownSum(face),
    expectedCost: breakdownSum(cost),
    failureProb, segment, queueVisits, frozenVisits, latency, latencyExtra,
    boundFrozenVisits,
  };
};

const chooseEval = (evals: readonly TurnEval[]): TurnEval => {
  const live = evals.find((e) => e.tier.id === 'live') ?? evals[0];
  let best = live;
  for (const e of evals) {
    if (e.tier.id === 'live') continue;
    if (e.expectedCost < best.expectedCost) best = e;
  }
  return best !== live && best.expectedCost < (1 - TIE_MARGIN) * live.expectedCost ? best : live;
};

const dominates = (a: TurnEval, b: TurnEval): boolean =>
  a.expectedCost <= b.expectedCost + 1e-12
  && a.segment <= b.segment + 1e-12
  && a.queueVisits <= b.queueVisits + 1e-12
  && a.frozenVisits <= b.frozenVisits + 1e-12
  && a.latency <= b.latency + 1e-12
  && a.latencyExtra <= b.latencyExtra + 1e-12
  && a.boundFrozenVisits <= b.boundFrozenVisits + 1e-12
  && a.failureProb <= b.failureProb + 1e-12;

/* Nondominated per-step tiers: a tier that costs more and uses at least as
   much of every resource can never improve a feasible or violation-minimal mix. */
const candidateTiers = (evals: readonly TurnEval[], liveIdx: number): number[] => {
  const indices = evals.map((_, i) => i).filter((i) => {
    const e = evals[i];
    return !evals.some((other, j) => j !== i && dominates(other, e)
      && (j < i || !dominates(e, other)));
  });
  return indices.includes(liveIdx) ? indices : [...indices, liveIdx];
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
  /* Per-run turnaround (service + provider waits, queue excluded) and the
     shared cluster VM cost it drives. Per run: never x familySize. */
  perRunTurnaroundSeconds: number;
  clusterCostPer1000: number;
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
  clusterRamGiB: number;
  fitsMachine: boolean;
  feasible: boolean;
  reason: string | null;
  violation: number;
};


const batchCacheScaleNote = (scale: number): string | null =>
  scale === 1 ? null : `batchCacheScale ${scale.toFixed(2)}: measured batchCache scaled down for frozen/hold tiers (realized-discount sensitivity)`;

export const estimateQueue = (input: EstimationInputs = ESTIMATION_DEFAULTS, workload?: WorkloadSteps, fixedRoutes?: Readonly<Record<string, Route>>): Output => {
  /* Fan-out: aggregates are per agent; a run carries familySize
     independent agents, so total turns (and every total derived from
     turns) scale. Completion divides back out: members run in parallel. */
  const fanoutChildren = Math.max(0, Math.floor(input.fanoutChildren || 0));
  const familySize = fanoutChildren + 1;
  const baseWorkload = workload ?? MIXED_WORKLOAD;
  const selected: WorkloadSteps = familySize === 1 ? baseWorkload : {
    ...baseWorkload,
    turnsPerStep: baseWorkload.turnsPerStep.map((t) => t * familySize),
  };
  const profile = profileById(input.profileId);
  const offered = new Set(profile.tiers.map((t) => t.id));
  const forcedRouteOffered = input.mode === 'auto' || offered.has(input.mode);
  const liveIdx = Math.max(0, profile.tiers.findIndex((t) => t.id === 'live'));
  const liveTier = profile.tiers[liveIdx];
  const lambda = input.jobsPerHour / 3600;
  const snapshot = effectiveSnapshot(input);
  const pool = poolShape(input);
  const peakRamGiB = input.activeSlots * input.vmMiB / 1024;

  // Per-step option matrix: one standard eval per tier plus a hold-resident
  // eval per frozen tier. Hold rate is the host slot rate scaled by the
  // all-live baseline utilization (idle capacity has ~no shadow price;
  // saturated capacity pays the full slot rate). Exogenous to the chosen
  // mix so candidate costs stay comparable inside the exact search.
  const liveEvals = selected.steps.map((step) => evalTurn(liveTier, step, input, profile, null));
  const baselineUtil = input.activeSlots > 0
    ? clamp01(lambda * selected.steps.reduce((sum, _step, i) => sum + selected.weights[i] * selected.turnsPerStep[i] * liveEvals[i].segment, 0) / input.activeSlots)
    : 0;
  const holdRatePerSecond = Math.max(0, input.hostUsdPerSlotHour) / 3600 * baselineUtil;
  const matrix: TurnEval[][] = selected.steps.map((step, i) => {
    const liveEv = liveEvals[i];
    const evals: TurnEval[] = [];
    for (const tier of profile.tiers) {
      if (tier.id === 'live') { evals.push(liveEv); continue; }
      evals.push(evalTurn(tier, step, input, profile, liveEv));
      if (tier.freezeWhileWaiting) evals.push(evalTurn(tier, step, input, profile, liveEv, true, holdRatePerSecond));
    }
    return evals;
  });
  const liveOptIdx: number[] = matrix.map((evals) => Math.max(0, evals.findIndex((e) => e.tier.id === 'live')));
  const optIdxOf = (i: number, route: Route, hold: boolean): number =>
    matrix[i].findIndex((e) => e.tier.id === route && e.hold === hold);
  const fixedIdx: (number | null)[] = selected.steps.map((step, i) => {
    const route = fixedRoutes?.[step.id];
    if (!route) return null;
    const idx = optIdxOf(i, route, false);
    return idx >= 0 ? idx : -2;
  });
  const fixedInvalid = fixedIdx.includes(-2);

  const aggregate = (assignment: readonly number[]): Mix => {
    let active = 0, liveActive = 0, visits = 0, queueVisits = 0;
    let frozenLatencyTotal = 0, latencyExtraTotal = 0;
    let costPer1000 = 0, failurePerJob = 0;
    let liveExpectedPer1000 = 0, batchExpected = 0, batchSnapshot = 0, turnsPer1000 = 0, hasBatch = false;
    let boundWindowWaitPerJob = 0, boundFrozenVisitsPerJob = 0;
    let allFrozenBounded = true, hasFrozen = false;
    const brk = zeroBreakdown();
    const routes: Mix['routes'][number][] = [];
    for (let i = 0; i < selected.steps.length; i++) {
      const step = selected.steps[i];
      const m = selected.weights[i] * selected.turnsPerStep[i];
      const chosen = matrix[i][assignment[i]];
      const liveEv = matrix[i][liveOptIdx[i]];
      turnsPer1000 += m * 1000;
      active += m * chosen.segment;
      liveActive += m * liveEv.segment;
      visits += m * chosen.frozenVisits;
      queueVisits += m * chosen.queueVisits;
      frozenLatencyTotal += m * chosen.latency;
      latencyExtraTotal += m * chosen.latencyExtra;
      costPer1000 += m * chosen.expectedCost * 1000;
      failurePerJob += m * chosen.failureProb;
      if (chosen.tier.freezeWhileWaiting && !chosen.hold) {
        hasFrozen = true;
        boundFrozenVisitsPerJob += m * chosen.boundFrozenVisits;
        if (chosen.tier.expirySeconds != null) {
          boundWindowWaitPerJob += m * chosen.boundFrozenVisits * chosen.tier.expirySeconds;
        } else allFrozenBounded = false;
      }
      addScaled(brk, chosen.cost, m * 1000);
      routes.push({ id: step.id, label: step.label, route: chosen.tier.id, tierLabel: chosen.hold ? `${chosen.tier.label} · hold` : chosen.tier.label, endpoint: chosen.tier.endpoint });
      liveExpectedPer1000 += m * liveEv.expectedCost * 1000;
      const batchOptIdx = optIdxOf(i, 'batch', false);
      if (batchOptIdx >= 0) {
        hasBatch = true;
        batchExpected += m * matrix[i][batchOptIdx].expectedCost * 1000;
        batchSnapshot += m * matrix[i][batchOptIdx].cost.snapshot * 1000;
      }
    }
    const perRunTurnaroundSeconds = (active + frozenLatencyTotal + latencyExtraTotal) / familySize;
    const clusterCostPer1000 = clusterCostPerRunUsd(input, perRunTurnaroundSeconds) * 1000;
    costPer1000 += clusterCostPer1000;
    brk.cluster += clusterCostPer1000;
    return {
      profile, assignment, active, liveActive, visits, queueVisits,
      frozenLatencyTotal, latencyExtraTotal, costPer1000, perRunTurnaroundSeconds, clusterCostPer1000,
      failurePerJob, boundWindowWaitPerJob, boundFrozenVisitsPerJob,
      allFrozenBounded: allFrozenBounded && hasFrozen, hasFrozen, brk, routes,
      liveExpectedPer1000, batchExpectedPer1000: hasBatch ? batchExpected : null,
      batchSnapshotPer1000: hasBatch ? batchSnapshot : null, turnsPer1000,
      batchAvailable: offered.has('batch'), forcedRouteOffered,
      sizingDiskGiB: null,
    };
  };

  const assess = (mix: Mix): Assess => {
    const offeredLoad = lambda * mix.active;
    const stable = pool.perShardSlots > 0 && offeredLoad / pool.shards < pool.perShardSlots;
    const meanVisitWait = stable ? meanWaitPerVisit(
      pool.perShardSlots, offeredLoad / pool.shards, mix.active / Math.max(1e-9, mix.queueVisits),
      input.arrivalVariation, input.serviceVariation,
    ) : null;
    const visitWaitTotal = stable && meanVisitWait !== null ? mix.queueVisits * meanVisitWait : 0;
    const completion = stable
      ? (mix.active + visitWaitTotal + mix.frozenLatencyTotal + mix.latencyExtraTotal) / familySize : null;
    // Frozen residency includes resume: restore service per frozen attempt
    // plus the mean slot wait of its restore visit.
    const resumePerJob = stable && meanVisitWait !== null
      ? mix.visits * (input.freezeRestoreSeconds + transferSeconds(input, snapshot) + meanVisitWait) : mix.visits * (input.freezeRestoreSeconds + transferSeconds(input, snapshot));
    const meanFrozenJobs = stable && mix.visits > 0 ? little(lambda, mix.frozenLatencyTotal + resumePerJob) : null;
    const meanFrozenDiskGiB = meanFrozenJobs === null ? null : meanFrozenJobs * snapshot / 1024;
    const sizingFrozenJobs = meanFrozenJobs === null ? null : sizingJobs(meanFrozenJobs);
    const sizingFrozenDiskGiB = sizingFrozenJobs === null ? null : sizingFrozenJobs * snapshot / 1024;
    const boundResume = mix.boundFrozenVisitsPerJob * (input.freezeRestoreSeconds + transferSeconds(input, snapshot) + (meanVisitWait ?? 0));
    const windowFrozenJobs = stable && mix.allFrozenBounded
      ? little(lambda, mix.boundWindowWaitPerJob + boundResume) : null;
    const windowFrozenDiskGiB = windowFrozenJobs === null ? null : windowFrozenJobs * snapshot / 1024;
    /* Little on run turnaround: mean concurrent runs x one cluster VM each.
       Idle scales by the live share (expected live VMs); resident holds all. */
    const clusterLiveFactor = input.clusterMode === 'resident' ? 1
      : input.clusterMode === 'idle' ? clamp01(input.clusterLiveShare) : 0;
    const clusterRamGiB = Math.max(0, input.clusterVmMiB) / 1024 * lambda * mix.perRunTurnaroundSeconds * clusterLiveFactor;
    const effectivePeakRamGiB = peakRamGiB + clusterRamGiB;
    const fitsMachine = effectivePeakRamGiB <= input.machineRamGiB
      && (sizingFrozenDiskGiB === null || sizingFrozenDiskGiB <= input.machineDiskGiB);

    let reason: string | null = null;
    if (!forcedRouteOffered) {
      reason = `route '${input.mode}' not offered by ${profile.id}`;
    } else if (fixedInvalid) {
      reason = `fixed route not offered by ${profile.id}`;
    } else if (!stable) {
      reason = `overloaded (offered ${offeredLoad.toFixed(1)} of ${pool.fleetSlots} slots)`;
    } else if (input.deadlineSeconds !== null && completion !== null && completion > input.deadlineSeconds) {
      reason = `deadline unmet (mean completion ${Math.round(completion)}s > ${input.deadlineSeconds}s)`;
    } else if (!fitsMachine) {
      reason = effectivePeakRamGiB > input.machineRamGiB
        ? (clusterRamGiB > 0
          ? `peak RAM ${peakRamGiB.toFixed(1)} GiB + shared cluster ${clusterRamGiB.toFixed(1)} GiB exceeds machine ${input.machineRamGiB} GiB`
          : `peak RAM ${peakRamGiB.toFixed(1)} GiB exceeds machine ${input.machineRamGiB} GiB`)
        : `sizing disk ${sizingFrozenDiskGiB?.toFixed(1)} GiB exceeds machine ${input.machineDiskGiB} GiB`;
    }
    let violation = 0;
    if (pool.fleetSlots > 0) violation += Math.max(0, offeredLoad / pool.fleetSlots - 1);
    if (input.deadlineSeconds !== null && completion !== null && input.deadlineSeconds > 0) {
      violation += Math.max(0, completion / input.deadlineSeconds - 1);
    }
    if (sizingFrozenDiskGiB !== null && input.machineDiskGiB > 0) {
      violation += Math.max(0, sizingFrozenDiskGiB / input.machineDiskGiB - 1);
    }
    if (effectivePeakRamGiB > input.machineRamGiB && input.machineRamGiB > 0) {
      violation += Math.max(0, effectivePeakRamGiB / input.machineRamGiB - 1);
    }
    mix.sizingDiskGiB = sizingFrozenDiskGiB;
    return {
      mix, offeredLoad, stable, meanVisitWait,
      meanCompletionSeconds: completion,
      meanFrozenJobs, meanFrozenDiskGiB, sizingFrozenJobs, sizingFrozenDiskGiB,
      windowFrozenJobs, windowFrozenDiskGiB, clusterRamGiB, fitsMachine,
      feasible: reason === null, reason, violation,
    };
  };

  // Preferred assignment: fixed pin > forced mode > cheapest per step.
  const preferred: number[] = selected.steps.map((step, i) => {
    const fixed = fixedIdx[i];
    if (fixed !== null && fixed >= 0) return fixed;
    if (input.mode !== 'auto') {
      const idx = optIdxOf(i, input.mode, false);
      return idx >= 0 ? idx : liveOptIdx[i];
    }
    return matrix[i].indexOf(chooseEval(matrix[i]));
  });

  let finalMix = aggregate(preferred);
  let final = assess(finalMix);

  // Auto: exact search over the product of nondominated per-step tiers.
  // Preferred is cost-only and can be infeasible under capacity/deadline/disk;
  // this replaces the old budget-limited repair with an exact feasible min-cost
  // choice and an all-live baseline guard.
  if (input.mode === 'auto' && forcedRouteOffered && !fixedRoutes && !fixedInvalid) {
    const allLive = [...liveOptIdx];
    const allLiveMix = aggregate(allLive);
    const allLiveAssess = assess(allLiveMix);
    const candidates = selected.steps.map((_, i) => candidateTiers(matrix[i], liveOptIdx[i]));
    const assignment = [...liveOptIdx];
    const feasible: Assess[] = [];
    const fallback: Assess[] = [];
    const visit = (i: number): void => {
      if (i < assignment.length) {
        for (const t of candidates[i]) { assignment[i] = t; visit(i + 1); }
        return;
      }
      const a = assess(aggregate(assignment));
      if (a.feasible) feasible.push(a); else fallback.push(a);
    };
    visit(0);
    const bestFeasible = feasible.reduce<Assess | null>((best, a) =>
      !best || a.mix.costPer1000 < best.mix.costPer1000 - 1e-12 ? a : best, null);
    const bestFallback = fallback.reduce<Assess | null>((best, a) =>
      !best || a.violation < best.violation - 1e-12
        || (Math.abs(a.violation - best.violation) <= 1e-12 && a.mix.costPer1000 < best.mix.costPer1000)
        ? a : best, null);
    if (!bestFeasible && !bestFallback) throw new Error('auto route search found no candidate');
    const chosen = bestFeasible
      ? (allLiveAssess.feasible
        && bestFeasible.mix.costPer1000 >= (1 - TIE_MARGIN) * allLiveMix.costPer1000
        ? allLiveAssess : bestFeasible)
      : bestFallback;
    if (chosen === null) throw new Error('auto route search found no candidate');
    final = chosen;
    finalMix = chosen.mix;
  }

  const mix = finalMix;
  const batchTier = profile.tiers.find((t) => t.id === 'batch') ?? profile.tiers.find((t) => t.freezeWhileWaiting);
  const snapshotCostPerAttemptUsd = batchTier ? snapshotCostForAttempt(input, tierWait(batchTier, input)) : 0;
  const batchApiSavingPer1000 = mix.batchExpectedPer1000 !== null && mix.batchSnapshotPer1000 !== null
    ? mix.liveExpectedPer1000 - (mix.batchExpectedPer1000 - mix.batchSnapshotPer1000) : null;
  const breakEvenSnapshotPerAttemptUsd = batchApiSavingPer1000 === null ? null
    : mix.turnsPer1000 > 0 ? Math.max(0, batchApiSavingPer1000) / mix.turnsPer1000 : 0;
  const liveRamHours = 1000 * (mix.liveActive * input.vmMiB / 1024) / 3600;
  const autoRamHours = 1000 * (mix.active * input.vmMiB / 1024 + mix.visits * input.freezeRestoreSeconds * input.suspendedKiB / 1_048_576 + mix.frozenLatencyTotal * input.suspendedKiB / 1_048_576) / 3600;

  // Baselines are unscreened expected costs: they come from the final mix's
  // aggregates regardless of feasibility. Only the chosen plan's cost,
  // breakdown, and saving are gated on feasibility.
  const costs = {
    liveExpectedCostPer1000: mix.liveExpectedPer1000,
    batchExpectedCostPer1000: mix.batchExpectedPer1000,
    expectedCostPer1000: final.feasible ? mix.costPer1000 : null,
    costsPer1000: final.feasible ? mix.brk : null,
    savingVsLive: final.feasible && mix.liveExpectedPer1000 > 0
      ? 1 - mix.costPer1000 / mix.liveExpectedPer1000 : null,
  };

  const notes: string[] = [];
  notes.push('failureRate: expected failed turns per job (runs fail when any turn exhausts retries; live fallback succeeds once on live when retryCount>=1)');
  notes.push('costsPer1000: expected breakdown (clock-discounted, expiry/retry blended); parts sum to expectedCostPer1000 (chosen plan)');
  notes.push(`liveExpectedCostPer1000: unscreened all-live expected cost (expiry/retry blended) for ${mix.profile.id}; reported even when the chosen plan is infeasible`);
  if (mix.batchExpectedPer1000 !== null) notes.push(`batchExpectedCostPer1000: unscreened all-batch expected cost (expiry/retry blended) for ${mix.profile.id}; reported even when the chosen plan is infeasible`);
  else notes.push('batchExpectedCostPer1000: null — profile offers no batch API');
  notes.push(input.cacheMode === 'measured'
    ? 'cacheMode measured: liveCache/batchCache/newTokenShare read as measured — no TTL decay, no second minimum/recompute gate on actual hits'
    : `cacheMode forecast: prefix share ${Math.round(input.prefixShare * 100)}% gated on prefix length, TTL survival, trailing recompute removed, write ${input.writeShare === null ? 'seed' : String(input.writeShare)}`);
  notes.push(`payment ${input.payment}: fee ${(feeRateFor(input, mix.profile) * 100).toFixed(2)}% on discounted API token cost`);
  if (mix.profile.clock) notes.push(`offPeakShare ${input.offPeakShare.toFixed(4)}: share of discounted token spend at ${mix.profile.clock.offPeakMultiplier}x (harmonic factor ${clockFactorFor(mix.profile, input).toFixed(4)})`);
  if (mix.hasFrozen && !mix.allFrozenBounded) notes.push('windowFrozen*: null — not every frozen turn has a hard expiry bound (no extrapolation from mixed tiers)');
  if (mix.hasFrozen && mix.allFrozenBounded) notes.push('windowFrozen*: expiry-bound residency; includes resume (restore) delay');
  notes.push(input.snapshotCostOverrideUsd !== null
    ? `snapshotCostPerAttemptUsd: $${snapshotCostPerAttemptUsd.toFixed(5)} (flat override, scaled by snapshotMiB/128)`
    : `snapshotCostPerAttemptUsd: $${snapshotCostPerAttemptUsd.toFixed(5)} derived (2×freezeRestoreSeconds at $${input.hostUsdPerSlotHour}/slot-hour + snapshot GiB write/storage); hold-resident turns pay wait×slot-rate×baseline utilization (${(baselineUtil * 100).toFixed(0)}%) instead`);
  const cacheScaleNote = batchCacheScaleNote(input.batchCacheScale);
  if (cacheScaleNote) notes.push(cacheScaleNote);
  if (fanoutChildren > 0) notes.push(`fanout 1:${fanoutChildren}: ${familySize} independent agents per run, one VM each; turns, frozen visits, snapshot disk and slot load scale x${familySize}; completion is the per-member critical path; each agent claims its next turn-job individually — no gang resume, no lockstep freeze; shared cluster VM cost is per run and never scales x${familySize}`);
  if (input.clusterMode !== 'none') notes.push(`shared cluster VM (${input.clusterMode}): one per run, constant per run — never scaled by familySize; peak-RAM screen adds ${final.clusterRamGiB.toFixed(1)} GiB; idle pays one snapshot cycle per run, resident pays RAM-time over the turnaround`);
  if (pool.shards > 1) notes.push(`queue shards ${pool.shards}: each shard is its own pool of ${pool.perShardSlots} slots (fleet ${pool.fleetSlots}); equal total slots wait longer than one pool — the pooling cost of affinity partitioning`);
  if (clamp01(input.rootCacheHitShare) < 1) notes.push(`root cache hit share ${pctLabel(input.rootCacheHitShare)}: the miss share pays delta transfer ($${numLabel(input.transferUsdPerGiB)}/GiB at ${numLabel(input.transferGiBPerSecond)} GiB/s) on every snapshot cycle`);

  return {
    feasible: final.feasible,
    reason: final.reason,
    failureRate: mix.failurePerJob,
    notes,
    stable: final.stable,
    utilization: final.feasible && final.stable && pool.fleetSlots > 0 ? final.offeredLoad / pool.fleetSlots : null,
    offeredLoad: final.offeredLoad,
    shards: pool.shards,
    fleetSlots: pool.fleetSlots,
    meanSlotWaitSeconds: final.feasible && final.meanVisitWait !== null ? final.meanVisitWait : null,
    meanCompletionSeconds: final.feasible ? final.meanCompletionSeconds : null,
    perTaskActiveSeconds: mix.active,
    fanoutChildren,
    familySize,
    batchVisitsPerJob: mix.visits,
    meanFrozenJobs: final.feasible ? final.meanFrozenJobs : null,
    meanFrozenDiskGiB: final.feasible ? final.meanFrozenDiskGiB : null,
    sizingFrozenJobs: final.feasible ? final.sizingFrozenJobs : null,
    sizingFrozenDiskGiB: final.feasible ? final.sizingFrozenDiskGiB : null,
    windowFrozenJobs: final.feasible ? final.windowFrozenJobs : null,
    windowFrozenDiskGiB: final.feasible ? final.windowFrozenDiskGiB : null,
    peakRamGiB,
    clusterRamGiB: final.clusterRamGiB,
    clusterCostPer1000: mix.clusterCostPer1000,
    fitsMachine: final.fitsMachine,
    snapshotWritesGiBPer1000: mix.visits * 1000 * snapshot / 1024,
    routes: mix.routes,
    batchAvailable: mix.batchAvailable,
    ...costs,
    autoRamHoursPer1000: autoRamHours,
    liveRamHoursPer1000: liveRamHours,
    ramSaving: 1 - autoRamHours / liveRamHours,
    snapshotCostPerAttemptUsd,
    batchApiSavingPer1000,
    breakEvenSnapshotPerAttemptUsd,
  };
};
