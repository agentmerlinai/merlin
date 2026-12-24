import { DEFAULT_PROFILE, priceFor, tierById } from './batch-catalog.ts';
import { ESTIMATION_DEFAULTS, WORKLOAD_AGGREGATES, estimateQueue, workloadSteps } from './batch-estimation.ts';
import { SIMULATION, WORKLOADS } from './batch-workloads.ts';

type Projection = ReturnType<typeof estimateQueue>;

export const PUBLISHED_BATCH = tierById(DEFAULT_PROFILE, 'batch');
export const PRICES = { live: priceFor(DEFAULT_PROFILE, 'live'), batch: priceFor(DEFAULT_PROFILE, 'batch') };
export const PUBLISHED_MIX = estimateQueue();
export const PUBLISHED_RUNS = WORKLOADS.length * SIMULATION.tasksPerWorkload;

function comparison(result: Projection, runs: number) {
  const { liveExpectedCostPer1000, batchExpectedCostPer1000, expectedCostPer1000 } = result;
  if (liveExpectedCostPer1000 === null || batchExpectedCostPer1000 === null || expectedCostPer1000 === null) {
    throw new Error(`Published batch example has no comparison: ${result.reason ?? 'missing Batch pricing'}`);
  }
  const scale = runs / 1000;
  return {
    liveOnly: liveExpectedCostPer1000 * scale,
    batchOnly: batchExpectedCostPer1000 * scale,
    automatic: expectedCostPer1000 * scale,
    savingVsLive: 1 - expectedCostPer1000 / liveExpectedCostPer1000,
    batchSavingVsLive: 1 - batchExpectedCostPer1000 / liveExpectedCostPer1000,
  };
}

const publishedRoutes = Object.fromEntries(PUBLISHED_MIX.routes.map(({ id, route }) => [id, route]));
export const COST_TOTALS = comparison(PUBLISHED_MIX, PUBLISHED_RUNS);
export const WORKLOAD_RESULTS = WORKLOADS.map((workload) => {
  const steps = workloadSteps(workload.id, WORKLOAD_AGGREGATES[workload.id]);
  const input = { ...ESTIMATION_DEFAULTS, jobsPerHour: ESTIMATION_DEFAULTS.jobsPerHour / WORKLOADS.length };
  return { ...workload, ...comparison(estimateQueue(input, steps, publishedRoutes), SIMULATION.tasksPerWorkload) };
});

const mixed = workloadSteps('mixed', WORKLOAD_AGGREGATES.mixed);
export const COLD_REPAIR_SHARE = 0.5;
const repairIds = new Set(['repair-tests', 'repair-migration']);
const coldMix = { ...mixed, steps: mixed.steps.map((step) => repairIds.has(step.id) ? { ...step, liveCache: COLD_REPAIR_SHARE } : step) };
// Both columns use the same cold reads. Keep the published routes to isolate cache loss.
export const COLD_COMPARISON = comparison(estimateQueue(ESTIMATION_DEFAULTS, coldMix, publishedRoutes), PUBLISHED_RUNS);

const liveDelta = PRICES.live.input - PRICES.live.cacheRead;
export const BREAK_EVEN = {
  intercept: (PRICES.live.input - PRICES.batch.input) / liveDelta,
  batchCache: (PRICES.batch.input - PRICES.batch.cacheRead) / liveDelta,
  output: (PRICES.live.output - PRICES.batch.output) / liveDelta,
  example: { inputTokens: 100_000, outputTokens: 2_000, liveCache: 0.9 },
};

export function breakEvenBatchCache(): number {
  const { inputTokens, outputTokens, liveCache } = BREAK_EVEN.example;
  return (liveCache - BREAK_EVEN.intercept - BREAK_EVEN.output * outputTokens / inputTokens) / BREAK_EVEN.batchCache;
}
