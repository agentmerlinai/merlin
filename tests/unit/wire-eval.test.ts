/* External contracts of the shared browser-safe wire-gap decision evaluator,
   benchmark result reductions, and deterministic lab model. Tests exercise
   real priceStatefulTurn cache transitions and the bundled prior — no mocks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createCacheState, cloneCacheState } from '../../apps/web/src/data/batch-estimation.ts';
import { PROVIDER_PROFILES, profileById } from '../../apps/web/src/data/batch-catalog.ts';
import {
  DEFAULT_WIRE_MIN_MARGIN, WIRE_POOL_SWITCH_KAPPA, chooseWireAction, isWireRoutable, wireGapModelFromData,
  type WireGapModelData,
} from '../../apps/web/src/data/wire-router.ts';
import {
  DEFAULT_WIRE_EVAL_SETTINGS, advanceWireClock, causalDurationMs, causalOutTokens, evalWireTurn, evaluateWireDecision,
  runWireConversation, wireArrivalMs, type WireReplayTurn,
} from '../../apps/web/src/data/wire-eval.ts';
import {
  WIRE_BENCHMARK_ROWS, WIRE_SLICE_ORDER, WIRE_KAPPA_SENSITIVITY_OPENAI_3H, benchmarkRow, meanSavingsPct, kappa0OpenAi3hMean,
  meanWarmingPct,
} from '../../apps/web/src/pages/runtime-routing/wire-gap-benchmarks.ts';
import {
  DEFAULT_PROFILE_BY_SLICE, DEFAULT_WIRE_CALCULATOR_INPUTS, WIRE_CONVERSATIONS, conversationById,
  inputsWithConversation, runWireCalculator, type WireCalculatorInputs,
} from '../../apps/web/src/pages/runtime-routing/wire-gap-calculator-model.ts';
import { WIRE_GAP_BEST, findBestWireGap } from '../../apps/web/src/pages/runtime-routing/wire-gap-best.ts';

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

test('wire calculator is deterministic and its totals match the shared conversation runner', () => {
  const inputs: WireCalculatorInputs = {
    ...DEFAULT_WIRE_CALCULATOR_INPUTS,
    settings: { ...DEFAULT_WIRE_CALCULATOR_INPUTS.settings, tierWaitSeconds: { batch: 600 } },
  };
  const a = runWireCalculator(inputs);
  const b = runWireCalculator(inputs);
  assert.deepEqual(a.result.rows, b.result.rows, 'repeated runs produce identical rows');
  assert.deepEqual(a.labels, b.labels, 'repeated runs produce identical candidate labels');
  assert.equal(a.result.totalCostUsd, b.result.totalCostUsd);
  assert.equal(a.result.liveDefaultCostUsd, b.result.liveDefaultCostUsd);
  assert.equal(a.result.waitSecTotal, b.result.waitSecTotal);

  const conversation = conversationById(inputs.conversationId);
  const direct = runWireConversation({
    profile: profileById(inputs.profileId), turns: conversation.turns, model: MODEL, settings: inputs.settings,
    kappa: inputs.kappa, margin: inputs.margin, sessionWaitBudgetSec: inputs.sessionWaitBudgetSec,
  });
  assert.deepEqual(a.result, direct, 'calculator totals and rows are the shared runner output');
});

test('wire calculator example conversations cover four slices with deterministic, sorted, zero-based traces', () => {
  const raw = JSON.parse(readFileSync(path.join(ROOT, 'apps/web/src/data/wire-gap-examples.json'), 'utf8')) as {
    schemaVersion: number;
    provenance: { sources: { id: string }[] };
    conversations: { id: string; sliceId: string; turns: WireReplayTurn[] }[];
  };
  assert.equal(raw.schemaVersion, 1);
  const sourceIds = raw.provenance.sources.map((s) => s.id).sort();
  assert.deepEqual(sourceIds, ['freeinference-16w', 'pi-local']);
  assert.equal(raw.conversations.length, 12);
  assert.equal(WIRE_CONVERSATIONS.length, 12);
  const perSlice = new Map<string, number>();
  for (const conversation of raw.conversations) {
    assert.match(conversation.id, /^example-(cc-fi16|codex-fi16|pi-fi16|pi-local)-\d+$/);
    perSlice.set(conversation.sliceId, (perSlice.get(conversation.sliceId) ?? 0) + 1);
    assert.ok(conversation.turns.length > 0, `${conversation.id} has turns`);
    assert.equal(conversation.turns[0]!.startMs, 0, `${conversation.id} starts at 0`);
    for (let i = 1; i < conversation.turns.length; i += 1) {
      assert.ok(conversation.turns[i]!.startMs >= conversation.turns[i - 1]!.startMs, `${conversation.id} turns sorted`);
    }
  }
  assert.deepEqual([...perSlice.keys()].sort(), ['cc-fi16', 'codex-fi16', 'pi-fi16', 'pi-local']);
  for (const count of perSlice.values()) assert.equal(count, 3);
});

test('wire routability is fact-based: a profile is routable iff it has a non-Live tier', () => {
  assert.equal(isWireRoutable(profileById('deepseek-flash')), false, 'direct DeepSeek Flash is Live-only');
  assert.equal(isWireRoutable(profileById('openrouter-glm-5.4')), false, 'OpenRouter GLM 5.4 is Live-only');
  assert.equal(isWireRoutable(profileById('openrouter-deepseek-v4.1-flash-1214')), true, 'OpenRouter DeepSeek Flash has a batch tier and stays routable');
  assert.equal(isWireRoutable(profileById('anthropic-sonnet-5.6')), true);
  const nonLive = new Set(['batch', 'background2h', 'background8h', 'flex']);
  for (const profile of PROVIDER_PROFILES) {
    assert.equal(isWireRoutable(profile), profile.tiers.some((tier) => nonLive.has(tier.id)), `${profile.id} routability must match its tiers`);
  }
  assert.deepEqual(
    PROVIDER_PROFILES.filter((profile) => !isWireRoutable(profile)).map((profile) => profile.id).sort(),
    ['deepseek-flash', 'openrouter-glm-5.4'],
    'only the two Live-only profiles are non-routable',
  );
});

test('wire calculator conversation switch aligns the slice-default profile without mutating prior inputs', () => {
  assert.deepEqual(DEFAULT_PROFILE_BY_SLICE, {
    'cc-fi16': 'anthropic-sonnet-5.6',
    'codex-fi16': 'openai-gpt-6.3-astra',
    'pi-fi16': 'anthropic-sonnet-5.6',
    'pi-local': 'anthropic-sonnet-5.6',
  });
  for (const slice of WIRE_SLICE_ORDER) {
    const conversation = WIRE_CONVERSATIONS.find((c) => c.sliceId === slice)!;
    const before = structuredClone(DEFAULT_WIRE_CALCULATOR_INPUTS);
    const next = inputsWithConversation(DEFAULT_WIRE_CALCULATOR_INPUTS, conversation.id);
    assert.equal(next.conversationId, conversation.id);
    assert.equal(next.profileId, DEFAULT_PROFILE_BY_SLICE[slice], `${slice} opens on its slice-default profile`);
    assert.deepEqual(next.settings, DEFAULT_WIRE_CALCULATOR_INPUTS.settings, 'conversation switch preserves settings');
    assert.equal(next.kappa, DEFAULT_WIRE_CALCULATOR_INPUTS.kappa);
    assert.equal(next.margin, DEFAULT_WIRE_CALCULATOR_INPUTS.margin);
    assert.equal(next.sessionWaitBudgetSec, DEFAULT_WIRE_CALCULATOR_INPUTS.sessionWaitBudgetSec);
    assert.deepEqual(DEFAULT_WIRE_CALCULATOR_INPUTS, before, 'inputsWithConversation must not mutate its input');
  }
  assert.equal(DEFAULT_WIRE_CALCULATOR_INPUTS.conversationId, WIRE_GAP_BEST.conversationId, 'calculator opens on the generated best preset');
  assert.equal(DEFAULT_WIRE_CALCULATOR_INPUTS.profileId, WIRE_GAP_BEST.profileId, 'opening preset profile comes from the generated best');
  assert.throws(() => inputsWithConversation(DEFAULT_WIRE_CALCULATOR_INPUTS, 'missing-conversation'), /unknown conversation/);
});

test('generated wire-gap best is the argmax native pairing and the calculator default replays it', () => {
  const storedOnDisk = JSON.parse(readFileSync(path.join(ROOT, 'apps/web/src/data/wire-gap-best.json'), 'utf8'));
  assert.deepEqual(storedOnDisk, WIRE_GAP_BEST, 'checked-in JSON is the imported best');
  assert.deepEqual(findBestWireGap(), storedOnDisk, 're-derivation matches the generated JSON; regenerate via npm run generate:wire-gap-best');
  /* Independent argmax over the public calculator surface: every native
     pairing (conversation on its slice-default profile) at shipped settings. */
  let winner = { id: '', pct: -Infinity, saved: -Infinity };
  for (const conversation of WIRE_CONVERSATIONS) {
    const { result } = runWireCalculator(inputsWithConversation(DEFAULT_WIRE_CALCULATOR_INPUTS, conversation.id));
    const saved = result.liveDefaultCostUsd - result.totalCostUsd;
    if (result.savingsVsLivePct > winner.pct || (result.savingsVsLivePct === winner.pct && saved > winner.saved)) {
      winner = { id: conversation.id, pct: result.savingsVsLivePct, saved };
    }
  }
  assert.equal(winner.id, WIRE_GAP_BEST.conversationId, 'stored best wins the native-pairing search');
  assert.equal(winner.pct, WIRE_GAP_BEST.savingsVsLivePct);
  const opening = runWireCalculator(DEFAULT_WIRE_CALCULATOR_INPUTS);
  assert.equal(opening.result.savingsVsLivePct, WIRE_GAP_BEST.savingsVsLivePct, 'opening preset replays at the stored saving');
  assert.equal(opening.result.liveDefaultCostUsd - opening.result.totalCostUsd, WIRE_GAP_BEST.savedUsd);
});

