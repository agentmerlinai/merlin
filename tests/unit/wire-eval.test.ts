/* External contracts of the shared browser-safe wire-gap decision evaluator,
   benchmark result reductions, and deterministic lab model. Tests exercise
   real priceStatefulTurn cache transitions and the bundled prior — no mocks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createCacheState, cloneCacheState } from '../../apps/web/src/data/batch-estimation.ts';
import { profileById } from '../../apps/web/src/data/batch-catalog.ts';
import {
  DEFAULT_WIRE_MIN_MARGIN, WIRE_POOL_SWITCH_KAPPA, chooseWireAction, wireGapModelFromData,
  type WireGapModelData,
} from '../../apps/web/src/data/wire-router.ts';
import {
  DEFAULT_WIRE_EVAL_SETTINGS, evalWireTurn, evaluateWireDecision,
  type WireReplayTurn,
} from '../../apps/web/src/data/wire-eval.ts';
import {
  WIRE_BENCHMARK_ROWS, WIRE_SLICE_ORDER, benchmarkRow, meanSavingsPct, legacyKappa0OpenAi3hMean,
} from '../../apps/web/src/pages/runtime-routing/wire-gap-benchmarks.ts';
import { DEFAULT_LAB_INPUTS, LAB_PRESETS, runWireLab } from '../../apps/web/src/pages/runtime-routing/wire-gap-lab-model.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const priorData = JSON.parse(readFileSync(path.join(ROOT, 'apps/web/src/data/wire-gap-prior.json'), 'utf8')) as WireGapModelData;
const MODEL = wireGapModelFromData(priorData).model;

const turnAt = (startMs: number, durSec: number, trigger: 'tool' | 'user' = 'tool'): WireReplayTurn => ({
  session: 's1', lineageId: 's1', step: 1, startMs, endMs: startMs + durSec * 1000,
  tot: 80_000, out: 600, diagCached: 0, staticPrefixTokens: 16_000,
  mutation: null, mutationCause: null, stepTrigger: trigger,
  lcpTokensVsPrevSameSession: 78_000, harness: 'test',
});

const warmLiveState = (profileId: string, batchWaitSec: number) => {
  const profile = profileById(profileId);
  const state = createCacheState();
  const warmTurn = turnAt(0, 12);
  evalWireTurn(state, profile, 'live', warmTurn, null, 0, {});
  const submittedMs = 600_000; // 10 min later: pool partially aged, not empty of other pools
  return { profile, state, t: turnAt(submittedMs, 15), submittedMs, settings: { ...DEFAULT_WIRE_EVAL_SETTINGS, tierWaitSeconds: { batch: batchWaitSec } } };
};

test('wire-eval evaluateWireDecision prices on clones without mutating input state and agrees with public chooseWireAction', () => {
  const { profile, state, t, submittedMs, settings } = warmLiveState('openai-gpt-6.3-astra', 10_800);
  const before = JSON.stringify([...state.entries()].sort(([a], [b]) => a.localeCompare(b)));
  const result = evaluateWireDecision({
    profile, state, t, prevT: null, submittedMs, durMsEst: 15_000, outEst: 600,
    priorIdleGapSec: 600, pastIdleGapsSec: Array(8).fill(900),
    model: MODEL, settings, margin: DEFAULT_WIRE_MIN_MARGIN, kappa: WIRE_POOL_SWITCH_KAPPA,
  });
  const after = JSON.stringify([...state.entries()].sort(([a], [b]) => a.localeCompare(b)));
  assert.equal(after, before, 'evaluateWireDecision must never mutate caller cache state');

  assert.ok(result.allowedIndices.includes(result.chosenIndex));
  assert.equal(result.subEvals.length, result.allowedIndices.length);
  assert.equal(result.scores.length, result.allowedIndices.length);
  for (const s of result.scores) assert.ok(Number.isFinite(s));
  const directPick = chooseWireAction(result.subEvals, {
    missProbAtLife: result.missProbAtLife, terminalProb: result.terminalProb,
    poolSwitchCostUsd: result.poolSwitchCostUsd, incumbentPool: result.incumbentPool,
    baselineIndex: result.allowedIndices.indexOf(result.baselineIndex), margin: result.margin,
  });
  assert.equal(result.chosenSubIndex, directPick, 'shared evaluator picks identical action to public chooseWireAction');

  for (const i of result.allowedIndices) {
    const ev = result.evals[i]!;
    assert.equal(result.poolTopology.pools[ev.poolIndex], profile.tiers.find((x) => x.id === result.candidates[i]!.route)!.cachePool ?? 'shared');
    assert.ok(ev.poolLivesAfterSec.every((life) => Number.isFinite(life) && life >= 0));
  }
});

test('wire-eval session wait budget filters frozen candidates before rollout selection', () => {
  const { profile, state, t, submittedMs, settings } = warmLiveState('openai-gpt-6.3-astra', 10_800);
  const res = evaluateWireDecision({
    profile, state: cloneCacheState(state), t, prevT: null, submittedMs, durMsEst: 15_000, outEst: 600,
    priorIdleGapSec: 600, pastIdleGapsSec: Array(8).fill(900), model: MODEL, settings,
    sessionWaitBudgetSec: 600,
  });
  for (const i of res.allowedIndices) {
    const cand = res.candidates[i]!;
    const tier = profile.tiers.find((x) => x.id === cand.route)!;
    if (tier.freezeWhileWaiting) assert.ok(res.candEvals[i]!.priced.waitSeconds <= 600, `frozen candidate ${tier.id} exceeded budget cap`);
  }
  for (const i of res.candidates.map((_, idx) => idx)) {
    const tier = profile.tiers.find((t) => t.id === res.candidates[i]!.route)!;
    if (!res.allowedIndices.includes(i) && tier.freezeWhileWaiting) {
      assert.ok(res.candEvals[i]!.priced.waitSeconds > 600);
    }
  }
  assert.ok(res.allowedIndices.includes(res.chosenIndex));
});

test('wire-eval pool switch charge contract and monotone miss probability on physical pools', () => {
  const { profile, state, t, submittedMs, settings } = warmLiveState('openai-gpt-6.3-astra', 600);
  const res = evaluateWireDecision({
    profile, state, t, prevT: null, submittedMs, durMsEst: 15_000, outEst: 600,
    priorIdleGapSec: 600, pastIdleGapsSec: Array(8).fill(900), model: MODEL, settings, kappa: 0.5,
  });
  const pools = res.poolTopology.pools;
  assert.ok(pools.includes('openai-batch'), 'OpenAI batch pool is tracked as its own physical pool');
  for (let p = 0; p < pools.length; p += 1) {
    assert.equal(res.poolSwitchCostUsd(p, p), 0);
    assert.equal(res.poolSwitchCostUsd(p, (p + 1) % pools.length), 0.5 * res.recreatePremiumUsd);
  }
  assert.ok(res.missProbAtLife(0) === 1, 'zero remaining life always misses');
  assert.ok(res.missProbAtLife(60) >= res.missProbAtLife(600) - 1e-12, 'miss probability never rises with longer remaining life');
});

test('wire-gap benchmark module holds 24 verified LODO rows and reduces means to validated figures', () => {
  assert.equal(WIRE_BENCHMARK_ROWS.length, 24);
  assert.equal(WIRE_SLICE_ORDER.length, 4);
  for (const scenario of ['b600', '3h'] as const) {
    for (const profileId of ['openai-gpt-6.3-astra', 'anthropic-sonnet-5.6', 'gemini-carbon']) {
      for (const slice of WIRE_SLICE_ORDER) {
        const r = benchmarkRow(scenario, slice, profileId);
        assert.equal(r.profileId, profileId);
      }
    }
  }
  assert.equal(meanSavingsPct('b600', 'openai-gpt-6.3-astra', 'wire-gap').toFixed(2), '51.29');
  assert.equal(meanSavingsPct('b600', 'openai-gpt-6.3-astra', 'wire-gap', 'test').toFixed(2), '51.08');
  assert.equal(meanSavingsPct('3h', 'openai-gpt-6.3-astra', 'wire-gap').toFixed(2), '1.83');
  assert.equal(meanSavingsPct('3h', 'openai-gpt-6.3-astra', 'wire-gap', 'test').toFixed(2), '0.12');
  assert.equal(meanSavingsPct('3h', 'openai-gpt-6.3-astra', 'batch-default').toFixed(2), '-441.80');
  assert.equal(meanSavingsPct('3h', 'openai-gpt-6.3-astra', 'batch-default', 'test').toFixed(2), '-461.74');
  assert.equal(legacyKappa0OpenAi3hMean('all').toFixed(2), '-0.60');
  const localPi = benchmarkRow('3h', 'pi-local', 'openai-gpt-6.3-astra').wireGap;
  assert.equal(localPi.savingsAllPct.toFixed(2), '-8.38');
  assert.equal(localPi.savingsTestPct.toFixed(2), '-8.80');
});

test('lab model is deterministic, pure on inputs, and decomposes Q scores consistently across presets', () => {
  const a = runWireLab(DEFAULT_LAB_INPUTS);
  const b = runWireLab(DEFAULT_LAB_INPUTS);
  for (const key of ['scoreRows', 'poolRows', 'gate', 'trace', 'survival', 'labels'] as const) {
    assert.deepEqual(a[key], b[key], `repeated runWireLab calls must be deterministic in ${key}`);
  }
  for (const preset of LAB_PRESETS) {
    const inputs = { ...DEFAULT_LAB_INPUTS, ...preset.patch, presetId: preset.id };
    const r = runWireLab(inputs);
    assert.ok(r.decision.allowedIndices.includes(r.decision.chosenIndex));
    assert.equal(r.scoreRows.length, r.decision.allowedIndices.length);
    for (const row of r.scoreRows) {
      assert.ok(Number.isFinite(row.totalQUsd));
      assert.ok(Math.abs(row.costNowUsd + row.switchNowUsd + row.rolloutUsd - row.totalQUsd) < 1e-9, 'Q decomposition sums to totalQ');
    }
    assert.equal(r.trace.length, 2);
    assert.equal(r.trace[0]!.kappa, inputs.kappa === 0 ? WIRE_POOL_SWITCH_KAPPA : inputs.kappa);
    assert.equal(r.trace[1]!.kappa, 0);
    for (const run of r.trace) {
      assert.equal(run.rows.length, 6);
      assert.ok(Number.isFinite(run.totalCostUsd));
    }
    assert.equal(r.poolRows.filter((p) => p.isIncumbent).length, 1);
  }
});
