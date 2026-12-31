import assert from 'node:assert/strict';
import test from 'node:test';
import { profileById } from '../../apps/web/src/data/batch-catalog.ts';
import { createCacheState } from '../../apps/web/src/data/batch-estimation.ts';
import {
  DEFAULT_WIRE_EVAL_SETTINGS, evalWireTurn, evaluateWireDecision, poolTopologyOf, replayWireSession, runWireConversation,
  type WireReplayEvent, type WireReplayTurn,
} from '../../apps/web/src/data/wire-eval.ts';
import { wireGapModelFromData, type WireGapModelData } from '../../apps/web/src/data/wire-router.ts';
import prior from '../../apps/web/src/data/wire-gap-prior.json' with { type: 'json' };

const model = wireGapModelFromData(prior as WireGapModelData).model;
const profile = profileById('openai-gpt-6.3-astra');
const settings = { ...DEFAULT_WIRE_EVAL_SETTINGS, tierWaitSeconds: { batch: 10 } };
const options = { profile, model, settings };
const live = { route: 'live' } as const;
const turn = (lineageId: string, startMs: number, changes: Partial<WireReplayTurn> = {}): WireReplayTurn => ({
  session: 's', lineageId, startMs, endMs: startMs + 1000, step: 1, stepTrigger: 'tool', out: 50, tot: 10_000,
  staticPrefixTokens: 0, diagCached: 0, mutation: 'append', mutationCause: null, harness: 'test',
  lcpTokensVsPrevSameSession: 10_000, ...changes,
});
const replay = (opts: Parameters<typeof replayWireSession>[0]) => {
  const events: WireReplayEvent[] = [];
  const bill = replayWireSession({ ...opts, onTurn: event => events.push(event) });
  assert.equal(bill.readTokens + bill.writeTokens + bill.ordinaryTokens, bill.totalTokens);
  return { events, bill };
};

test('submission order reserves the shared budget before completion; fixed fallback is Live default', () => {
  const turns = [turn('a', 0), turn('a', 1000), turn('b', 2000), turn('c', 2000), turn('c', 2500)];
  const { events, bill } = replay({ ...options, turns, fixed: { route: 'batch', writeId: '12h' }, sessionWaitBudgetSec: 20 });
  assert.deepEqual(events.map(e => [e.sourceIndex, e.turnIndex, e.submittedMs, e.committed.priced.tier.id]), [
    [0, 0, 0, 'batch'], [2, 0, 2000, 'batch'], [3, 0, 2000, 'live'], [4, 1, 3000, 'live'], [1, 1, 11000, 'live'],
  ]);
  assert.equal(events[2].committed.outcome.writeClassId, '30m');
  assert.equal(events[3].committed.outcome.readTokens, 10_000);
  assert.equal(events[4].committed.outcome.readTokens, 0);
  assert.equal(bill.waitSecTotal, 20);
  assert.equal(bill.wallHours, 13 / 3600);
  assert.ok(events.every(e => !e.decision));
});

test('only completed responses affect estimated prices; equal-time completion precedes submission', () => {
  const prices = (out: number, endMs: number) => {
    const turns = [turn('a', 0, { out, endMs }), turn('b', 300), turn('c', 1000)];
    return runWireConversation({ ...options, turns, sessionWaitBudgetSec: 1 }).rows.map(r => r.candidateCostNowUsd);
  };
  const a = prices(1, 1000), b = prices(10_000, 1000), c = prices(10_000, 1001);
  assert.deepEqual(a.slice(0, 2), b.slice(0, 2));
  assert.notDeepEqual(a[2], b[2]);
  assert.deepEqual(c[2], c[0], 'both responses still pending: first-turn estimate');
});

