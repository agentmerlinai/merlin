/* Real cache transitions, fitted gap distributions and the public CLI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCacheState } from '../../apps/web/src/data/batch-estimation.ts';
import { profileById } from '../../apps/web/src/data/batch-catalog.ts';
import {
  DEFAULT_WIRE_EVAL_SETTINGS, evalWireTurn, replayWireSession, type WireReplayEvent, type WireReplayTurn,
} from '../../apps/web/src/data/wire-eval.ts';
import { fitWireGapModel } from '../../apps/web/src/data/wire-router.ts';
import { fitCliPrior } from '../support/wire-cli-prior.ts';
import {
  executeWarmPing, planNextWarm, warmAfterTurn, warmingConfig, type NextWarmInput,
} from '../../apps/web/src/data/wire-warming.ts';
import { sessionInTrain } from '../../scripts/lib/wire-telemetry-io.ts';

const profile = profileById('anthropic-sonnet-5.6');
const settings = { ...DEFAULT_WIRE_EVAL_SETTINGS, tierWaitSeconds: { batch: 600 } };
const tokens = 220_000;
const turn = (startMs: number, options: Partial<WireReplayTurn> = {}): WireReplayTurn => ({
  session: 'warm', lineageId: 'a', startMs, endMs: startMs + 1000, step: 0, stepTrigger: 'tool', out: 50,
  tot: tokens, staticPrefixTokens: 0, diagCached: 0, mutation: 'append', mutationCause: null,
  lcpTokensVsPrevSameSession: tokens, harness: 'test', ...options,
});
const observations = (...gaps: (number | null)[]) => gaps.map(nextIdleGapSec => ({
  trigger: 'tool' as const, priorGapBand: 0, cadenceBand: 0, nextIdleGapSec,
}));
const prediction = (...gaps: (number | null)[]) => {
  const fit = fitWireGapModel(observations(...gaps));
  return { terminalProb: fit.terminalProbability('tool'), missProbAtLife: fit.distribution('tool').survival };
};
const request = (endMs = 1000, staticPrefixTokens = 0, writeId?: string) => {
  const real = evalWireTurn(createCacheState(), profile, 'live', turn(0, { endMs, staticPrefixTokens }), null, 0,
    { writeId, staticWriteId: staticPrefixTokens ? '1h' : undefined }, settings);
  return warmAfterTurn(profile, real, prediction(0, 300, 600, null), warmingConfig({}), settings)!;
};
const quote = (input: NextWarmInput) => {
  const { fire, reason } = planNextWarm(input);
  assert.ok(fire, reason);
  return fire;
};
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-10, `${x} != ${y}`);

test('conditional window excludes early, late and terminal cases; each renewal uses original response time', () => {
  const input = request();
  const first = quote(input);
  assert.equal(first.scheduledAtMs, 270_000);
  near(first.reuseProbability, 1 / 3);
  const ex = executeWarmPing(input, first);
  assert.equal(ex.costUsd, first.expectedWarmCostUsd);
  assert.equal(ex.readTokens, tokens);
  assert.equal(ex.writeTokens, 0);
  assert.equal(ex.entry.expiryMs, 570_000);
  const next = quote({ ...input, entry: ex.entry, prevReadyMs: ex.execEndMs });
  assert.equal(next.scheduledAtMs, 540_000);
  near(next.reuseProbability, 1 / 2);
});

test('timer ties go to the real arrival, old expiry is included, refreshed expiry excluded', () => {
  const delayed = { ...request(270_000), ...prediction(0, 30, 300, null) };
  near(quote(delayed).reuseProbability, 1 / 3);
  for (const gaps of [[0, 300], [0, 15, 600], [0]]) {
    assert.equal(planNextWarm({ ...delayed, ...prediction(...gaps) }).reason, 'below-break-even');
  }
  assert.equal(planNextWarm({ ...delayed, terminalProb: 1 }).fire, null);
  assert.throws(() => planNextWarm({ ...delayed, terminalProb: NaN }), /probability/);
});

test('warm quotes require complete coverage and price only the lost portion of a mixed write', () => {
  const mixed = { ...request(1000, 210_000), ...prediction(300) };
  assert.equal(planNextWarm(mixed).reason, 'below-break-even', 'a 1h static head remains readable');
  const forced = { ...mixed, config: warmingConfig({ minExpectedSavingsUsd: 0 }) };
  const fire = quote(forced);
  const cost = (state: NextWarmInput['state']) => evalWireTurn(state, profile, 'live',
    turn(300_000, { staticPrefixTokens: 210_000 }), turn(0, { staticPrefixTokens: 210_000 }), 300_000, {}, settings);
  const ping = executeWarmPing(forced, fire);
  const after = cost(forced.state), before = cost(request(1000, 210_000).state);
  assert.equal(after.outcome.readTokens, tokens);
  assert.equal(before.outcome.readTokens, 210_000);
  near(fire.expectedSavingsUsd, before.priced.expectedCost - after.priced.expectedCost - ping.costUsd);
  const input = request();
  for (const change of [{ prefixKey: 'unrelated' }, { prefixTokens: tokens + 1 }]) {
    assert.equal(planNextWarm({ ...input, entry: { ...input.entry, ...change } }).reason, 'cache-cold-at-warm');
  }
});

test('Live request constraints, one-token fallback, deadline and age caps are enforced', () => {
  const base = request();
  assert.equal(quote(base).maxTokens, 0);
  for (const change of [{ stream: true }, { hasForcedToolChoice: true }, { hasStructuredOutput: true }]) {
    const fire = quote({ ...base, guards: { ...base.guards, ...change } });
    assert.equal(fire.maxTokens, 1);
    assert.ok(fire.expectedWarmCostUsd > quote(base).expectedWarmCostUsd);
  }
  assert.equal(quote({ ...base, config: warmingConfig({ maxTokensZeroSupported: false }) }).maxTokens, 1);
  for (const change of [{ route: 'batch' as const }, { inMessageBatches: true }, { thinkingBudgetTokens: 4096 }]) {
    assert.equal(planNextWarm({ ...base, guards: { ...base.guards, ...change } }).fire, null);
  }
  for (const id of ['gemini-carbon', 'openai-gpt-6.3-astra']) {
    assert.equal(planNextWarm({ ...base, profile: profileById(id) }).fire, null);
  }
  assert.equal(planNextWarm(request(1000, 0, '1h')).reason, 'max-age-cap');
  assert.equal(planNextWarm(request(299_000)).reason, 'deadline-missed');
  assert.throws(() => warmingConfig({ warmExecSec: -1 }), /warming/);
});

/* Most turns arrive immediately. Among sessions still silent after 270s,
   the fitted next arrival is at 300s. No router or clock doubles. */
