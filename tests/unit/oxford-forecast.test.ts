import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import {
  forecastTransition, forecastWireTurn, type OxfordForecast,
} from '../../apps/web/src/data/oxford-forecast.ts';
import type { WireReplayTurn } from '../../apps/web/src/data/wire-eval.ts';
import pooled from '../../apps/web/src/data/oxford-results/forecast.json' with { type: 'json' };
import fi from '../../apps/web/src/data/oxford-results/forecast-fi16.json' with { type: 'json' };
import pi from '../../apps/web/src/data/oxford-results/forecast-pi-local.json' with { type: 'json' };
import { fitOxfordForecasts } from '../../scripts/fit-oxford-forecast.ts';
import { sessionInTrain } from '../../scripts/lib/wire-telemetry-io.ts';

const current: WireReplayTurn = {
  session: 'private', lineageId: 'a', harness: 'pi', step: 8, stepTrigger: 'user', startMs: 100, endMs: 400,
  tot: 10_000, out: 1_000, diagCached: 400, staticPrefixTokens: 2_000, roleTokens: { system: 2_000, user: 6_000 },
  mutation: 'mutation', mutationCause: 'compaction', lcpTokensRawO200k: 64, lcpTokensVsPrevSameSession: 64,
};
const estimates = { submittedMs: 800, outEst: 30, durMsEst: 100 };

test('append predicts from completed history, not the pending response or prior reset', () => {
  const append = forecastTransition(pooled as OxfordForecast, 'user', 0.5);
  assert.equal(append.kind, 'append');
  const turn = forecastWireTurn(current, append, estimates);
  assert.deepEqual(turn, forecastWireTurn({ ...current, endMs: 9_000, out: 2, diagCached: 0 }, append, estimates));
  assert.deepEqual(turn, {
    session: current.session, lineageId: 'a', harness: 'pi', step: 9, stepTrigger: append.next,
    startMs: 800, endMs: 900, tot: current.tot + append.growth, out: 30, diagCached: 0,
    staticPrefixTokens: 2_500, lcpTokensVsPrevSameSession: 8_000, mutation: 'append', mutationCause: null,
  });
  const later = forecastWireTurn(turn, append, estimates);
  assert.equal(later.lcpTokensVsPrevSameSession, turn.tot);
  assert.equal(later.staticPrefixTokens, turn.staticPrefixTokens);
});

const checkQuantiles = (model: OxfordForecast, trigger: 'user' | 'tool') => {
  const { outcomes, count } = model.transitions[trigger];
  let rank = 0;
  for (const outcome of outcomes) {
    const q = (rank + outcome.count / 2) / count;
    assert.deepEqual(forecastTransition(model, trigger, q), outcome);
    const turn = forecastWireTurn(current, outcome, estimates);
    assert.equal(turn.stepTrigger, outcome.next);
    if (outcome.kind === 'append') assert.ok(turn.tot > current.tot);
    else assert.equal(turn.lcpTokensVsPrevSameSession, 0);
    assert.equal(turn.mutationCause === 'compaction', outcome.kind === 'compaction');
    rank += outcome.count;
  }
  assert.equal(rank, count);
  assert.deepEqual(forecastTransition(model, trigger, 0), outcomes[0]);
  assert.deepEqual(forecastTransition(model, trigger, 1), outcomes.at(-1));
  assert.throws(() => forecastTransition(model, trigger, NaN), RangeError);
};

test('published folds exclude their targets; bounded quantiles cover the joint counts', () => {
  assert.deepEqual([fi.target, pi.target, pooled.target], ['fi16', 'pi-local', 'pooled']);
  assert.deepEqual(fi.provenance.sources.map(s => s.source), ['pi-local']);
  assert.deepEqual(pi.provenance.sources.map(s => s.source), ['fi16']);
  assert.deepEqual(pooled.provenance.sources, [...pi.provenance.sources, ...fi.provenance.sources]);
  for (const trigger of ['user', 'tool'] as const) {
    assert.equal(pooled.transitions[trigger].count, fi.transitions[trigger].count + pi.transitions[trigger].count);
    for (const model of [pooled, fi, pi]) checkQuantiles(model as OxfordForecast, trigger);
  }
});

const fixture = (ctx: TestContext) => {
  const dir = mkdtempSync(join(tmpdir(), 'forecast-'));
  ctx.after(() => rmSync(dir, { recursive: true, force: true }));
  const sessions = Array.from({ length: 30 }, (_, i) => `private-${i}`);
  const [a, b] = sessions.filter(sessionInTrain);
  const held = sessions.find(s => !sessionInTrain(s))!;
  const trace = (session: string, growth: number) => [
    { ...current, session }, { ...current, session, lineageId: 'b' },
    { ...current, session, tot: current.tot + growth, stepTrigger: 'tool', mutation: 'append', mutationCause: null },
    { ...current, session, tot: 100 },
  ];
  const paths = { fi16: join(dir, 'fi.ndjson'), 'pi-local': join(dir, 'pi.ndjson') };
  const write = (file: string, rows: WireReplayTurn[]) => writeFileSync(file, rows.map(r => JSON.stringify(r)).join('\n'));
  write(paths.fi16, [...trace(a, 15), ...trace(held, 40)]);
  write(paths['pi-local'], trace(b, 30));
  return paths;
};

test('fit respects session split and lineage, never exposes paths or identifiers', async ctx => {
  const paths = fixture(ctx);
  const [all, targetFi] = await fitOxfordForecasts(paths);
  const [train, , targetPi] = await fitOxfordForecasts(paths, 'train');
  assert.equal(all.transitions.user.count, 3);
  assert.equal(train.transitions.user.count, 2);
  assert.deepEqual(targetPi.transitions.user.outcomes, [{ next: 'tool', kind: 'append', growth: 15, count: 1 }]);
  assert.equal(targetPi.transitions.tool.count, 1);
  assert.doesNotMatch(JSON.stringify(train), /private|ndjson/);
  writeFileSync(paths.fi16, `\n${JSON.stringify({ ...current, session: 'new' })}\n`, { flag: 'a' });
  assert.deepEqual((await fitOxfordForecasts(paths))[1], targetFi);
  await assert.rejects(fitOxfordForecasts({ ...paths, fi16: paths['pi-local'] }), /overlaps/);
});
