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
  WIRE_BENCHMARK_ROWS, WIRE_SLICE_ORDER, WIRE_KAPPA_SENSITIVITY_OPENAI_3H, benchmarkRow, meanSavingsPct, kappa0OpenAi3hMean,
  meanWarmingPct,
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
    missProbAtLife: result.missProbAtLife, terminalProb: result.terminalProb, terminalProbAt: result.terminalProbAt,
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
  assert.equal(meanSavingsPct('b600', 'openai-gpt-6.3-astra', 'wire-gap').toFixed(2), '51.48');
  assert.equal(meanSavingsPct('b600', 'openai-gpt-6.3-astra', 'wire-gap', 'test').toFixed(2), '51.23');
  assert.equal(meanSavingsPct('3h', 'openai-gpt-6.3-astra', 'wire-gap').toFixed(2), '5.03');
  assert.equal(meanSavingsPct('3h', 'openai-gpt-6.3-astra', 'wire-gap', 'test').toFixed(2), '3.80');
  assert.equal(meanSavingsPct('3h', 'openai-gpt-6.3-astra', 'batch-default').toFixed(2), '-441.80');
  assert.equal(meanSavingsPct('3h', 'openai-gpt-6.3-astra', 'batch-default', 'test').toFixed(2), '-461.74');
  assert.equal(kappa0OpenAi3hMean('all').toFixed(2), '2.78');
  const localPi = benchmarkRow('3h', 'pi-local', 'openai-gpt-6.3-astra').wireGap;
  assert.equal(localPi.savingsAllPct.toFixed(2), '1.90');
  assert.equal(localPi.savingsTestPct.toFixed(2), '1.67');
  const sens = WIRE_KAPPA_SENSITIVITY_OPENAI_3H;
  assert.ok(Math.abs(sens[0]!.savingsAllPct - kappa0OpenAi3hMean('all')) < 1e-6);
  assert.ok(Math.abs(sens[1]!.savingsAllPct - meanSavingsPct('3h', 'openai-gpt-6.3-astra', 'wire-gap')) < 1e-6);
  assert.ok(sens[1]!.trainSavingsPct > sens[0]!.trainSavingsPct && sens[1]!.trainSavingsPct > sens[2]!.trainSavingsPct, 'shipped kappa beats k=0 and k=0.3 on train-only OpenAI 3h');
  assert.ok(Math.abs(meanWarmingPct('pi15-b600', 'base', 'all') - meanSavingsPct('b600', 'anthropic-sonnet-5.6', 'wire-gap')) < 0.01, 'warming base arm matches main Anthropic b600 mean');
  assert.ok(meanWarmingPct('pi15-b600', 'warm', 'all') > meanWarmingPct('pi15-b600', 'base', 'all'), 'opt-in pi15 warming net improves measured Anthropic b600 mean');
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

test('cold start drops kappa and margin, uses trigger-marginal survival, and warm cache restores hysteresis', () => {
  const { profile, state, settings } = warmLiveState('openai-gpt-6.3-astra', 600);
  const coldTurn = turnAt(1_000_000, 12, 'tool');
  const cold = evaluateWireDecision({
    profile, state: createCacheState(), t: coldTurn, prevT: null, submittedMs: 1_000_000,
    durMsEst: 12_000, outEst: 600, priorIdleGapSec: 0, pastIdleGapsSec: [], model: MODEL, settings,
    kappa: 0.4, margin: 0.05,
  });
  assert.equal(cold.kappa, 0);
  assert.equal(cold.margin, 0);
  assert.equal(cold.poolSwitchCostUsd(0, 1), 0);
  assert.equal(cold.gateOpened, false);
  assert.equal(cold.chosenSubIndex, cold.rawBestSubIndex);
  assert.ok(Math.abs(cold.missProbAtLife(120) - MODEL.lookupTriggerSurvival('tool', 120)) < 1e-12);

  const warmT = turnAt(600_000, 15);
  const warm = evaluateWireDecision({
    profile, state: cloneCacheState(state), t: warmT, prevT: null, submittedMs: 600_000, durMsEst: 15_000, outEst: 600,
    priorIdleGapSec: 600, pastIdleGapsSec: Array(8).fill(900), model: MODEL, settings, kappa: 0.4, margin: 0.05,
  });
  assert.equal(warm.kappa, 0.4);
  assert.equal(warm.margin, 0.05);
  assert.notEqual(warm.missProbAtLife(120), cold.missProbAtLife(120), 'warm band-conditioned survival differs from cold marginal');
});