test('replay and calculator bills agree; lineage age is not the eight-gap window', () => {
  const turns = Array.from({ length: 14 }, (_, i) => turn(i === 5 ? 'b' : 'a', i * 1100));
  const opts = { ...options, turns, sessionWaitBudgetSec: 10 };
  const { bill, events } = replay(opts);
  const ui = runWireConversation(opts);
  assert.equal(events.at(-1)?.turnIndex, 12);
  assert.equal(events.at(-1)?.pastIdleGapsSec.length, 8);
  assert.ok(bill.waitSecTotal <= 10);
  assert.equal(ui.liveDefaultCostUsd, replayWireSession({ ...opts, fixed: live }).totalCostUsd);
  assert.equal(ui.totalCostUsd, bill.totalCostUsd);
  for (const [i, row] of ui.rows.entries()) {
    const { committed, sourceIndex } = events[i];
    assert.equal(row.turnIndex, sourceIndex);
    assert.equal(row.execEndMs, committed.execEndMs);
    assert.equal(row.readTokens + row.writeTokens + row.ordinaryTokens, turns[sourceIndex].tot);
  }
});

test('invalid session clocks, mixed sessions and unverified cross-session scope are rejected', () => {
  const run = (t: WireReplayTurn) => replayWireSession({ ...options, turns: [turn('a', 0), t] });
  for (const endMs of [NaN, Infinity, 900]) assert.throws(() => run(turn('a', 1000, { endMs })), /clock/);
  assert.throws(() => run(turn('a', NaN)), /clock/);
  assert.throws(() => run(turn('a', 1000, { session: 'other' })), /session/);
  const turns = [turn('a', 0)];
  assert.throws(() => replayWireSession({ ...options, turns, sessionWaitBudgetSec: -1 }), /clock/);
  assert.throws(() => replayWireSession({ ...options, turns, settings: { ...settings, tierWaitSeconds: { batch: -1 } } }), /clock/);
  assert.throws(() => replayWireSession({ ...options, turns, settings: { ...settings, staticScope: 'harness' } }), /scope/i);
});

test('FI append extrapolates only an exact whole-block match; strict mode never fills the remainder', () => {
  const first = turn('a', 0, { roleTokens: { user: 5007 } });
  const read = (raw: number, mutation: string, strictBlocks = false) => {
    const next = turn('a', 2000, { lcpTokensRawO200k: raw, mutation, tot: 11_000 });
    return replay({ ...options, turns: [first, next], fixed: live, settings: { ...settings, strictBlocks } }).bill.readTokens;
  };
  assert.equal(read(4992, 'append'), 10_000);
  assert.equal(read(4992, 'append', true), 0);
  assert.equal(read(4992, 'mutation'), 0);
  assert.equal(read(4976, 'append'), 0);
});

const fi = (tot: number, total: number, raw: number, staticPrefixTokens = 2000) => turn('a', 0, {
  tot, staticPrefixTokens, roleTokens: { total }, lcpTokensRawO200k: raw,
});
const decide = (state: ReturnType<typeof createCacheState>, prevT: WireReplayTurn, t: WireReplayTurn) => evaluateWireDecision({
  ...options, state, prevT, t, submittedMs: 20_000, priorIdleGapSec: 0, pastIdleGapsSec: [], durMsEst: 1000, outEst: t.out,
});

test('FI holds the first static position through ratio drift, until the raw head changes or no longer fits', () => {
  const turns = [fi(10_000, 5000, 0), fi(12_000, 10_000, 2000), fi(16_000, 16_000, 2000),
    fi(16_000, 10_000, 1984), fi(2800, 10_000, 2000)];
  const { events } = replay({ ...options, fixed: { ...live, staticWriteId: '12h' }, turns });
  assert.deepEqual(events.map(e => e.committed.outcome.readTokens), [0, 4000, 4000, 0, 0]);
  assert.deepEqual(events.map(e => e.committed.outcome.writeClasses.find(w => w.classId === '12h')?.tokens),
    [4000, undefined, undefined, 3200, undefined]);
});

test('inactive FI static anchors apply to cold quotes and commits, even before the first mixed write', () => {
  const s = createCacheState(), a = fi(10_000, 5000, 0), b = fi(12_000, 10_000, 2000), c = fi(16_000, 16_000, 2000);
  evalWireTurn(s, profile, 'batch', a, null, 0, {}, settings);
  const d = decide(s, a, b), mix = d.candidates.findIndex(x => x.route === 'live' && x.staticWriteId === '12h');
  const actual = evalWireTurn(s, profile, 'live', b, a, 20_000, d.candidates[mix], settings);
  assert.deepEqual(d.candEvals[mix].outcome, actual.outcome);
  assert.deepEqual(actual.outcome.writeClasses[0], { classId: '12h', tokens: 4000 });
  evalWireTurn(s, profile, 'batch', c, b, 21_000, {}, settings);
  assert.equal(evalWireTurn(s, profile, 'live', c, c, 32_000, {}, settings).outcome.readTokens, 4000);
});

