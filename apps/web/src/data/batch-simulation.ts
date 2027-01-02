import { DEFAULT_PROFILE, priceFor, tierById, type Route } from './batch-catalog.ts';
import { ESTIMATION_DEFAULTS, WORKLOAD_AGGREGATES, estimateQueue, workloadSteps } from './batch-estimation.ts';
import { SIMULATION, STEPS, WORKLOADS } from './batch-workloads.ts';

type Projection = ReturnType<typeof estimateQueue>;

/* Illustrative operator policy, not an estimator output: cold/long steps are
   declared Batch, cache-warm review/repair steps stay Live. Edit this map to
   declare a different policy; never derive it from a cheapest-tier search. */
export const OPERATOR_WORKLOAD_ROUTES: Readonly<Record<string, Route>> = {
  triage: 'batch',
  documentation: 'batch',
  'code-review': 'live',
  'generate-tests': 'batch',
  'repair-tests': 'live',
  'analyze-migration': 'batch',
  'implement-migration': 'batch',
  'repair-migration': 'live',
};

export const PUBLISHED_BATCH = tierById(DEFAULT_PROFILE, 'batch');
export const PRICES = { live: priceFor(DEFAULT_PROFILE, 'live'), batch: priceFor(DEFAULT_PROFILE, 'batch') };
export const PUBLISHED_MIX = estimateQueue({ ...ESTIMATION_DEFAULTS, mode: 'live' }, undefined, OPERATOR_WORKLOAD_ROUTES);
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
    policy: expectedCostPer1000 * scale,
    savingVsLive: 1 - expectedCostPer1000 / liveExpectedCostPer1000,
    batchSavingVsLive: 1 - batchExpectedCostPer1000 / liveExpectedCostPer1000,
  };
}

export const COST_TOTALS = comparison(PUBLISHED_MIX, PUBLISHED_RUNS);
export const WORKLOAD_RESULTS = WORKLOADS.map((workload) => {
  const steps = workloadSteps(workload.id, WORKLOAD_AGGREGATES[workload.id]);
  const input = { ...ESTIMATION_DEFAULTS, jobsPerHour: ESTIMATION_DEFAULTS.jobsPerHour / WORKLOADS.length };
  return { ...workload, ...comparison(estimateQueue(input, steps, OPERATOR_WORKLOAD_ROUTES), SIMULATION.tasksPerWorkload) };
});

const mixed = workloadSteps('mixed', WORKLOAD_AGGREGATES.mixed);
export const COLD_REPAIR_SHARE = 0.5;
const repairIds = new Set(['repair-tests', 'repair-migration']);
const coldMix = { ...mixed, steps: mixed.steps.map((step) => repairIds.has(step.id) ? { ...step, liveCache: COLD_REPAIR_SHARE } : step) };
// Both columns use the same cold reads. Keep the declared routes to isolate cache loss.
export const COLD_COMPARISON = comparison(estimateQueue({ ...ESTIMATION_DEFAULTS, mode: 'live' }, coldMix, OPERATOR_WORKLOAD_ROUTES), PUBLISHED_RUNS);

const assertOperatorRoutesCoverSteps = (): void => {
  for (const step of STEPS) {
    if (!(step.id in OPERATOR_WORKLOAD_ROUTES)) throw new Error(`Operator workload routes missing step: ${step.id}`);
  }
};
assertOperatorRoutesCoverSteps();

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
