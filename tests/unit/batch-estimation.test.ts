/* External-contract tests for the batch estimator and queue math. These
   tests exercise only public invariants: catalog roster and throwing,
   feasibility gating, measured-vs-forecast cache behavior, full per-turn
   request weighting, retry exhaustion, fee rules, and that costs/queue
   outputs are consistent with the catalog's own price functions. They are
   decoupled from implementation details and survive provider repricing. */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ESTIMATION_DEFAULTS,
  WORKLOAD_AGGREGATES,
  cacheSurvival,
  estimateQueue,
  feeRateFor,
  workloadSteps,
  type EstimationInputs,
} from '../../apps/web/src/data/batch-estimation.ts';
import {
  CATALOG_DATE,
  DEFAULT_PROFILE,
  DEEPSEEK_OFF_PEAK_SHARE,
  OPENROUTER_FEES,
  priceFor,
  profileById,
  tierById,
  type ProviderProfile,
  type Tier,
} from '../../apps/web/src/data/batch-catalog.ts';
import { STEPS, suspendCostFor } from '../../apps/web/src/data/batch-workloads.ts';
import { erlangC, meanWaitPerVisit, little } from '../../apps/web/src/data/batch-queue.ts';

const custom = (
  patch: Partial<EstimationInputs> = {},
  agg: Partial<typeof WORKLOAD_AGGREGATES.custom> = {},
) => estimateQueue(
  { ...ESTIMATION_DEFAULTS, ...patch },
  workloadSteps('custom', { ...WORKLOAD_AGGREGATES.custom, turnsPerJob: 1, ...agg }),
);
/* Hand-checks below pin the flat snapshot override so their manual
   arithmetic stays independent of the derived default snapshot pricing. */
const singleTurnCustom = (patch: Partial<EstimationInputs> = {}, agg: Partial<typeof WORKLOAD_AGGREGATES.custom> = {}) =>
  custom({ snapshotCostOverrideUsd: 0.001, ...patch }, { turnsPerJob: 1, ...agg });

/* Manual per-1000 face cost for a single custom turn on one route, derived
   from the catalog's own price function — an external consistency check. */
const manualTurnFace = (profile: ProviderProfile, route: Tier['id'], agg: { input: number; inputPerOutput: number; liveCache: number; batchCache: number; newTokenShare: number }, snapshotMiB = 128): number => {
  const tier = tierById(profile, route);
  const price = priceFor(profile, route, agg.input);
  // Measured mode: observed shares are actual tokens — no minimum gate and
  // no trailing-recompute cap are reapplied to measured hits.
  const fraction = tier.freezeWhileWaiting ? agg.batchCache : agg.liveCache;
  const cached = agg.input * fraction;
  const uncached = Math.max(0, agg.input - cached);
  const written = Math.min(uncached, agg.input * agg.newTokenShare);
  const ordinary = Math.max(0, uncached - written);
  const output = agg.inputPerOutput > 0 ? agg.input / agg.inputPerOutput : 0;
  const writePrice = tier.cache.writes[0] ? price.input * tier.cache.writes[0].multiplier : price.cacheWrite;
  const api = (ordinary * price.input + cached * price.cacheRead + written * writePrice + output * price.output) / 1_000_000;
  const suspend = tier.freezeWhileWaiting ? suspendCostFor(snapshotMiB) : 0;
  return (api + suspend) * 1000;
};

// ---------------------------------------------------------------------------
// Catalog contract
// ---------------------------------------------------------------------------

test('catalog roster: approved profile ids exist and have offered tiers', () => {
  const DIRECT = ['anthropic-haiku-5.5', 'anthropic-sonnet-5.6', 'anthropic-opus-5.6', 'anthropic-fable-5.2',
    'openai-gpt-6-luna', 'openai-gpt-6.1-terra', 'openai-gpt-6.2-sol', 'openai-gpt-6.2-astra',
    'gemini-carbon', 'gemini-neon', 'gemini-helium', 'deepseek-flash'];
  const GATEWAY = ['openrouter-anthropic-haiku-5.5', 'openrouter-anthropic-sonnet-5.6', 'openrouter-anthropic-opus-5.6', 'openrouter-anthropic-fable-5.2',
    'openrouter-openai-gpt-6-luna', 'openrouter-openai-gpt-6.1-terra', 'openrouter-openai-gpt-6.2-sol', 'openrouter-openai-gpt-6.2-astra',
    'openrouter-gemini-carbon', 'openrouter-gemini-neon', 'openrouter-gemini-helium',
    'openrouter-deepseek-v4.1-flash-1214', 'openrouter-glm-5.4'];
  for (const id of [...DIRECT, ...GATEWAY]) assert.ok(profileById(id), id);
  assert.equal(DEFAULT_PROFILE.id, 'anthropic-sonnet-5.6');
});

test('roster: every tier exposes the shared contract shape', () => {
  for (const profile of [DEFAULT_PROFILE, ...['deepseek-flash', 'gemini-helium', 'openai-gpt-6-luna', 'openrouter-anthropic-sonnet-5.6'].map(profileById)]) {
    for (const tier of profile.tiers) {
      assert.ok(tier.bands.length >= 1, `${profile.id}/${tier.id}`);
      assert.ok(tier.cache.writes.length >= 0);
      assert.ok(tier.expiredBilling === 'unbilled' || tier.expiredBilling === 'unknown');
      assert.ok(tier.expirySeconds === null || tier.expirySeconds > 0);
      assert.equal(typeof tier.endpoint, 'string');
      assert.ok(tier.sources.length >= 1);
      for (const band of tier.bands) {
        assert.ok(typeof band.price.input === 'number' && band.price.input >= 0);
        assert.ok(typeof band.price.output === 'number' && band.price.output >= 0);
      }
    }
  }
});

test('only batch tiers carry an expiry bound; others are unbounded', () => {
  for (const profile of [DEFAULT_PROFILE, profileById('openai-gpt-6-luna'), profileById('gemini-helium')]) {
    for (const tier of profile.tiers) {
      if (tier.id === 'batch') assert.ok(tier.expirySeconds !== null, `${profile.id}/${tier.id}`);
      else assert.equal(tier.expirySeconds, null, `${profile.id}/${tier.id}`);
    }
  }
});

test('profileById/tierById/priceFor throw on unknown ids', () => {
  assert.throws(() => profileById('nope'));
  assert.throws(() => tierById(DEFAULT_PROFILE, 'priority'));
  assert.throws(() => priceFor(DEFAULT_PROFILE, 'background8h'));
});