test('wire calculator cold-start first turn zeroes kappa and margin, and switching conversations changes totals', () => {
  const base = runWireCalculator(DEFAULT_WIRE_CALCULATOR_INPUTS);
  const first = base.result.rows[0]!;
  assert.equal(first.kappa, 0, 'observed: first turn starts cold with effective kappa 0');
  assert.equal(first.margin, 0, 'observed: first turn starts cold with effective margin 0');
  assert.equal(first.gateOpened, false);

  const other = WIRE_CONVERSATIONS.find((c) => c.id !== DEFAULT_WIRE_CALCULATOR_INPUTS.conversationId && c.turns.length > 30)!;
  const switched = runWireCalculator({ ...DEFAULT_WIRE_CALCULATOR_INPUTS, conversationId: other.id });
  assert.ok(switched.result.rows.length > 0);
  assert.notEqual(switched.result.totalCostUsd, base.result.totalCostUsd);
  assert.throws(() => runWireCalculator({ ...DEFAULT_WIRE_CALCULATOR_INPUTS, conversationId: 'missing-conversation' }));
  assert.throws(() => runWireCalculator({ ...DEFAULT_WIRE_CALCULATOR_INPUTS, profileId: 'missing-profile' }));
});

test('wire calculator batch wait knob changes decisions or totals on the default conversation', () => {
  const at = (seconds: number) => runWireCalculator({
    ...DEFAULT_WIRE_CALCULATOR_INPUTS,
    settings: { ...DEFAULT_WIRE_CALCULATOR_INPUTS.settings, tierWaitSeconds: { batch: seconds } },
  });
  const quick = at(600);
  const deferred = at(10_800);
  const routes = (r: ReturnType<typeof runWireCalculator>) => r.result.rows.map((row) => row.chosenLabelRoute).join(',');
  assert.ok(
    quick.result.totalCostUsd !== deferred.result.totalCostUsd || routes(quick) !== routes(deferred),
    'batch wait 10m vs 3h must move chosen routes or totals',
  );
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

test('wire replay primitives preserve arrival, gap-window, and causal-estimate semantics', () => {
  const first = turnAt(10_000, 12);
  const next = turnAt(25_000, 8);
  const clock = { readyMs: 30_000, gapsSec: [1, 2, 3, 4, 5, 6, 7, 8], poolIndex: 2 };
  assert.equal(wireArrivalMs(undefined, null, next), next.startMs);
  assert.equal(wireArrivalMs(clock, first, next), 33_000);
  assert.equal(wireArrivalMs(clock, first, turnAt(5_000, 8)), 30_000);
  const advanced = advanceWireClock(clock, 50_000, 45_000);
  assert.deepEqual(advanced, { readyMs: 50_000, gapsSec: [2, 3, 4, 5, 6, 7, 8, 15], poolIndex: 2 });
  assert.deepEqual(advanceWireClock(undefined, 50_000, 45_000), { readyMs: 50_000, gapsSec: [], poolIndex: undefined });
  assert.equal(causalDurationMs([]), 15_000);
  assert.equal(causalDurationMs([4, 1, 3, 2]), 3);
  assert.equal(causalOutTokens([]), 512);
  assert.equal(causalOutTokens([1.2, 1.8]), 2);
  assert.equal(causalOutTokens([0.1]), 1);
});

test('runWireConversation is deterministic, pure, and totals its realized commits', () => {
  const profile = profileById('openai-gpt-6.3-astra');
  const turns = [0, 1, 2].map((i) => ({ ...turnAt(i * 30_000, 12 + i), step: i, out: 500 + i }));
  const before = JSON.stringify(turns);
  const opts = { profile, turns, model: MODEL, settings: { ...DEFAULT_WIRE_EVAL_SETTINGS, tierWaitSeconds: { batch: 600 } } };
  const a = runWireConversation(opts);
  const b = runWireConversation(opts);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(turns), before);
  assert.equal(a.rows.length, turns.length);
  assert.equal(a.totalCostUsd, a.rows.reduce((sum, row) => sum + row.costNowUsd, 0));
  assert.equal(a.waitSecTotal, a.rows.reduce((sum, row) => sum + row.queueWaitSec, 0));
  assert.equal(a.savingsVsLivePct, 100 * (1 - a.totalCostUsd / a.liveDefaultCostUsd));
  for (const [i, row] of a.rows.entries()) {
    assert.equal(row.turnIndex, i);
    assert.equal(row.chosenLabelRoute, row.candidateRoutes[row.chosenIndex]);
    assert.equal(row.candidates.length, row.candidateRoutes.length);
    assert.equal(row.scores.length, row.allowedIndices.length);
    assert.ok(Number.isFinite(row.missProbAtLife));
  }
  assert.deepEqual(runWireConversation({ ...opts, turns: [] }), {
    rows: [], totalCostUsd: 0, liveDefaultCostUsd: 0, savingsVsLivePct: 0, waitSecTotal: 0,
    readTokens: 0, hitTokens: 0, writeTokens: 0, ordinaryTokens: 0, totalTokens: 0,
  });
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