test('a newer tokenizer ratio cannot revive an older FI boundary past its raw LCP', () => {
  const s = createCacheState(), a = fi(100_000, 100_000, 0), b = fi(150_000, 120_000, 100_000), c = fi(160_000, 130_000, 80_000);
  evalWireTurn(s, profile, 'live', a, null, 0, {}, settings);
  evalWireTurn(s, profile, 'batch', b, a, 1000, {}, settings);
  const d = decide(s, b, c);
  assert.equal(d.kappa, 0, 'cold across both pools');
  assert.equal(d.candEvals[d.baselineIndex].outcome.readTokens, 0);
  assert.equal(evalWireTurn(s, profile, 'live', c, b, 20_000, {}, settings).outcome.readTokens, 0);
});

test('whole-block tolerance carries the raw extent; synthetic appends use the prior units without raw fields', () => {
  const first = fi(10_000, 20_015, 0), next = fi(12_000, 20_100, 20_000);
  const forecast = turn('a', 2000, { tot: 13_000, lcpTokensVsPrevSameSession: 20_100 });
  const later = turn('a', 3000, { tot: 14_000, lcpTokensVsPrevSameSession: 13_000 });
  const { events } = replay({ ...options, fixed: live, turns: [first, next, forecast, later] });
  assert.deepEqual(events.map(e => e.committed.outcome.readTokens), [0, 10_000, 12_000, 13_000]);
  assert.equal(replay({ ...options, fixed: live, turns: [first, fi(12_000, 20_001, 20_000)] }).bill.readTokens, 0);
});

test('synthetic appends preserve an FI static hit when the prior provider ratio drifted', () => {
  const next = turn('a', 3600_000, { tot: 13_000, staticPrefixTokens: 2400, lcpTokensVsPrevSameSession: 10_000 });
  const turns = [fi(10_000, 5000, 0), fi(12_000, 10_000, 2000), next];
  const { events } = replay({ ...options, turns, fixed: { ...live, staticWriteId: '12h' } });
  assert.equal(events[2].committed.outcome.readTokens, 4000);
});

test('top-level GPT instructions are neither a static breakpoint nor evidence of a matching message prefix', () => {
  const turns = [fi(10_000, 5000, 0), fi(10_000, 5000, 3008), fi(10_000, 5000, 4992)];
  const opts = { ...options, turns, settings: { ...settings, openaiInstructions: 'top-level' as const } };
  const { events } = replay({ ...opts, fixed: { ...live, staticWriteId: '12h' } });
  assert.deepEqual(events[0].committed.outcome.writeClasses, [{ classId: '30m', tokens: 6000 }]);
  assert.deepEqual(events.map(e => e.committed.outcome.readTokens), [0, 0, 6000]);
  assert.ok(events.every(e => e.committed.outcome.ordinaryTokens === 4000));
  assert.ok(runWireConversation(opts).rows.every(r => r.candidates.every(c => !c.staticWriteId)));
});

test('Batch bills and reports only the realized share of physical hits', () => {
  const turns = [turn('a', 0), turn('a', 1000)];
  const batch = (batchCacheScale: number) => replay({
    ...options, turns, fixed: { route: 'batch' }, settings: { ...settings, batchCacheScale },
  }).bill;
  const half = batch(0.5);
  assert.deepEqual([half.readTokens, half.writeTokens, half.ordinaryTokens], [5000, 10_000, 5000]);
  assert.ok(Math.abs(2 * half.totalCostUsd - batch(1).totalCostUsd - batch(0).totalCostUsd) < 1e-12);
});