const samples = observations(0, 0, 0, 0, 0, 0, 0, 0, 300);
const model = fitWireGapModel(samples);
const opts = { profile, settings, model, sessionWaitBudgetSec: 1 };
const replay = (turns: WireReplayTurn[]) => {
  const events: WireReplayEvent[] = [];
  const bill = replayWireSession({ ...opts, turns, fixed: { route: 'live' }, warming: {}, onTurn: e => events.push(e) });
  const real = events.reduce((sum, e) => sum + e.committed.priced.expectedCost, 0);
  near(real + bill.warmCostUsd, bill.totalCostUsd);
  assert.equal(bill.totalTokens, bill.readTokens + bill.writeTokens + bill.ordinaryTokens);
  return { events, bill };
};

test('first and trailing pings cost money even if no request returns; only opt-in warms', () => {
  const turns = [turn(0)];
  const base = replayWireSession({ ...opts, turns, fixed: { route: 'live' } });
  const { bill } = replay(turns);
  assert.equal(base.warmPings, 0);
  assert.equal(bill.warmPings, 1);
  assert.equal(bill.warmReadTokens, tokens);
  assert.equal(bill.warmWriteTokens, 0);
  assert.ok(bill.totalCostUsd > base.totalCostUsd);
  near(bill.totalCostUsd, base.totalCostUsd + bill.warmCostUsd);
  assert.equal(bill.wallHours, base.wallHours);
  assert.equal(bill.totalTokens, tokens);
});