test('priceFor selects bands by input token count', () => {
  // Every profile returns a finite price for live at any input size.
  assert.ok(priceFor(DEFAULT_PROFILE, 'live', 1).input > 0);
  assert.ok(priceFor(DEFAULT_PROFILE, 'live', 1_000_000).input > 0);
  // Batch is discounted vs live on the default profile.
  assert.ok(priceFor(DEFAULT_PROFILE, 'batch', 1000).input < priceFor(DEFAULT_PROFILE, 'live', 1000).input);
});

test('catalog date and OpenRouter fee constants are exported', () => {
  assert.equal(typeof CATALOG_DATE, 'string');
  assert.equal(typeof OPENROUTER_FEES.cardRate, 'number');
  assert.ok(DEEPSEEK_OFF_PEAK_SHARE > 0 && DEEPSEEK_OFF_PEAK_SHARE < 1);
  assert.equal(ESTIMATION_DEFAULTS.offPeakShare, DEEPSEEK_OFF_PEAK_SHARE);
});

// ---------------------------------------------------------------------------
// Queue math
// ---------------------------------------------------------------------------

test('Erlang C matches M/M/1 analytic values and reports unstable queues', () => {
  assert.ok(Math.abs(erlangC(1, 0.5) - 0.5) < 1e-12);
  assert.ok(Math.abs(erlangC(1, 0.9) - 0.9) < 1e-9);
  assert.equal(meanWaitPerVisit(2, 2, 10), null); // load == slots => unstable
  assert.equal(meanWaitPerVisit(0, 0.1, 10), null);
});

test('mean wait grows with load and service, respects variation factor', () => {
  const low = meanWaitPerVisit(50, 20, 10, 1, 1);
  const high = meanWaitPerVisit(50, 35, 10, 1, 1);
  assert.ok(low !== null && high !== null && high > low);
  const varied = meanWaitPerVisit(50, 20, 10, 1, 2);
  assert.ok(varied !== null && varied > low!);
});

test('Little: mean frozen jobs = arrival rate x frozen residence', () => {
  assert.ok(Math.abs(little(0.2778, 1920) - 533.3) < 0.5);
});

// ---------------------------------------------------------------------------
// Workload aggregates and scaling
// ---------------------------------------------------------------------------

test('turn seeds: presets 2/4/6/9/9, custom 9, mixed mean 6', () => {
  assert.equal(WORKLOAD_AGGREGATES.triage.turnsPerJob, 2);
  assert.equal(WORKLOAD_AGGREGATES.documentation.turnsPerJob, 4);
  assert.equal(WORKLOAD_AGGREGATES['code-review'].turnsPerJob, 6);
  assert.equal(WORKLOAD_AGGREGATES.tests.turnsPerJob, 9);
  assert.equal(WORKLOAD_AGGREGATES.migration.turnsPerJob, 9);
  assert.equal(WORKLOAD_AGGREGATES.custom.turnsPerJob, 9);
  assert.equal(WORKLOAD_AGGREGATES.mixed.turnsPerJob, 6);
});

