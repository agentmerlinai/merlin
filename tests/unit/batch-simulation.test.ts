import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PROFILE, priceFor } from '../../apps/web/src/data/batch-catalog.ts';
import { estimateQueue } from '../../apps/web/src/data/batch-estimation.ts';
import {
  BREAK_EVEN, COLD_COMPARISON, COST_TOTALS, PUBLISHED_RUNS, WORKLOAD_RESULTS, breakEvenBatchCache,
} from '../../apps/web/src/data/batch-simulation.ts';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

for (const [column, field] of [
  ['liveOnly', 'liveExpectedCostPer1000'], ['batchOnly', 'batchExpectedCostPer1000'], ['automatic', 'expectedCostPer1000'],
] as const) {
  test(`published ${column} cost reconciles the workload rows and default calculator`, () => {
    const per1000 = estimateQueue()[field];
    assert.notEqual(per1000, null);
    near(COST_TOTALS[column], Number(per1000) * PUBLISHED_RUNS / 1000);
    near(COST_TOTALS[column], WORKLOAD_RESULTS.reduce((total, row) => total + row[column], 0));
  });
}

test('cold comparison uses a cold live baseline, with the same Batch expected cost', () => {
  assert.ok(COLD_COMPARISON.liveOnly > COST_TOTALS.liveOnly);
  assert.ok(COLD_COMPARISON.automatic > COST_TOTALS.automatic);
  near(COLD_COMPARISON.batchOnly, COST_TOTALS.batchOnly);
  near(COLD_COMPARISON.savingVsLive, 1 - COLD_COMPARISON.automatic / COLD_COMPARISON.liveOnly);
});

test('the token-only threshold equates posted Live and Batch token charges', () => {
  const { inputTokens, outputTokens, liveCache } = BREAK_EVEN.example;
  const charge = (mode: 'live' | 'batch', readShare: number) => {
    const rate = priceFor(DEFAULT_PROFILE, mode, inputTokens);
    return inputTokens * ((1 - readShare) * rate.input + readShare * rate.cacheRead) + outputTokens * rate.output;
  };
  near(charge('live', liveCache), charge('batch', breakEvenBatchCache()));
});