test('Flex ages the cache at execution, and its actual wait delays the next submission', () => {
  const turns = [turn('a', 0), turn('a', 1000)];
  const opts = { ...options, profile: profileById('gemini-carbon'), turns,
    settings: { ...settings, tierWaitSeconds: { flex: 17 }, implicitTtlSeconds: 18 } };
  const { events, bill } = replay({ ...opts, fixed: { route: 'flex' } });
  assert.deepEqual(events.map(e => [e.submittedMs, e.committed.outcome.execStartMs]), [[0, 17_000], [18_000, 35_000]]);
  assert.equal(bill.readTokens, 0);
  assert.equal(bill.wallHours, 36 / 3600);
  const [row] = runWireConversation({ ...opts, sessionWaitBudgetSec: 34 }).rows;
  assert.deepEqual([row.chosenLabelRoute, row.queueWaitSec, row.decisionQueueWaitSec, row.execEndMs], ['flex', 17, 17, 18_000]);
});

test('mixed static writes scale by role counts; length alone never proves a match', () => {
  const head = { staticPrefixTokens: 2000, roleTokens: { system: 2000, user: 3000 } };
  const fixed = { ...live, staticWriteId: '12h' };
  const read = (lcpTokensRawO200k: number) => {
    const turns = [turn('a', 0, head), turn('a', 2000, { ...head, lcpTokensRawO200k })];
    return replay({ ...options, turns, fixed }).bill.readTokens;
  };
  assert.equal(read(2000), 4000);
  assert.equal(read(1984), 0);
});

test('a break in another pool cannot revive either a conversation or an identical-length static entry', () => {
  const state = createCacheState();
  const a = turn('a', 0, { staticPrefixTokens: 4000 });
  const b = { ...a, tot: 11_000, lcpTokensVsPrevSameSession: 0 };
  const c = { ...b, tot: 12_000, lcpTokensVsPrevSameSession: 11_000 };
  evalWireTurn(state, profile, 'live', a, null, 0, { staticWriteId: '12h' }, settings);
  evalWireTurn(state, profile, 'batch', b, a, 2000, {}, settings);
  assert.equal(evalWireTurn(state, profile, 'live', c, b, 14_000, {}, settings).outcome.readTokens, 0);
});

test('a zero-input turn bills no input and breaks continuity; Pi shrink and compaction also reset', () => {
  const first = turn('a', 0, { harness: 'pi' });
  const read = (mid: Partial<WireReplayTurn>) => replay({
    ...options, fixed: live, turns: [first, turn('a', 1000, { harness: 'pi', ...mid }), turn('a', 2000)],
  }).bill;
  const zero = read({ tot: 0 });
  assert.equal(zero.totalTokens, 20_000);
  assert.equal(zero.readTokens, 0);
  assert.equal(read({ mutationCause: 'compaction' }).readTokens, 10_000);
  const small = turn('a', 1000, { harness: 'pi', tot: 9000 });
  const implicit = profileById('gemini-carbon');
  assert.equal(replay({ ...options, profile: implicit, fixed: live, turns: [first, small] }).bill.readTokens, 0);
});

test('sensitivity settings distinguish full, suffix-only and implicit lease renewal', () => {
  const hour = 3_600_000;
  const long = (growth: number, flags: Partial<typeof settings>) => {
    const turns = [turn('a', 0), turn('a', 6 * hour, { tot: 10_000 + growth }),
      turn('a', 13 * hour, { tot: 10_000 + growth, lcpTokensVsPrevSameSession: 10_000 + growth })];
    return replay({ ...options, turns, fixed: { ...live, writeId: '12h' }, settings: { ...settings, ...flags } }).bill.readTokens;
  };
  assert.equal(long(0, {}), 10_000);
  assert.equal(long(0, { fullLongRefresh: true }), 20_000);
  assert.equal(long(100, {}), 20_100);
  assert.equal(long(100, { suffixOnly: true }), 10_000);
  const implicit = (implicitRefresh: boolean) => replay({
    ...options, profile: profileById('gemini-carbon'), fixed: live, turns: [0, 6000, 12_000].map(ms => turn('a', ms)),
    settings: { ...settings, implicitTtlSeconds: 10, implicitRefresh },
  }).bill.readTokens;
  assert.ok(implicit(true) > implicit(false));
});

test('pool topology distinguishes alternative pooling scenarios for the same profile id', () => {
  const shared = poolTopologyOf(profile);
  const isolated = { ...profile, tiers: profile.tiers.map(t => ({ ...t, cachePool: t.id })) };
  assert.deepEqual(poolTopologyOf(isolated).pools, profile.tiers.map(t => t.id));
  assert.deepEqual(poolTopologyOf(profile), shared);
});
