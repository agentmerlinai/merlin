/* External contracts of the shared browser-safe wire-gap decision evaluator,
   benchmark result reductions, and deterministic lab model. Tests exercise
   real priceStatefulTurn cache transitions and the bundled prior — no mocks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createCacheState } from '../../apps/web/src/data/batch-estimation.ts';
import { PROVIDER_PROFILES, profileById } from '../../apps/web/src/data/batch-catalog.ts';
import {
  wireGateFromScores, isWireRoutable, wireGapModelFromData, DEFAULT_WIRE_MIN_MARGIN, WIRE_POOL_SWITCH_KAPPA,
  type WireGapModelData,
} from '../../apps/web/src/data/wire-router.ts';
import {
  DEFAULT_WIRE_EVAL_SETTINGS, advanceWireClock, causalDurationMs, causalOutTokens, evalWireTurn, evaluateWireDecision,
  replayWireSession, runWireConversation, wireArrivalMs, type WireReplayTurn,
} from '../../apps/web/src/data/wire-eval.ts';
import { benchmark, results, worstRisk, worstSlice } from '../../apps/web/src/pages/runtime-routing/wire-gap-benchmarks.ts';
import { WIRE_SLICE_ORDER } from '../../apps/web/src/pages/runtime-routing/wire-slices.ts';
import { DEFAULT_PLANNING } from '../../apps/web/src/data/oxford-plan.ts';
import warmReport from '../../apps/web/src/data/oxford-results/b5.json' with { type: 'json' };
import {
  DEFAULT_PROFILE_BY_SLICE, DEFAULT_WIRE_CALCULATOR_INPUTS, WIRE_CONVERSATIONS, conversationById,
  inputsWithConversation, runWireCalculator, type WireCalculatorInputs,
} from '../../apps/web/src/pages/runtime-routing/wire-gap-calculator-model.ts';
import { fixedArms, isolatedProfile } from '../../apps/web/src/data/wire-policies.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const priorData = JSON.parse(readFileSync(path.join(ROOT, 'apps/web/src/data/wire-gap-prior.json'), 'utf8')) as WireGapModelData;
const MODEL = wireGapModelFromData(priorData).model;

const turnAt = (startMs: number, durSec: number, trigger: 'tool' | 'user' = 'tool'): WireReplayTurn => ({
  session: 's1', lineageId: 's1', step: 1, startMs, endMs: startMs + durSec * 1000,
  tot: 80_000, out: 600, diagCached: 0, staticPrefixTokens: 16_000,
  mutation: null, mutationCause: null, stepTrigger: trigger,
  lcpTokensVsPrevSameSession: 80_000, harness: 'test',
});

const afterLiveWrite = (batchWaitSec: number, submittedMs = 600_000) => {
  const profile = profileById('openai-gpt-6.3-astra');
  const state = createCacheState();
  const prevT = turnAt(0, 12);
  evalWireTurn(state, profile, 'live', prevT, null, 0, {});
  return {
    profile, state, prevT, t: turnAt(submittedMs, 15), submittedMs, durMsEst: 15_000, outEst: 600,
    turnIndex: 15, priorIdleGapSec: (submittedMs - prevT.endMs) / 1000, pastIdleGapsSec: Array(8).fill(900),
    model: MODEL, settings: { ...DEFAULT_WIRE_EVAL_SETTINGS, tierWaitSeconds: { batch: batchWaitSec } },
  };
};

test('wire-eval prices on clones and gates the eligible scores against the incumbent pool', () => {
  const input = afterLiveWrite(10_800);
  const { profile, state } = input;
  const result = evaluateWireDecision(input);
  assert.deepEqual(state, afterLiveWrite(10_800).state, 'evaluateWireDecision must never mutate caller cache state');

  assert.ok(result.allowedIndices.includes(result.chosenIndex));
  assert.equal(result.subEvals.length, result.allowedIndices.length);
  assert.equal(result.scores.length, result.allowedIndices.length);
  for (const s of result.scores) assert.ok(Number.isFinite(s));
  const gate = wireGateFromScores(result.subEvals, result.scores, {
    incumbentPool: result.incumbentPool, baselineIndex: result.allowedIndices.indexOf(result.baselineIndex), margin: result.margin,
  });
  assert.equal(result.chosenIndex, result.allowedIndices[gate.chosenIndex]);
  assert.equal(result.scores[result.rawBestSubIndex], Math.min(...result.scores));
  assert.equal(result.gateOpened, gate.chosenIndex !== gate.bestIndex);

  for (const i of result.allowedIndices) {
    const ev = result.evals[i]!;
    assert.equal(result.poolTopology.pools[ev.poolIndex], profile.tiers.find((x) => x.id === result.candidates[i]!.route)!.cachePool ?? 'shared');
    assert.ok(ev.poolLivesAfterSec.every((life) => Number.isFinite(life) && life >= 0));
  }
});

test('wire-eval session wait budget filters frozen candidates before rollout selection', () => {
  const input = afterLiveWrite(10_800);
  const { profile } = input;
  const res = evaluateWireDecision({ ...input, sessionWaitBudgetSec: 600 });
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
  const res = evaluateWireDecision({ ...afterLiveWrite(600), kappa: 0.5 });
  const pools = res.poolTopology.pools;
  assert.ok(pools.includes('openai-batch'), 'OpenAI batch pool is tracked as its own physical pool');
  for (let p = 0; p < pools.length; p += 1) {
    assert.equal(res.poolSwitchCostUsd(p, p), 0);
    assert.equal(res.poolSwitchCostUsd(p, (p + 1) % pools.length), 0.5 * res.recreatePremiumUsd);
  }
  assert.ok(res.missProbAtLife(0) === 1, 'zero remaining life always misses');
  assert.ok(res.missProbAtLife(60) >= res.missProbAtLife(600) - 1e-12, 'miss probability never rises with longer remaining life');
});

test('Oxford publication uses shipped defaults, opposite-source priors and a matched warm run', () => {
  assert.equal(benchmark.warm, false);
  assert.deepEqual(warmReport.metadata, { ...benchmark, warm: true });
  assert.deepEqual(benchmark.defaults, Object.fromEntries(Object.entries(DEFAULT_WIRE_EVAL_SETTINGS).filter(([, v]) => v !== undefined)));
  assert.deepEqual(benchmark.policy, { pools: 'isolated', planning: DEFAULT_PLANNING, kappa: WIRE_POOL_SWITCH_KAPPA,
    margin: DEFAULT_WIRE_MIN_MARGIN, sessionWaitBudgetSec: 0 });
  for (const [target, fold] of Object.entries(benchmark.folds)) {
    assert.notEqual(target, fold.source);
    assert.equal(fold.schema, priorData.schemaVersion);
  }
});

test('all 24 slices and their summaries compare every eligible fixed policy on identical terms', () => {
  assert.equal(results.length, 6);
  for (const cell of results) {
    assert.deepEqual(cell.slices.map(s => s.slice), WIRE_SLICE_ORDER);
    const names = Object.keys(fixedArms(isolatedProfile(profileById(cell.profileId))));
    for (const row of [cell, cell.pooled, ...cell.slices]) {
      assert.deepEqual(row.test.fixed.map(f => f.id), names);
      assert.deepEqual(row.test.fixed, row.warm.fixed);
      assert.deepEqual(row.all.fixed, row.warmAll.fixed);
    }
  }
});

const nearReport = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 3e-6, `${actual} vs ${expected}`);
test('published means weight slices equally; pooled savings use total bills; fixed winners use one whole policy', () => {
  for (const cell of results) for (const split of ['test', 'all', 'warm', 'warmAll'] as const) {
    const slices = cell.slices.map(s => s[split]);
    const macro = cell[split], pooled = cell.pooled[split];
    nearReport(macro.oxford.savingPct, slices.reduce((sum, r) => sum + r.oxford.savingPct, 0) / slices.length);
    nearReport(pooled.oxford.usd!, slices.reduce((sum, r) => sum + r.oxford.usd!, 0));
    nearReport(pooled.oxford.savingPct, 100 * (1 - pooled.oxford.usd! / pooled.live.usd!));
    for (const row of [macro, pooled, ...slices]) {
      assert.equal(row.best.savingPct, Math.max(...row.fixed.map(f => f.savingPct)));
      nearReport(row.deficitPp, row.best.savingPct - row.oxford.savingPct);
      assert.ok(row.deficit95[0]! <= row.deficit95[1]!);
    }
  }
});

test('the largest slice loss and adverse pilot are not hidden by the six test means', () => {
  assert.equal(worstSlice.slice, 'pi-fi16');
  assert.equal(worstSlice.test.best.id, 'live-1h');
  assert.ok(worstSlice.test.deficitPp > 1 && worstSlice.test.deficit95[0]! > 0);
  assert.equal(worstRisk.variant, 'strictBlocks');
  assert.ok(worstRisk.deficitPp > 100);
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
  const profile = isolatedProfile(profileById(inputs.profileId));
  const options = { ...inputs, profile, turns: conversation.turns, model: MODEL };
  assert.deepEqual(a.result, runWireConversation(options), 'calculator uses isolated route caches');
  const bills = Object.values(fixedArms(profile)).map(fixed => replayWireSession({ ...options, fixed }));
  assert.equal(a.strongestFixed.totalCostUsd, Math.min(...bills.map(bill => bill.totalCostUsd)));
  assert.ok(bills.some(bill => bill.totalCostUsd === a.strongestFixed.totalCostUsd && bill.wallHours === a.strongestFixed.wallHours));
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
  assert.throws(() => inputsWithConversation(DEFAULT_WIRE_CALCULATOR_INPUTS, 'missing-conversation'), /unknown conversation/);
});

test('calculator opens on the lower median turn count, breaking ties in source order, with its native profile', () => {
  const { conversation, profile } = runWireCalculator(DEFAULT_WIRE_CALCULATOR_INPUTS);
  const byLength = [...WIRE_CONVERSATIONS].sort((a, b) => a.turns.length - b.turns.length);
  assert.equal(conversation.id, byLength[Math.ceil(byLength.length / 2) - 1]!.id);
  assert.equal(profile.id, DEFAULT_PROFILE_BY_SLICE[conversation.sliceId]);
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

test('wire calculator batch wait knob changes the realized wait or chosen routes', () => {
  const at = (seconds: number) => runWireCalculator({
    ...DEFAULT_WIRE_CALCULATOR_INPUTS,
    settings: { ...DEFAULT_WIRE_CALCULATOR_INPUTS.settings, tierWaitSeconds: { batch: seconds } },
  });
  const quick = at(600);
  const deferred = at(10_800);
  const routes = (r: ReturnType<typeof runWireCalculator>) => r.result.rows.map((row) => row.chosenLabelRoute).join(',');
  assert.ok(
    quick.result.waitSecTotal !== deferred.result.waitSecTotal || routes(quick) !== routes(deferred),
    'changing Batch wait can change wall time without changing provider spend',
  );
});

test('the first turn uses trigger-marginal survival without switch penalties', () => {
  const cold = evaluateWireDecision({
    profile: profileById('openai-gpt-6.3-astra'), state: createCacheState(), t: turnAt(0, 12), prevT: null, submittedMs: 0,
    turnIndex: 0, durMsEst: 12_000, outEst: 600, priorIdleGapSec: 0, pastIdleGapsSec: [], model: MODEL,
    kappa: 0.4, margin: 0.05,
  });
  assert.equal(cold.kappa, 0);
  assert.equal(cold.margin, 0);
  assert.equal(cold.poolSwitchCostUsd(0, 1), 0);
  assert.equal(cold.gateOpened, false);
  assert.equal(cold.chosenSubIndex, cold.rawBestSubIndex);
  assert.ok(Math.abs(cold.missProbAtLife(120) - MODEL.lookupTriggerSurvival('tool', 120)) < 1e-12);
});

test('cache expiry removes switch penalties but does not erase observed lineage features', () => {
  for (const [submittedMs, expired] of [[600_000, false], [48_000_000, true]] as const) {
    const input = afterLiveWrite(600, submittedMs);
    const decision = evaluateWireDecision({ ...input, kappa: 0.4, margin: 0.05 });
    assert.equal(decision.kappa, expired ? 0 : 0.4);
    assert.equal(decision.margin, expired ? 0 : 0.05);
    assert.equal(decision.missProbAtLife(120), MODEL.lookupMissProb(decision.features, 120));
    assert.notEqual(decision.missProbAtLife(120), MODEL.lookupTriggerSurvival('tool', 120));
    assert.equal(decision.terminalProb, MODEL.terminalProbability('tool', input.turnIndex));
  }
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
    turnIndex: 0, priorIdleGapSec: 0, pastIdleGapsSec: [], model: MODEL, settings, kappa: 0.2, margin: 0.02,
  });
  assert.equal(forA.kappa, 0, 'session A is cold in its own namespace even though session B has a 12h live entry');
  const sharedPool = forA.poolTopology.indexOf.get('shared')!;
  const nonSharedCand = forA.evals.find((_, i) => forA.candidates[i]!.route !== 'live')!;
  assert.equal(nonSharedCand.poolLivesAfterSec[sharedPool], 0, 'batch candidate rollout pool life excludes session B live entry');

  const forB = evaluateWireDecision({
    profile, state: s, t: bTurn, prevT: bTurn, submittedMs: 60_000, durMsEst: 12_000, outEst: 600,
    turnIndex: 1, priorIdleGapSec: 48, pastIdleGapsSec: [], model: MODEL, settings, kappa: 0.2, margin: 0.02,
  });
  assert.equal(forB.kappa, 0.2, 'session B itself sees warm cache and keeps kappa hysteresis');
});

test('wire replay primitives preserve arrival, gap-window, and causal-estimate semantics', () => {
  const first = turnAt(10_000, 12);
  const next = turnAt(25_000, 8);
  const clock = { readyMs: 30_000, gapsSec: [1, 2, 3, 4, 5, 6, 7, 8], poolIndex: 2 };
  assert.equal(wireArrivalMs(undefined, null, next), next.startMs);
  assert.equal(wireArrivalMs(clock, first, next), 33_000);
  assert.equal(wireArrivalMs(clock, first, turnAt(15_000, 8)), 30_000, 'overlap has zero idle time');
  assert.throws(() => wireArrivalMs(clock, first, turnAt(5_000, 8)), /clock/, 'inverted arrivals are invalid');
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
  const input = { ...afterLiveWrite(300, 60_000), turnIndex: 4, pastIdleGapsSec: [2_000, 2_200, 2_100] };
  const a = evaluateWireDecision(input);
  const b = evaluateWireDecision(input);
  assert.deepEqual(a.scores, b.scores);
  assert.ok(a.scores.length > 0 && a.scores.every(Number.isFinite));
  assert.equal(a.missProbAtLife(60), MODEL.lookupMissProb(a.features, 60), 'exposed miss lookup stays at current observed features');
  assert.deepEqual(input.state, afterLiveWrite(300, 60_000).state, 'evaluateWireDecision never mutates caller cache state');
});