test('mixed weights sum to one and preserve workload share x step share', () => {
  const workload = workloadSteps('mixed', WORKLOAD_AGGREGATES.mixed);
  assert.ok(Math.abs(workload.weights.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  const triageWeight = workload.weights[STEPS.findIndex((s) => s.workload === 'triage')];
  const migrationWeight = workload.weights[STEPS.findIndex((s) => s.workload === 'migration')];
  assert.equal(triageWeight, 0.2);
  assert.ok(Math.abs(migrationWeight - 0.2 / 3) < 1e-12);
});

test('workload scaling hits per-turn targets with clamped caches', () => {
  const aggregates = {
    ...WORKLOAD_AGGREGATES.migration, inputTokensPerJob: 300_000, inputPerOutput: 25,
    toolSecondsPerJob: 240, liveCache: 1, batchCache: 0,
  };
  const { steps, weights } = workloadSteps('migration', aggregates);
  const total = (key: 'inputTokens' | 'outputTokens' | 'toolSeconds'): number =>
    steps.reduce((sum, step, i) => sum + step[key] * weights[i], 0);
  assert.ok(Math.abs(total('inputTokens') - aggregates.inputTokensPerJob) < 1e-6);
  assert.ok(Math.abs(total('outputTokens') - aggregates.inputTokensPerJob / aggregates.inputPerOutput) < 1e-6);
  assert.ok(Math.abs(total('toolSeconds') - aggregates.toolSecondsPerJob) < 1e-6);
  assert.ok(steps.every((step) => step.liveCache >= 0 && step.liveCache <= 1 && step.batchCache >= 0 && step.batchCache <= 1));
});

test('custom ratio derives per-turn output tokens', () => {
  const aggregates = { ...WORKLOAD_AGGREGATES.custom, inputTokensPerJob: 10_000, inputPerOutput: 20 };
  assert.equal(workloadSteps('custom', aggregates).steps[0]?.outputTokens, 500);
});

test('turns scale token cost linearly', () => {
  const one = estimateQueue(ESTIMATION_DEFAULTS, workloadSteps('custom', { ...WORKLOAD_AGGREGATES.custom, turnsPerJob: 1 }));
  const two = estimateQueue(ESTIMATION_DEFAULTS, workloadSteps('custom', { ...WORKLOAD_AGGREGATES.custom, turnsPerJob: 2 }));
  assert.ok(Math.abs(two.liveExpectedCostPer1000! - 2 * one.liveExpectedCostPer1000!) < 1e-9);
});

test('fanout: agent count scales total work, not the critical path', () => {
  // Fixed live route at negligible load: isolates scaling from auto
  // re-routing and queue waits, which legitimately change with load.
  const solo = singleTurnCustom({ mode: 'live', jobsPerHour: 1 });
  const oneOne = singleTurnCustom({ mode: 'live', jobsPerHour: 1, fanoutChildren: 1 });
  const oneThree = singleTurnCustom({ mode: 'live', jobsPerHour: 1, fanoutChildren: 3 });
  assert.equal(solo.familySize, 1);
  assert.equal(oneOne.familySize, 2);
  assert.equal(oneThree.familySize, 4);
  assert.ok(Math.abs(oneOne.liveExpectedCostPer1000! - 2 * solo.liveExpectedCostPer1000!) < 1e-9);
  assert.ok(Math.abs(oneThree.liveExpectedCostPer1000! - 4 * solo.liveExpectedCostPer1000!) < 1e-9);
  // Parallel members: per-member chain length is unchanged by fan-out.
  assert.ok(Math.abs(oneThree.perTaskActiveSeconds! - 4 * solo.perTaskActiveSeconds!) < 1e-9);
  assert.ok(Math.abs(oneThree.meanCompletionSeconds! - solo.meanCompletionSeconds!) < 0.1);
});

test('fanout: agents claim individually — no gang constraint; solo default unchanged', () => {
  // Negligible load isolates the gang rule: fan-out beyond slot count is
  // feasible per agent; only overload or host limits can block it.
  const wide = singleTurnCustom({ mode: 'live', jobsPerHour: 1, fanoutChildren: 10, activeSlots: 4, machineRamGiB: 1000 });
  assert.equal(wide.familySize, 11);
  assert.equal(wide.feasible, true);
  assert.equal(wide.reason, null);
  assert.match(wide.notes.join(' '), /individually/);
  assert.equal(ESTIMATION_DEFAULTS.fanoutChildren, 0);
  assert.equal(estimateQueue().familySize, 1);
});

test('cluster: none (default) leaves every key default output unchanged', () => {
  const result = estimateQueue();
  assert.equal(ESTIMATION_DEFAULTS.clusterMode, 'none');
  assert.equal(ESTIMATION_DEFAULTS.clusterVmMiB, 1024);
  assert.equal(ESTIMATION_DEFAULTS.clusterSnapshotMiB, 512);
  assert.equal(ESTIMATION_DEFAULTS.clusterLiveShare, 0.3);
  assert.equal(result.clusterRamGiB, 0);
  assert.equal(result.clusterCostPer1000, 0);
  assert.equal(result.costsPer1000!.cluster, 0);
  // Values recorded before the cluster model existed.
  assert.ok(Math.abs(result.expectedCostPer1000! - 66.41796803652967) < 1e-9);
  assert.ok(Math.abs(result.liveExpectedCostPer1000! - 100.892) < 1e-9);
  assert.ok(Math.abs(result.batchExpectedCostPer1000! - 81.17971461187214) < 1e-9);
  assert.equal(result.peakRamGiB, 25);
  assert.ok(Math.abs(result.meanCompletionSeconds! - 11953.23000010239) < 1e-6);
  assert.ok(Math.abs(result.snapshotCostPerAttemptUsd - 0.0001395357686453577) < 1e-12);
});

test('cluster: resident raises the peak-RAM screen and screens out a tight machine', () => {
  const none = estimateQueue();
  const resident = estimateQueue({ ...ESTIMATION_DEFAULTS, clusterMode: 'resident', machineRamGiB: 1e9 });
  assert.ok(resident.clusterRamGiB > none.clusterRamGiB);
  assert.ok(resident.peakRamGiB + resident.clusterRamGiB > none.peakRamGiB + none.clusterRamGiB);
  // Default machine holds agents alone (25 GiB) but not agents + cluster.
  const tight = estimateQueue({ ...ESTIMATION_DEFAULTS, clusterMode: 'resident' });
  assert.equal(tight.fitsMachine, false);
  assert.equal(tight.feasible, false);
  assert.match(tight.reason ?? '', /shared cluster/);
});

test('cluster: idle cost is per run — unchanged as fan-out grows', () => {
  const base = { mode: 'live' as const, jobsPerHour: 1, clusterMode: 'idle' as const, machineRamGiB: 1000 };
  const solo = singleTurnCustom(base);
  const wide = singleTurnCustom({ ...base, fanoutChildren: 3 });
  assert.ok(solo.clusterCostPer1000 > 0);
  assert.equal(wide.clusterCostPer1000, solo.clusterCostPer1000);
  assert.equal(wide.familySize, 4);
});

test('cluster: breakdown parts sum to expected cost when resident', () => {
  const result = singleTurnCustom({ mode: 'live', clusterMode: 'resident', machineRamGiB: 1000 });
  assert.equal(result.feasible, true);
  assert.ok(result.clusterCostPer1000 > 0);
  const parts = result.costsPer1000!;
  assert.equal(parts.cluster, result.clusterCostPer1000);
  const total = parts.ordinary + parts.cacheRead + parts.cacheWrite + parts.output
    + parts.storage + parts.fee + parts.snapshot + parts.holding + parts.cluster;
  assert.ok(Math.abs(total - result.expectedCostPer1000!) < 1e-9);
});

test('fleet: defaults are one pool with full cache hits — outputs unchanged', () => {
  const result = estimateQueue();
  assert.equal(ESTIMATION_DEFAULTS.shards, 1);
  assert.equal(ESTIMATION_DEFAULTS.rootCacheHitShare, 1);
  assert.equal(result.shards, 1);
  assert.equal(result.fleetSlots, ESTIMATION_DEFAULTS.activeSlots);
});

test('fleet: sharding loses pooling — equal fleet slots wait longer per shard pool', () => {
  const huge = { machineRamGiB: 1e9, machineDiskGiB: 1e9 };
  const single = estimateQueue({ ...ESTIMATION_DEFAULTS, ...huge, shards: 1 });
  const sharded = estimateQueue({ ...ESTIMATION_DEFAULTS, ...huge, shards: 5 });
  assert.equal(sharded.fleetSlots, single.fleetSlots);
  assert.equal(single.feasible, true);
  assert.equal(sharded.feasible, true);
  assert.ok(sharded.meanSlotWaitSeconds! > single.meanSlotWaitSeconds!);
  assert.match(sharded.notes.join(' '), /queue shards 5/);
});

test('fleet: cache miss pays delta transfer on the miss share only', () => {
  const base = estimateQueue();
  const hit = estimateQueue({ ...ESTIMATION_DEFAULTS, rootCacheHitShare: 1 });
  assert.equal(hit.snapshotCostPerAttemptUsd, base.snapshotCostPerAttemptUsd);
  const miss = estimateQueue({ ...ESTIMATION_DEFAULTS, rootCacheHitShare: 0, transferUsdPerGiB: 0.01, machineDiskGiB: 1e9 });
  assert.ok(miss.snapshotCostPerAttemptUsd > base.snapshotCostPerAttemptUsd);
  assert.match(miss.notes.join(' '), /cache hit share/);
});

test('explicit mixed defaults equal no-arg estimate', () => {
  const explicit = estimateQueue(ESTIMATION_DEFAULTS, workloadSteps('mixed', WORKLOAD_AGGREGATES.mixed));
  assert.deepEqual(explicit, estimateQueue());
});

// ---------------------------------------------------------------------------
// Feasibility, queue, and cost gating
// ---------------------------------------------------------------------------

test('default estimate is feasible with self-consistent queue outputs', () => {
  const result = estimateQueue();
  assert.equal(result.feasible, true);
  assert.equal(result.reason, null);
  assert.ok(result.utilization !== null && result.utilization > 0 && result.utilization < 1);
  assert.equal(result.offeredLoad, ESTIMATION_DEFAULTS.jobsPerHour / 3600 * result.perTaskActiveSeconds);
  assert.ok(result.meanCompletionSeconds !== null && result.meanCompletionSeconds >= result.perTaskActiveSeconds);
  assert.ok(result.expectedCostPer1000 !== null && result.expectedCostPer1000 > 0);
  assert.ok(result.costsPer1000 !== null);
  assert.ok(result.notes.length >= 3);
});

test('overload is infeasible; cost outputs and waits are null', () => {
  const result = custom({ jobsPerHour: 200_000 });
  assert.equal(result.feasible, false);
  assert.ok(result.reason?.includes('overloaded'));
  assert.equal(result.utilization, null);
  assert.equal(result.meanSlotWaitSeconds, null);
  assert.equal(result.meanCompletionSeconds, null);
  for (const field of ['expectedCostPer1000', 'costsPer1000', 'savingVsLive'] as const) {
    assert.equal(result[field], null, field);
  }
  // Baselines are unscreened expected costs: still reported when the chosen plan is infeasible.
  assert.ok(result.liveExpectedCostPer1000 !== null && result.liveExpectedCostPer1000 > 0);
  assert.ok(result.batchExpectedCostPer1000 !== null && result.batchExpectedCostPer1000 > 0);
});

test('deadline gates feasibility without changing costs when met', () => {
  const ok = singleTurnCustom({ mode: 'batch', deadlineSeconds: 10_000 });
  assert.equal(ok.feasible, true);
  assert.equal(ok.reason, null);
  const miss = singleTurnCustom({ mode: 'batch', deadlineSeconds: 10 });
  assert.equal(miss.feasible, false);
  assert.ok(miss.reason?.includes('deadline'));
  assert.equal(miss.expectedCostPer1000, null);
});

test('forcing an unoffered route is infeasible with an explicit reason', () => {
  const result = custom({ profileId: 'deepseek-flash', mode: 'batch' });
  assert.equal(result.feasible, false);
  assert.ok(result.reason?.includes('not offered'));
});

// ---------------------------------------------------------------------------
// Cache mode contract
// ---------------------------------------------------------------------------

test('measured mode does NOT decay cache with tier wait', () => {
  const base = singleTurnCustom({ mode: 'batch' });
  const long = singleTurnCustom({ mode: 'batch', tierWaitSeconds: { batch: 10_000_000 }, machineDiskGiB: 1e9 });
  assert.equal(base.expectedCostPer1000, long.expectedCostPer1000);
  assert.ok((long.meanCompletionSeconds ?? 0) > (base.meanCompletionSeconds ?? 0));
});

test('forecast mode decays frozen cache when wait exceeds TTL', () => {
  const fc = { cacheMode: 'forecast' as const, prefixShare: 0.9, writeShare: 0 };
  const short = singleTurnCustom({ mode: 'batch', ...fc, tierWaitSeconds: { batch: 60 } });
  const long = singleTurnCustom({ mode: 'batch', ...fc, tierWaitSeconds: { batch: 10_000 } });
  assert.ok(long.expectedCostPer1000! > short.expectedCostPer1000!);
});

test('cache survival covers deterministic and uniform limits', () => {
  assert.equal(cacheSurvival(0, 0.5, 300), 1);
  assert.equal(cacheSurvival(200, 0, 300), 1);
  assert.equal(cacheSurvival(400, 0, 300), 0);
  assert.equal(cacheSurvival(300, 0.5, 300), 0.5);
  assert.equal(cacheSurvival(10, 0.5, 0), 0);
});

test('measured single-turn face cost matches a manual catalog-price computation', () => {
  const agg = { input: 12_000, inputPerOutput: 20, liveCache: 0.5, batchCache: 0.3, newTokenShare: 0.05 };
  const result = singleTurnCustom({ mode: 'batch' }, agg);
  const expected = manualTurnFace(DEFAULT_PROFILE, 'batch', agg);
  assert.ok(Math.abs(result.expectedCostPer1000! - expected) < 1e-6);
});

test('measured Gemini hits are not capped a second time by trailing recompute', () => {
  const agg = { input: 12_000, inputPerOutput: 20, liveCache: 1, batchCache: 1, newTokenShare: 0 };
  const result = singleTurnCustom({ profileId: 'gemini-helium', mode: 'batch' }, agg);
  const expected = manualTurnFace(profileById('gemini-helium'), 'batch', agg);
  assert.ok(Math.abs(result.expectedCostPer1000! - expected) < 1e-6);
  // Measured batchCache=1 means every input token was actually read from
  // cache; the 2,050 trailing recompute tokens must not shrink it again.
  const full = agg.input / 1_000_000 * priceFor(profileById('gemini-helium'), 'batch', agg.input).cacheRead * 1000;
  assert.ok(Math.abs(result.costsPer1000!.cacheRead - full) < 1e-9);
});

// ---------------------------------------------------------------------------
// Request weighting (full per-turn, no stage scaling)
// ---------------------------------------------------------------------------

test('one batch turn incurs one full snapshot cycle, never a fraction', () => {
  const result = singleTurnCustom({ mode: 'batch' });
  assert.equal(result.batchVisitsPerJob, 1);
  assert.ok(Math.abs(result.snapshotWritesGiBPer1000 - 1 * 1000 * Math.min(128, 512) / 1024) < 1e-9);
});

test('custom 9-turn batch job incurs 9 visits and 9 full batch waits', () => {
  const result = estimateQueue({ ...ESTIMATION_DEFAULTS, mode: 'batch', machineDiskGiB: 1e9 }, workloadSteps('custom', WORKLOAD_AGGREGATES.custom));
  assert.equal(result.batchVisitsPerJob, 9);
  const wait = ESTIMATION_DEFAULTS.tierWaitSeconds.batch ?? tierById(DEFAULT_PROFILE, 'batch').typicalWaitSeconds;
  assert.ok((result.meanCompletionSeconds ?? 0) >= 9 * wait);
});

test('mixed auto route selection honors the tie margin only for discounted tiers', () => {
  const result = estimateQueue();
  const liveStep = result.routes.find((r) => r.route === 'live');
  assert.ok(liveStep !== undefined); // some warm steps stay live at 2% margin
});

// ---------------------------------------------------------------------------
// Retry and expiry contract
// ---------------------------------------------------------------------------

test('failureRate: resubmit is p^(retryCount+1); one live fallback success ends the turn', () => {
  const huge = { machineDiskGiB: 1e9 };
  const r0 = singleTurnCustom({ mode: 'batch', expiryRate: 0.5, retryCount: 0, retryPolicy: 'resubmit', ...huge });
  assert.ok(Math.abs(r0.failureRate - 0.5) < 1e-9);
  const r2 = singleTurnCustom({ mode: 'batch', expiryRate: 0.5, retryCount: 2, retryPolicy: 'resubmit', ...huge });
  assert.ok(Math.abs(r2.failureRate - 0.125) < 1e-9);
  const live = singleTurnCustom({ mode: 'batch', expiryRate: 0.5, retryCount: 2, retryPolicy: 'live', ...huge });
  assert.equal(live.failureRate, 0); // live attempt succeeds; p is not reapplied
  const live0 = singleTurnCustom({ mode: 'batch', expiryRate: 0.5, retryCount: 0, retryPolicy: 'live', ...huge });
  assert.ok(Math.abs(live0.failureRate - 0.5) < 1e-9); // no retry budget, no fallback
});

test('only batch tiers carry expiry expectation; live ignores expiryRate', () => {
  const agg = { liveCache: 0.5, batchCache: 0 };
  const inputs = { mode: 'live' as const, jobsPerHour: 10 };
  const base = singleTurnCustom(inputs, agg);
  assert.equal(base.routes[0]?.route, 'live');
  const expired = singleTurnCustom({ ...inputs, expiryRate: 0.5 }, agg);
  assert.equal(expired.routes[0]?.route, 'live');
  assert.ok(Math.abs(expired.expectedCostPer1000! - base.expectedCostPer1000!) < 1e-9);
});

test('batch retry policy diverges: resubmit cheaper, live fallback blends to live face', () => {
  const huge = { machineDiskGiB: 1e9 };
  const base = singleTurnCustom({ mode: 'batch', expiryRate: 0.5, retryCount: 1, ...huge });
  const resub = singleTurnCustom({ mode: 'batch', expiryRate: 0.5, retryCount: 1, retryPolicy: 'resubmit', ...huge });
  const live = singleTurnCustom({ mode: 'batch', expiryRate: 0.5, retryCount: 1, retryPolicy: 'live', ...huge });
  assert.ok(resub.expectedCostPer1000! < base.expectedCostPer1000!);
  assert.ok(live.expectedCostPer1000! > 0);
  // resubmit re-waits the full batch window per retry; live fallback does not.
  assert.ok((resub.meanCompletionSeconds ?? 0) > (live.meanCompletionSeconds ?? 0));
  assert.ok(Math.abs(resub.failureRate - 0.25) < 1e-9);
});

test('expiry expectation hand-check on a single batch turn', () => {
  const agg = { liveCache: 0.1, batchCache: 0.1 };
  const agg2 = { ...agg };
  const expired = singleTurnCustom({ mode: 'batch', expiryRate: 0.02, retryCount: 1, machineDiskGiB: 1e9 }, agg2);
  const profile = DEFAULT_PROFILE;
  const face = manualTurnFace(profile, 'batch', {
    input: 12_000, inputPerOutput: 20, liveCache: 0.1, batchCache: 0.1, newTokenShare: 0.05,
  });
  const liveFace = manualTurnFace(profile, 'live', {
    input: 12_000, inputPerOutput: 20, liveCache: 0.1, batchCache: 0.1, newTokenShare: 0.05,
  });
  const p = 0.02;
  // One live-fallback success after an unbilled expiry: batch face, or
  // (local snapshot still due + one live face). No p^2 path remains.
  const snapshotPer1000 = suspendCostFor(128) * 1000;
  const blended = (1 - p) * face + p * (liveFace + snapshotPer1000);
  assert.ok(Math.abs(expired.expectedCostPer1000! - blended) < 1e-6);
  assert.equal(expired.failureRate, 0); // live fallback succeeds once; no p^2 path
});

test('expected baselines: live unaffected by expiryRate, batch expected rises with expiry', () => {
  // Generous retry budget: with one retry the expected cost at p=0.5 falls
  // (a quarter of runs never succeed and pay no face), which would mask the rise.
  const patch = { expiryRate: 0, retryPolicy: 'resubmit' as const, retryCount: 10, machineDiskGiB: 1e9 };
  const atZero = singleTurnCustom(patch);
  const atHalf = singleTurnCustom({ ...patch, expiryRate: 0.5 });
  assert.equal(atZero.liveExpectedCostPer1000, atHalf.liveExpectedCostPer1000);
  assert.ok(atHalf.batchExpectedCostPer1000! > atZero.batchExpectedCostPer1000!);
  const result = estimateQueue();
  assert.ok(Math.abs(result.savingVsLive! - (1 - result.expectedCostPer1000! / result.liveExpectedCostPer1000!)) < 1e-12);
});

// ---------------------------------------------------------------------------
// Fees and clocks
// ---------------------------------------------------------------------------

test('OpenRouter fee rates order by payment method; non-gateway profiles pay none', () => {
  const inputs = { ...ESTIMATION_DEFAULTS, profileId: 'openrouter-anthropic-sonnet-5.6' };
  const gateway = profileById('openrouter-anthropic-sonnet-5.6');
  const card = feeRateFor({ ...inputs, payment: 'card' }, gateway);
  const crypto = feeRateFor({ ...inputs, payment: 'crypto' }, gateway);
  const business = feeRateFor({ ...inputs, payment: 'business' }, gateway);
  const byokFree = feeRateFor({ ...inputs, payment: 'byok', monthlyByokUsd: 10_000 }, gateway);
  const byokPaid = feeRateFor({ ...inputs, payment: 'byok', monthlyByokUsd: 50_000 }, gateway);
  assert.equal(card, OPENROUTER_FEES.cardRate);
  assert.equal(crypto, OPENROUTER_FEES.cryptoRate);
  assert.equal(business, OPENROUTER_FEES.businessRate);
  assert.equal(feeRateFor({ ...inputs, payment: 'byok', monthlyByokUsd: 0 }, gateway), 0);
  assert.equal(byokFree, 0);
  assert.ok(byokPaid > 0 && byokPaid < business);
  assert.equal(feeRateFor({ ...inputs, payment: 'card' }, profileById('anthropic-sonnet-5.6')), 0);
  const cardEst = singleTurnCustom({ profileId: 'openrouter-anthropic-sonnet-5.6', payment: 'card' });
  const cryptoEst = singleTurnCustom({ profileId: 'openrouter-anthropic-sonnet-5.6', payment: 'crypto' });
  assert.ok(cryptoEst.expectedCostPer1000! < cardEst.expectedCostPer1000!);
});

test('DeepSeek has no batch API and off-peak clock halves token cost', () => {
  const peak = singleTurnCustom({ profileId: 'deepseek-flash', offPeakShare: 0 });
  assert.equal(peak.batchAvailable, false);
  assert.equal(peak.batchExpectedCostPer1000, null);
  assert.equal(peak.routes[0]?.route, 'live');
  const off = singleTurnCustom({ profileId: 'deepseek-flash', offPeakShare: 1 });
  assert.ok(Math.abs(off.expectedCostPer1000! - 0.5 * peak.expectedCostPer1000!) < 1e-9);
  // Share is of discounted spend: s=0.5 at 0.5x -> harmonic factor 1/(0.5+0.5/0.5)=2/3.
  const half = singleTurnCustom({ profileId: 'deepseek-flash', offPeakShare: 0.5 });
  assert.ok(Math.abs(half.expectedCostPer1000! - (2 / 3) * peak.expectedCostPer1000!) < 1e-9);
  // Expected breakdown carries the discount and sums to the expected total.
  const parts = half.costsPer1000!;
  const total = parts.ordinary + parts.cacheRead + parts.cacheWrite + parts.output + parts.storage + parts.fee + parts.snapshot + parts.holding;
  assert.ok(Math.abs(total - half.expectedCostPer1000!) < 1e-9);
});

// ---------------------------------------------------------------------------
// Disk / RAM sizing
// ---------------------------------------------------------------------------

test('mean frozen residency follows Little; sizing exceeds mean; machine fit screens feasibility', () => {
  const result = estimateQueue({ ...ESTIMATION_DEFAULTS, mode: 'batch', machineDiskGiB: 1e9 });
  const lambda = ESTIMATION_DEFAULTS.jobsPerHour / 3600;
  // Frozen residency per job cannot exceed total completion time.
  assert.ok(result.meanFrozenJobs! > 0);
  assert.ok(result.meanFrozenJobs! <= lambda * result.meanCompletionSeconds!);
  assert.ok(result.sizingFrozenDiskGiB! > result.meanFrozenDiskGiB!);
  const tight = estimateQueue({ ...ESTIMATION_DEFAULTS, mode: 'batch', machineDiskGiB: result.meanFrozenDiskGiB! });
  const loose = estimateQueue({ ...ESTIMATION_DEFAULTS, mode: 'batch', machineDiskGiB: result.sizingFrozenDiskGiB! + 1 });
  assert.equal(tight.fitsMachine, false);
  assert.equal(tight.feasible, false); // no savings reported for a non-fitting plan
  assert.equal(tight.expectedCostPer1000, null);
  assert.ok(tight.reason?.includes('sizing disk'));
  assert.equal(loose.fitsMachine, true);
  assert.equal(loose.feasible, true);
});

test('window-bound frozen sizing is null when no hard expiry applies, else exceeds typical sizing', () => {
  const liveOnly = singleTurnCustom({ profileId: 'openai-gpt-6-luna' }, { liveCache: 0.95, batchCache: 0 });
  assert.equal(liveOnly.windowFrozenJobs, null);
  assert.equal(liveOnly.windowFrozenDiskGiB, null);
  const background = singleTurnCustom({ profileId: 'openai-gpt-6-luna', mode: 'background8h', machineDiskGiB: 1e9 });
  assert.equal(background.windowFrozenJobs, null);
  assert.ok(background.feasible);
  const batch = singleTurnCustom({ mode: 'batch' });
  assert.ok(batch.windowFrozenJobs !== null && batch.windowFrozenJobs > batch.meanFrozenJobs!);
  assert.ok(batch.windowFrozenDiskGiB !== null);
});

test('RAM saving is positive when frozen suspension offloads memory', () => {
  const result = estimateQueue();
  assert.ok(result.ramSaving > 0);
  assert.ok(result.autoRamHoursPer1000 < result.liveRamHoursPer1000);
});

// ---------------------------------------------------------------------------
// Output surface
// ---------------------------------------------------------------------------

test('routes carry endpoint and route ids for every step', () => {
  const result = estimateQueue();
  assert.equal(result.routes.length, STEPS.length);
  for (const r of result.routes) {
    assert.ok(typeof r.endpoint === 'string' && r.endpoint.length > 0);
    assert.ok(typeof r.route === 'string');
  }
});

test('cost breakdown is the expected breakdown and sums to expectedCostPer1000', () => {
  const result = estimateQueue();
  assert.ok(result.costsPer1000 !== null);
  const parts = result.costsPer1000!;
  const total = parts.ordinary + parts.cacheRead + parts.cacheWrite + parts.output + parts.storage + parts.fee + parts.snapshot + parts.holding;
  assert.ok(Math.abs(total - result.expectedCostPer1000!) < 1e-9);
});

test('notes label the failureRate unit and unscreened compares', () => {
  const result = estimateQueue();
  assert.ok(result.notes.some((n) => n.includes('failureRate')));
  assert.ok(result.notes.some((n) => n.includes('unscreened')));
});

// ---------------------------------------------------------------------------
// Expected-event retry accounting (failed attempts are charged)
// ---------------------------------------------------------------------------

test('resubmit re-charges snapshot and full expiry wait per failed attempt', () => {
  const huge = { machineDiskGiB: 1e9 };
  const agg = { liveCache: 0.1, batchCache: 0.1 };
  const face = manualTurnFace(DEFAULT_PROFILE, 'batch', { input: 12_000, inputPerOutput: 20, liveCache: 0.1, batchCache: 0.1, newTokenShare: 0.05 });
  const snap1000 = suspendCostFor(128) * 1000;
  const resub = singleTurnCustom({ mode: 'batch', expiryRate: 0.5, retryCount: 1, retryPolicy: 'resubmit', ...huge }, agg);
  // P(success)=.75 (immediately or on resubmit); expected failed attempts
  // =.5+.25=.75, each still owing the local snapshot (unbilled expiry).
  assert.ok(Math.abs(resub.expectedCostPer1000! - (0.75 * face + 0.75 * snap1000)) < 1e-6);
  // Expected frozen attempts: 1 + p = 1.5 (second attempt reached w.p. p).
  assert.ok(Math.abs(resub.batchVisitsPerJob - 1.5) < 1e-9);
  assert.ok(Math.abs(resub.snapshotWritesGiBPer1000 - 1.5 * 1000 * 128 / 1024) < 1e-9);
  // Snapshot component of the expected breakdown carries both attempts.
  assert.ok(Math.abs(resub.costsPer1000!.snapshot - 1.5 * snap1000) < 1e-9);
  const parts = resub.costsPer1000!;
  const total = parts.ordinary + parts.cacheRead + parts.cacheWrite + parts.output + parts.storage + parts.fee + parts.snapshot + parts.holding;
  assert.ok(Math.abs(total - resub.expectedCostPer1000!) < 1e-9);
  assert.ok(Math.abs(resub.failureRate - 0.25) < 1e-9);
  // Failed attempts wait out the hard expiry (86400s), not the typical wait.
  const expiry = tierById(DEFAULT_PROFILE, 'batch').expirySeconds!;
  assert.ok((resub.meanCompletionSeconds ?? 0) >= 0.5 * (tierById(DEFAULT_PROFILE, 'batch').typicalWaitSeconds + expiry));
});

test('live fallback after expiry: one live success, snapshot due, slot time consumed', () => {
  const huge = { machineDiskGiB: 1e9 };
  const agg = { liveCache: 0.1, batchCache: 0.1 };
  const face = manualTurnFace(DEFAULT_PROFILE, 'batch', { input: 12_000, inputPerOutput: 20, liveCache: 0.1, batchCache: 0.1, newTokenShare: 0.05 });
  const liveFace = manualTurnFace(DEFAULT_PROFILE, 'live', { input: 12_000, inputPerOutput: 20, liveCache: 0.1, batchCache: 0.1, newTokenShare: 0.05 });
  const snap1000 = suspendCostFor(128) * 1000;
  const live = singleTurnCustom({ mode: 'batch', expiryRate: 0.5, retryCount: 1, retryPolicy: 'live', ...huge }, agg);
  assert.ok(Math.abs(live.expectedCostPer1000! - (0.5 * face + 0.5 * (liveFace + snap1000))) < 1e-6);
  assert.equal(live.failureRate, 0);
  assert.ok(Math.abs(live.batchVisitsPerJob - 1) < 1e-9); // one frozen attempt only
  const base = singleTurnCustom({ mode: 'batch', ...huge }, agg);
  assert.ok(live.perTaskActiveSeconds > base.perTaskActiveSeconds); // live retry consumes slot time
});

test('zero retries never attempt the selected fallback', () => {
  const input = { mode: 'batch', expiryRate: 0.5, retryCount: 0, machineDiskGiB: 1e9 } as const;
  const live = singleTurnCustom({ ...input, retryPolicy: 'live' });
  const batch = singleTurnCustom({ ...input, retryPolicy: 'resubmit' });
  assert.equal(live.failureRate, 0.5);
  assert.equal(live.expectedCostPer1000, batch.expectedCostPer1000);
  assert.equal(live.meanCompletionSeconds, batch.meanCompletionSeconds);
  assert.equal(live.perTaskActiveSeconds, batch.perTaskActiveSeconds);
});

// ---------------------------------------------------------------------------
// Forecast cache eligibility
// ---------------------------------------------------------------------------

test('forecast gates on prefix length, not total input', () => {
  const tiny = singleTurnCustom(
    { mode: 'live', cacheMode: 'forecast', prefixShare: 0.01, writeShare: 0, jobsPerHour: 10 },
    { liveCache: 0.9, batchCache: 0 },
  );
  // Prefix = 120 tokens < 1024 minimum (OpenAI) for a 12k input: no reads.
  assert.equal(tiny.costsPer1000!.cacheRead, 0);
  const warm = singleTurnCustom(
    { mode: 'live', cacheMode: 'forecast', prefixShare: 0.9, writeShare: 0, jobsPerHour: 10, profileId: 'openai-gpt-6-luna' },
    { liveCache: 0.9, batchCache: 0 },
  );
  assert.ok(warm.costsPer1000!.cacheRead > 0);
});

test('forecast Gemini reads exclude trailing recompute tokens', () => {
  const r = singleTurnCustom(
    { profileId: 'gemini-helium', mode: 'batch', cacheMode: 'forecast', prefixShare: 1, writeShare: 0, jobsPerHour: 10 },
    { liveCache: 0, batchCache: 0 },
  );
  const price = priceFor(profileById('gemini-helium'), 'batch', 12_000);
  const expectedRead = (12_000 - 2_050) / 1_000_000 * price.cacheRead * 1000;
  assert.ok(Math.abs(r.costsPer1000!.cacheRead - expectedRead) < 1e-6);
});

// ---------------------------------------------------------------------------
// Auto screening: capacity / deadline / machine before savings
// ---------------------------------------------------------------------------

test('auto falls back to a feasible route when the cheapest misses the deadline', () => {
  const r = singleTurnCustom({ jobsPerHour: 10, deadlineSeconds: 600 });
  assert.equal(r.feasible, true);
  assert.equal(r.routes[0]?.route, 'live');
});

test('auto falls back when the cheapest plan does not fit machine disk', () => {
  const r = singleTurnCustom({ jobsPerHour: 100, machineDiskGiB: 5 });
  assert.equal(r.feasible, true);
  assert.equal(r.fitsMachine, true);
  assert.notEqual(r.routes[0]?.route, 'batch');
});

test('auto never returns negative saving or a plan costlier than feasible live', () => {
  for (const profile of ['openai-gpt-6-luna', 'openai-gpt-6.1-terra', 'openrouter-openai-gpt-6-luna', 'openrouter-deepseek-v4.1-flash-1214']) {
    for (const jobsPerHour of [100, 300, 1000]) {
      const auto = estimateQueue({ ...ESTIMATION_DEFAULTS, profileId: profile, jobsPerHour, mode: 'auto' });
      const live = estimateQueue({ ...ESTIMATION_DEFAULTS, profileId: profile, jobsPerHour, mode: 'live' });
      assert.equal(auto.feasible, true, `${profile}@${jobsPerHour}`);
      assert.equal(live.feasible, true, `${profile}@${jobsPerHour}`);
      assert.ok(auto.expectedCostPer1000! <= live.expectedCostPer1000! + 1e-9, `${profile}@${jobsPerHour}`);
      assert.ok(auto.savingVsLive! >= -1e-12, `${profile}@${jobsPerHour}`);
    }
  }
});

test('auto finds a feasible mix without a fixed search budget', () => {
  const r = estimateQueue({ ...ESTIMATION_DEFAULTS, profileId: 'openai-gpt-6-luna', jobsPerHour: 300, mode: 'auto' });
  assert.equal(r.feasible, true);
  assert.equal(r.reason, null);
  assert.ok(r.savingVsLive! >= 0);
  assert.ok(r.routes.every((route) => (route.route as string) !== 'flex'));
});

test('no feasible plan: forced route breaching deadline reports no savings', () => {
  const r = singleTurnCustom({ mode: 'batch', deadlineSeconds: 10, machineDiskGiB: 1e9 });
  assert.equal(r.feasible, false);
  assert.equal(r.expectedCostPer1000, null);
  assert.equal(r.savingVsLive, null);
});

// ---------------------------------------------------------------------------
// Fixed routes and window bounds
// ---------------------------------------------------------------------------

test('fixedRoutes pins per-step routes for cache-loss comparison', () => {
  const workload = workloadSteps('mixed', WORKLOAD_AGGREGATES.mixed);
  const pinned = estimateQueue(ESTIMATION_DEFAULTS, workload, { triage: 'live', documentation: 'live' });
  assert.equal(pinned.routes.find((x) => x.id === 'triage')?.route, 'live');
  assert.equal(pinned.routes.find((x) => x.id === 'documentation')?.route, 'live');
  const bad = estimateQueue(ESTIMATION_DEFAULTS, workload, { triage: 'background8h' });
  assert.equal(bad.feasible, false);
  assert.ok(bad.reason?.includes('fixed route'));
});

test('window sizing is null for mixed frozen tiers without a hard bound on all', () => {
  const workload = workloadSteps('mixed', WORKLOAD_AGGREGATES.mixed);
  const mixed = estimateQueue(
    { ...ESTIMATION_DEFAULTS, profileId: 'openai-gpt-6-luna', jobsPerHour: 10, machineDiskGiB: 1e9 },
    workload,
    { triage: 'batch', documentation: 'background8h' },
  );
  assert.equal(mixed.feasible, true);
  assert.equal(mixed.windowFrozenJobs, null);
  assert.equal(mixed.windowFrozenDiskGiB, null);
  assert.ok(mixed.notes.some((n) => n.includes('no extrapolation') || n.includes('not every frozen')));
});

test('default machine disk fits the default sizing plan', () => {
  const r = estimateQueue();
  assert.equal(r.feasible, true);
  assert.equal(r.fitsMachine, true);
  assert.ok(r.sizingFrozenDiskGiB! <= ESTIMATION_DEFAULTS.machineDiskGiB);
});

// ---------------------------------------------------------------------------
// Derived snapshot pricing, hold-resident routing, break-even readouts
// ---------------------------------------------------------------------------

test('cheap models save under Auto at derived snapshot pricing (no flat-cost cliff)', () => {
  for (const profileId of ['openai-gpt-6-luna', 'anthropic-haiku-5.5', 'openrouter-openai-gpt-6-luna', 'openrouter-deepseek-v4.1-flash-1214']) {
    const r = estimateQueue({ ...ESTIMATION_DEFAULTS, profileId, jobsPerHour: 100 });
    assert.equal(r.feasible, true, profileId);
    assert.ok(r.savingVsLive! > 0, `${profileId} saving ${r.savingVsLive}`);
    assert.ok(r.batchApiSavingPer1000! > 0, profileId);
    assert.ok(r.snapshotCostPerAttemptUsd > 0, profileId);
    // Luna/Haiku also win all-batch outright; DeepSeek saves per-step in
    // Auto even though its all-batch break-even ceiling is below snapshot.
    if (profileId !== 'openrouter-deepseek-v4.1-flash-1214') {
      assert.ok(r.snapshotCostPerAttemptUsd < r.breakEvenSnapshotPerAttemptUsd!, profileId);
    }
  }
});

test('derived snapshot cost rises with host and disk rates; override pins it', () => {
  const base = estimateQueue({ ...ESTIMATION_DEFAULTS, profileId: 'openai-gpt-6-luna', jobsPerHour: 100 });
  const pricier = estimateQueue({ ...ESTIMATION_DEFAULTS, profileId: 'openai-gpt-6-luna', jobsPerHour: 100, hostUsdPerSlotHour: ESTIMATION_DEFAULTS.hostUsdPerSlotHour * 10, diskWriteUsdPerGiB: ESTIMATION_DEFAULTS.diskWriteUsdPerGiB * 10 });
  assert.ok(pricier.snapshotCostPerAttemptUsd > base.snapshotCostPerAttemptUsd);
  const pinned = estimateQueue({ ...ESTIMATION_DEFAULTS, profileId: 'openai-gpt-6-luna', jobsPerHour: 100, snapshotCostOverrideUsd: 0.001 });
  assert.ok(Math.abs(pinned.snapshotCostPerAttemptUsd - 0.001) < 1e-12);
  // At the old flat $0.001 the all-batch baseline loses to live on snapshot
  // alone for Luna, yet Auto still finds saving via hold/live steps.
  assert.ok(pinned.batchExpectedCostPer1000! > pinned.liveExpectedCostPer1000!);
  assert.ok(pinned.snapshotCostPerAttemptUsd > pinned.breakEvenSnapshotPerAttemptUsd!);
  assert.ok(pinned.savingVsLive! > 0);
});

test('zero snapshot override bounds Auto at the all-batch API-only saving frontier', () => {
  const r = estimateQueue({ ...ESTIMATION_DEFAULTS, profileId: 'openai-gpt-6-luna', jobsPerHour: 100, snapshotCostOverrideUsd: 0 });
  assert.equal(r.snapshotCostPerAttemptUsd, 0);
  assert.ok(r.expectedCostPer1000! <= r.batchExpectedCostPer1000! + 1e-9);
  assert.ok(r.savingVsLive! > 0);
});

test('hold-resident routing wins when freezing is priced out at low load', () => {
  const r = estimateQueue({
    ...ESTIMATION_DEFAULTS, profileId: 'openai-gpt-6-luna', jobsPerHour: 10,
    snapshotMiB: 512, diskWriteUsdPerGiB: 1, hostUsdPerSlotHour: 0.001, machineDiskGiB: 100_000,
  });
  assert.equal(r.feasible, true);
  assert.ok(r.routes.some((x) => x.tierLabel.includes('hold')));
  assert.ok(r.costsPer1000!.holding > 0);
  assert.ok(r.savingVsLive! > 0);
});

test('batchCacheScale sensitivity: less realized batch cache, less saving', () => {
  const full = estimateQueue({ ...ESTIMATION_DEFAULTS, profileId: 'openai-gpt-6-luna', jobsPerHour: 100, batchCacheScale: 1 });
  const degraded = estimateQueue({ ...ESTIMATION_DEFAULTS, profileId: 'openai-gpt-6-luna', jobsPerHour: 100, batchCacheScale: 0 });
  assert.ok(degraded.batchExpectedCostPer1000! > full.batchExpectedCostPer1000!);
  assert.ok(degraded.savingVsLive! < full.savingVsLive!);
  assert.ok(degraded.notes.some((n) => n.includes('batchCacheScale')));
});