test('pool lease life and cold start never read another lineage entries in a shared pool', () => {
  const profile = profileById('openai-gpt-6.3-astra');
  const settings = { ...DEFAULT_WIRE_EVAL_SETTINGS, tierWaitSeconds: { batch: 600 } };
  const s = createCacheState();
  const bTurn: WireReplayTurn = { ...turnAt(0, 12), session: 'sB', lineageId: 'sB' };
  const longWrite = [...profile.tiers.find((t) => t.id === 'live')!.cache.writes].sort((a, b) => b.ttlSeconds - a.ttlSeconds)[0]!;
  evalWireTurn(s, profile, 'live', bTurn, null, 0, { writeId: longWrite.id }, settings);

  const aTurn: WireReplayTurn = { ...turnAt(60_000, 12), session: 'sA', lineageId: 'sA' };
  const forA = evaluateWireDecision({
    profile, state: s, t: aTurn, prevT: null, submittedMs: 60_000, durMsEst: 12_000, outEst: 600,
    priorIdleGapSec: 48, pastIdleGapsSec: [50, 60, 55], model: MODEL, settings, kappa: 0.2, margin: 0.02,
  });
  assert.equal(forA.kappa, 0, 'session A is cold in its own namespace even though session B has a 12h live entry');
  const sharedPool = forA.poolTopology.indexOf.get('shared')!;
  const nonSharedCand = forA.evals.find((_, i) => forA.candidates[i]!.route !== 'live')!;
  assert.equal(nonSharedCand.poolLivesAfterSec[sharedPool], 0, 'batch candidate rollout pool life excludes session B live entry');

  const forB = evaluateWireDecision({
    profile, state: s, t: bTurn, prevT: bTurn, submittedMs: 60_000, durMsEst: 12_000, outEst: 600,
    priorIdleGapSec: 48, pastIdleGapsSec: [50, 60, 55], model: MODEL, settings, kappa: 0.2, margin: 0.02,
  });
  assert.equal(forB.kappa, 0.2, 'session B itself sees warm cache and keeps kappa hysteresis');
});

test('cold-start lab preset starts on empty cache with zero effective kappa and margin', () => {
  const preset = LAB_PRESETS.find((p) => p.id === 'cold-start')!;
  const r = runWireLab({ ...DEFAULT_LAB_INPUTS, ...preset.patch, presetId: preset.id });
  assert.equal(r.decision.kappa, 0);
  assert.equal(r.decision.margin, 0);
  assert.equal(r.gate.kappa, 0);
  assert.equal(r.gate.hopSwitchChargeUsd, 0);
  assert.equal(r.gate.marginUsd, 0);
  assert.equal(r.poolRows.filter((p) => p.isIncumbent).length, 1);
});

test('rollout feature progression keeps current miss lookup and cache state pure on warm decisions', () => {
  const profile = profileById('openai-gpt-6.3-astra');
  const { state, settings } = warmLiveState(profile.id, 300);
  const before = JSON.stringify([...state.entries()]);
  const t = turnAt(60_000, 12);
  const run = () => evaluateWireDecision({
    profile, state, t, prevT: turnAt(0, 12), submittedMs: 60_000, durMsEst: 12_000, outEst: 600,
    priorIdleGapSec: 2_400, pastIdleGapsSec: [2_000, 2_200, 2_100], model: MODEL, settings,
  });
  const a = run();
  const b = run();
  assert.deepEqual(a.scores, b.scores);
  assert.ok(a.scores.length > 0 && a.scores.every(Number.isFinite));
  assert.equal(a.missProbAtLife(60), MODEL.lookupMissProb(a.features, 60), 'exposed miss lookup stays at current observed features');
  assert.equal(JSON.stringify([...state.entries()]), before, 'evaluateWireDecision never mutates caller cache state');
});