test('arrivals cancel only unfired timers; in-flight pings delay one lineage without changing observed gaps', () => {
  for (const [at, pings, delay] of [[269_999, 1, 0], [270_000, 1, 0], [271_000, 2, 1], [272_000, 2, 0]]) {
    const { bill, events } = replay([turn(0), turn(at)]);
    assert.equal(bill.warmPings, pings, `arrival at ${at}ms`);
    assert.equal(bill.warmDelaySec, delay);
    near(events[1].priorIdleGapSec, at / 1000 - 1);
    assert.equal(events[1].submittedMs, at + delay * 1000);
    assert.equal(bill.waitSecTotal, 0);
  }
  const { bill, events } = replay([turn(0), turn(271_000), turn(271_500, { lineageId: 'b' })]);
  assert.deepEqual(events.map(e => e.sourceIndex), [0, 2, 1]);
  assert.equal(bill.warmPings, 3);
  assert.equal(bill.wallHours, 273 / 3600);
});

test('warming bridges expiry only when the next prompt still matches', () => {
  const hit = replay([turn(0), turn(301_000)]);
  const miss = replay([turn(0), turn(301_000, { mutation: 'compaction', lcpTokensVsPrevSameSession: 0 })]);
  assert.equal(hit.bill.readTokens, tokens);
  assert.equal(miss.bill.readTokens, 0);
  assert.equal(miss.bill.warmCostUsd, hit.bill.warmCostUsd);
});

const cli = async (root: string, turns: WireReplayTurn[]) => {
  const input = path.join(root, 'turns.ndjson'), output = path.join(root, 'out');
  writeFileSync(input, turns.map(t => JSON.stringify(t)).join('\n'));
  let start = 0;
  const training = samples.map(({ nextIdleGapSec }) => {
    const t = turn(start);
    start = t.endMs + 1000 * nextIdleGapSec!;
    return t;
  });
  for (const at of [start, start + 1000]) training.push(turn(at, { stepTrigger: 'user' }));
  const { args } = await fitCliPrior(root, training);
  execFileSync(process.execPath, ['--import', 'tsx', path.resolve('scripts/simulate-public-cache.ts'),
    `--input=${input}`, `--out=${output}`, ...args, '--wire-prior-n=0', `--profiles=${profile.id}`,
    '--policies=live-default,wire-gap,wire-gap-warm', '--session-wait-budget-sec=1', '--tier-wait=batch:600', '--emit-turns=all']);
  const summary = JSON.parse(readFileSync(path.join(output, 'summary.json'), 'utf8')).policies;
  const rows = readFileSync(path.join(output, 'turns.ndjson'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  return { summary, rows };
};

test('CLI charges every session exactly once and reports delays and test-only spend separately', async t => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'wire-warm-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sessions = ['warm-6', 'warm-1', 'warm-7'];
  assert.ok(!sessionInTrain(sessions[0]) && sessionInTrain(sessions[1]));
  const turns = sessions.flatMap(session => [turn(0, { session }), turn(271_000, { session })]);
  const { summary: [live, base, warm], rows } = await cli(root, turns);
  const bill = replayWireSession({ ...opts, turns: turns.slice(0, 2), warming: {} });
  assert.equal(live.warmCount + base.warmCount, 0);
  assert.ok(bill.warmPings > 0);
  assert.equal(warm.warmCount, sessions.length * bill.warmPings);
  near(warm.costUsd, sessions.length * bill.totalCostUsd);
  near(warm.warmCostUsd, sessions.length * bill.warmCostUsd);
  near(warm.testWarmCostUsd, sessions.filter(s => !sessionInTrain(s)).length * bill.warmCostUsd);
  assert.equal(warm.warmDelaySec, sessions.length * bill.warmDelaySec);
  const actual = rows.filter(r => r.policy === 'wire-gap-warm');
  assert.equal(actual.length, turns.length);
  near(actual.reduce((sum, r) => sum + r.costUsd, 0) + warm.warmCostUsd, warm.costUsd);
});
