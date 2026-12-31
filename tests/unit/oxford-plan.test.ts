import assert from 'node:assert/strict';
import test from 'node:test';
import { profileById } from '../../apps/web/src/data/batch-catalog.ts';
import { createCacheState } from '../../apps/web/src/data/batch-estimation.ts';
import type { ForecastTransition, OxfordForecast } from '../../apps/web/src/data/oxford-forecast.ts';
import {
  DEFAULT_WIRE_EVAL_SETTINGS, evalWireTurn, evaluateWireDecision, replayWireSession, type WireDecisionInput, type WireReplayTurn,
} from '../../apps/web/src/data/wire-eval.ts';
import { fitWireGapModel, type WireActionCandidate, type WireGapSample, type WireTrigger } from '../../apps/web/src/data/wire-router.ts';

const sample = (nextIdleGapSec: number | null, trigger: WireTrigger = 'tool', turnIndex = 0): WireGapSample =>
  ({ trigger, turnIndex, nextIdleGapSec, priorGapBand: 0, cadenceBand: 0 });
const model = (...samples: WireGapSample[]) => fitWireGapModel(samples, { priorN: 0 });
const append: ForecastTransition = { kind: 'append', growth: 1000, next: 'tool', count: 1 };
const forecast = (...outcomes: ForecastTransition[]): OxfordForecast => {
  const row = { count: outcomes.reduce((n, t) => n + t.count, 0), outcomes };
  return { schemaVersion: 1, target: 'pooled', provenance: { split: 'all', sources: [] }, transitions: { user: row, tool: row } };
};
const pinned = { horizon: 2, paths: 2, follow: 'pinned', progress: true, tail: false } as const;
const oneStep = { ...pinned, horizon: 1 };
const input = (changes: Partial<WireDecisionInput> = {}): WireDecisionInput => ({
  profile: profileById('openai-gpt-6.3-astra'), state: createCacheState(), prevT: null, submittedMs: 0,
  t: { session: 's', lineageId: 'a', harness: 'test', step: 0, startMs: 0, endMs: 1000, out: 73, diagCached: 0,
    tot: 20_000, staticPrefixTokens: 4000, lcpTokensVsPrevSameSession: 0, mutation: null, mutationCause: null, stepTrigger: 'tool' },
  durMsEst: 1000, outEst: 73, priorIdleGapSec: 0, pastIdleGapsSec: [], model: model(sample(0)), forecast: forecast(append),
  planning: pinned,
  settings: { ...DEFAULT_WIRE_EVAL_SETTINGS, tierWaitSeconds: { batch: 600 } }, ...changes,
});

// Explicit traces use forecast-sized responses, not the current request's unseen completion.
const trace = ({ t, durMsEst, outEst }: WireDecisionInput, ...gapsSec: number[]) => {
  const turns = [{ ...t, out: outEst, endMs: durMsEst }];
  for (const gap of gapsSec) {
    const prev = turns.at(-1)!;
    const startMs = prev.endMs + gap * 1000;
    turns.push({ ...prev, step: prev.step + 1, startMs, endMs: startMs + durMsEst, mutation: 'append',
      tot: prev.tot + 1000, lcpTokensVsPrevSameSession: prev.tot });
  }
  return turns;
};
const bill = (opts: WireDecisionInput, fixed: WireActionCandidate, turns: WireReplayTurn[]) => replayWireSession({
  profile: opts.profile, model: opts.model, settings: opts.settings, fixed, turns,
  sessionWaitBudgetSec: (opts.sessionWaitBudgetSec ?? 0) - (opts.usedFrozenWaitSec ?? 0),
});
type Branch = [probability: number, turns: WireReplayTurn[]];
const checkPinned = (opts: WireDecisionInput, ...branches: Branch[]) => {
  const result = evaluateWireDecision(opts);
  const costs = result.allowedIndices.map(i => branches.reduce((sum, [p, turns]) =>
    sum + p * bill(opts, result.candidates[i], turns).totalCostUsd, 0));
  for (const [j, usd] of costs.entries()) {
    const label = JSON.stringify(result.candidates[result.allowedIndices[j]]);
    assert.ok(Math.abs(usd - result.scores[j]) < 1e-12, `${label}: expected $${usd}, got $${result.scores[j]}`);
  }
  assert.equal(costs[result.chosenSubIndex], Math.min(...costs));
  return result;
};
const long = { route: 'live', writeId: '12h' } as const;

test('one-step scores integrate exit, full hit, exact expiry and surviving static coverage', () => {
  const opts = input({ model: model(sample(null), sample(0), sample(900)), durMsEst: 900_000, planning: oneStep });
  const short = trace(opts, 0), expiry = trace(opts, 900);
  const reads = (fixed: WireActionCandidate) => [short, expiry].map(turns => bill(opts, fixed, turns).readTokens);
  assert.deepEqual(reads({ route: 'live' }), [20_000, 0]);
  assert.deepEqual(reads({ route: 'live', writeId: '30m', staticWriteId: '12h' }), [20_000, 4000]);
  assert.deepEqual(reads(long), [20_000, 20_000]);
  checkPinned(opts, [1 / 3, trace(opts)], [1 / 3, short], [1 / 3, expiry]);
});

test('gap and mutation probabilities are independent, including on a long pause', () => {
  const opts = input({ profile: profileById('anthropic-sonnet-5.6'), planning: { ...oneStep, paths: 4 },
    settings: { ...DEFAULT_WIRE_EVAL_SETTINGS, tierWaitSeconds: { batch: 10 } },
    forecast: forecast({ ...append, count: 3 }, { next: 'tool', kind: 'compaction', count: 1, ratio: 0.5 }),
    model: model(sample(0), sample(300), sample(300), sample(300)) });
  const reset = (gap: number) => {
    const turns = trace(opts, gap);
    Object.assign(turns[1], { tot: 10_000, mutation: 'mutation', mutationCause: 'compaction', lcpTokensVsPrevSameSession: 0 });
    return turns;
  };
  const result = checkPinned(opts, [3 / 16, trace(opts, 0)], [1 / 16, reset(0)], [9 / 16, trace(opts, 300)], [3 / 16, reset(300)]);
  assert.deepEqual(result.candidates[result.chosenIndex], { route: 'batch' });
});

test('a paid long suffix changes the third bill only if it renews the prefix', () => {
  const base = input({ model: model(sample(14_400)), durMsEst: 7_200_000 });
  const turns = trace(base, 14_400, 14_400); // Six hours between executions; the original lease ends at the third.
  for (const suffixOnly of [false, true]) {
    const opts = { ...base, settings: { ...base.settings!, suffixOnly } };
    assert.equal(bill(opts, long, turns).readTokens, suffixOnly ? 20_000 : 41_000);
    checkPinned(opts, [1, turns]);
  }
});

test('equal-weight append and compaction scenarios price distinct prefix evidence', () => {
  const opts = input({ planning: oneStep, forecast: forecast(append, { next: 'user', kind: 'compaction', ratio: 0.5, count: 1 }) });
  const unchanged = trace(opts, 0), reset = trace(opts, 0);
  Object.assign(reset[1], { tot: 10_000, mutation: 'mutation', mutationCause: 'compaction', stepTrigger: 'user', lcpTokensVsPrevSameSession: 0 });
  assert.equal(bill(opts, long, reset).readTokens, 0);
  checkPinned(opts, [0.5, unchanged], [0.5, reset]);
});

test('the next exit hazard advances from tool age 15 to user age 16, not the eight-gap cadence window', () => {
  const opts = input({ turnIndex: 15, pastIdleGapsSec: Array(8).fill(0), forecast: forecast({ ...append, next: 'user' }),
    model: model(sample(null, 'tool', 15), sample(0, 'tool', 15), sample(null, 'tool', 16), sample(null, 'user', 15),
      sample(null, 'user', 16), ...Array(3).fill(sample(1800, 'user', 16))) });
  const turns = trace(opts, 0, 1800);
  for (const turn of turns.slice(1)) turn.stepTrigger = 'user';
  const branches: Branch[] = [[0.5, turns.slice(0, 1)], [0.125, turns.slice(0, 2)], [0.375, turns]];
  const actual = checkPinned(opts, ...branches);
  const unseen = { ...opts.t, out: 50_000, endMs: 90_000_000, diagCached: 18_000 };
  assert.deepEqual(evaluateWireDecision({ ...opts, t: unseen }).scores, actual.scores);
});

test('a frozen quote can use the last budget second; later requests fall back to Live default', () => {
  const opts = input({ usedFrozenWaitSec: 600, sessionWaitBudgetSec: 1800 });
  const turns = trace(opts, 0, 0);
  const batch = bill(opts, { route: 'batch', writeId: '12h' }, turns);
  assert.equal(batch.waitSecTotal, 1200);
  assert.equal(batch.readTokens, 20_000, 'the third turn cannot read the Batch pool');
  checkPinned(opts, [1, turns]);
});

test('greedy continuation keeps the paid prefix but buys a short suffix before the wait budget runs out', () => {
  const opts = input({ planning: { ...pinned, follow: 'greedy' }, sessionWaitBudgetSec: 1200 });
  const first = { route: 'batch', writeId: '12h' } as const;
  const actions: WireActionCandidate[] = [first, { route: 'batch' }, { route: 'live' }];
  const turns = trace(opts, 0, 0), state = createCacheState();
  let ready = 0, cost = 0;
  for (const [i, action] of actions.entries()) {
    const ev = evalWireTurn(state, opts.profile, action.route, turns[i], turns[i - 1] ?? null, ready, action, opts.settings);
    ready = ev.execEndMs;
    cost += ev.priced.expectedCost;
  }
  assert.ok(cost < bill(opts, first, turns).totalCostUsd, 'a second paid long write costs more');
  const result = evaluateWireDecision(opts);
  const j = result.allowedIndices.findIndex(i => result.candidates[i].route === 'batch' && result.candidates[i].writeId === '12h');
  assert.ok(Math.abs(result.scores[j] - cost) < 1e-12);
});

test('equal Gemini bills choose the shorter wait; a lower bill beats a shorter wait', () => {
  const pick = (batch: number, pricingDate = DEFAULT_WIRE_EVAL_SETTINGS.pricingDate) => {
    const opts = input({ profile: profileById('gemini-carbon'),
      settings: { ...DEFAULT_WIRE_EVAL_SETTINGS, pricingDate, tierWaitSeconds: { batch, flex: 100 } } });
    const result = checkPinned(opts, [1, trace(opts, 0, 0)]);
    return result.candidates[result.chosenIndex].route;
  };
  assert.equal(pick(99), 'batch');
  assert.equal(pick(101), 'flex');
  assert.equal(pick(101, '2027-01-12'), 'batch');
});
