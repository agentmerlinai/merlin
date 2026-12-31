/* node --import tsx scripts/diagnose-oxford.ts FI16_DIR PI_LOCAL_DIR > apps/web/src/data/oxford-results/diagnosis.json
   Full default Oxford test sessions, not the smaller train-prior sensitivity sample. Never emit identifiers. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { replayWireSession, wireTriggerOf, type WireReplayEvent } from '../apps/web/src/data/wire-eval.ts';
import { addWireGapSample, emptyWireGapCounts, wireGapModelFromData, wireGapModelToData } from '../apps/web/src/data/wire-router.ts';
import type { OxfordForecast } from '../apps/web/src/data/oxford-forecast.ts';
import { forEachWireSample } from './train-wire-model.ts';
import { sample, sliceIds, type Trace } from './lib/routing-input.ts';
import { matrix, sha256, sourceOf } from './oxford-replay.ts';
import { fixedArms, policy } from './oxford-session.ts';
import { metadata, rows } from '../apps/web/src/data/oxford-results/b4.json';

const paths = { fi16: process.argv[2], 'pi-local': process.argv[3] };
const fit = async (target: Trace['source']) => {
  const fold = metadata.folds[target];
  const source = target === 'fi16' ? 'pi-local' : 'fi16';
  const url = new URL(`../apps/web/src/data/oxford-results/forecast-${target}.json`, import.meta.url);
  const forecast = JSON.parse(readFileSync(url, 'utf8')) as OxfordForecast;
  assert.equal(sha256(forecast), fold.forecastSha256);
  const counts = emptyWireGapCounts();
  const { turns, sessionIds } = await forEachWireSample(paths[source], 'all', s => addWireGapSample(counts, s));
  const sources = [{ id: source, label: source, sessions: sessionIds.size, turns }];
  const data = wireGapModelToData(counts, fold.config, { createdAt: new Date().toISOString(), split: 'all', sources });
  const { schemaVersion, config, counts: sorted } = data;
  assert.equal(sha256({ schemaVersion, config, counts: sorted }), fold.modelSha256);
  return { model: wireGapModelFromData(data).model, forecast };
};
const { traces, datasetSha256 } = await sample(paths, { split: 'test', turns: Number.MAX_SAFE_INTEGER, seed: 'all' });
assert.deepEqual(datasetSha256, metadata.datasetSha256);
assert.deepEqual(policy, metadata.policy);
const cellFor = (provider: string) => {
  const cell = matrix.find(c => c.scenario === '3h' && c.profile.provider === provider);
  assert(cell);
  return cell;
};
const gpt = cellFor('OpenAI'), sonnet = cellFor('Anthropic');
const totals = () => ({ turns: 0, reads: 0, writes: 0, ordinary: 0, readAndWrite: 0, partialPrior: 0,
  readUsd: 0, writeUsd: 0, outputUsd: 0, ordinaryUsd: 0, usd: 0, actions: {} as Record<string, number> });
type Total = ReturnType<typeof totals>;
const record = (a: Total, { committed: c }: WireReplayEvent, prior: number) => {
  const { readTokens, writeTokens, ordinaryTokens } = c.outcome;
  const { expectedCost, breakdown: b, tier } = c.priced;
  const action = [tier.id, c.facts.writeId ?? 'default', c.facts.staticWriteId].filter(Boolean).join('-');
  a.actions[action] = (a.actions[action] ?? 0) + 1;
  a.turns++;
  a.reads += readTokens; a.writes += writeTokens; a.ordinary += ordinaryTokens;
  a.readAndWrite += Number(readTokens > 0 && writeTokens > 0);
  // A new suffix alone is not a loss of coverage of the previous request.
  a.partialPrior += Number(readTokens > 0 && readTokens < prior);
  a.readUsd += b.cacheRead; a.writeUsd += b.cacheWrite;
  a.outputUsd += b.output; a.ordinaryUsd += b.ordinary;
  assert(Math.abs(expectedCost - b.cacheRead - b.cacheWrite - b.output - b.ordinary) < 1e-8);
  return { usd: expectedCost, reads: readTokens, action, start: c.outcome.execStartMs, prefix: c.facts.prefixTokens };
};
type Row = ReturnType<typeof record>;
type Input = Parameters<typeof replayWireSession>[0];
const run = (input: Input, total: Total, arm?: string, strictBlocks = false) => {
  const fixed = arm ? fixedArms(input.profile)[arm] : undefined;
  if (arm) assert(fixed);
  const last = new Map<string, number>(), log: Row[] = [];
  const bill = replayWireSession({ ...input, settings: { ...input.settings!, strictBlocks }, fixed, onTurn(event) {
    const { lineageId, tot } = event.t;
    log[event.sourceIndex] = record(total, event, last.get(lineageId) ?? 0);
    last.set(lineageId, tot);
  } });
  total.usd += bill.totalCostUsd;
  return log;
};
const bucket = () => ({ turns: 0, extraReadTurns: 0, extraReadTokens: 0, oxfordMinus1h: 0, live5mMinus1h: 0 });
const anthropic = { oxford: totals(), live5m: totals(), live1h: totals(), byStartGap: {} as Record<string, ReturnType<typeof bucket>> };
const analyzeAnthropic = (input: Input) => {
  const x = run(input, anthropic.oxford), short = run(input, anthropic.live5m, 'live-default'), long = run(input, anthropic.live1h, 'live-1h');
  const last = new Map<string, number>();
  for (const [i, t] of input.turns.entries()) {
    const prev = last.get(t.lineageId), now = short[i].start;
    last.set(t.lineageId, now);
    const gap = prev === undefined ? 'first' : now - prev < 300000 ? '<5m' : now - prev < 3600000 ? '5m–<1h' : '>=1h';
    const b = anthropic.byStartGap[`${gap} ${wireTriggerOf(t)}`] ??= bucket();
    b.turns++;
    b.extraReadTurns += Number(long[i].reads > short[i].reads);
    b.extraReadTokens += long[i].reads - short[i].reads;
    b.oxfordMinus1h += x[i].usd - long[i].usd;
    b.live5mMinus1h += short[i].usd - long[i].usd;
  }
};
const comparison = () => ({ baseline: totals(), strict: totals(), strictLive: totals(), strictMixed: totals(),
  changedActions: 0, reducedPrefix: 0, lostReadTurns: 0, zeroedReads: 0, lostReadTokens: 0 });
const analyzeOpenAI = (input: Input, a: ReturnType<typeof comparison>) => {
  const base = run(input, a.baseline), strict = run(input, a.strict, undefined, true);
  run(input, a.strictLive, 'live-default', true);
  run(input, a.strictMixed, 'live-30m-12h', true);
  for (const [i, s] of strict.entries()) {
    const b = base[i];
    a.changedActions += Number(b.action !== s.action);
    a.reducedPrefix += Number(b.prefix > s.prefix);
    a.lostReadTurns += Number(b.reads > s.reads);
    a.zeroedReads += Number(b.reads > 0 && !s.reads);
    a.lostReadTokens += b.reads - s.reads;
  }
};
const verify = (slice: string, cell: typeof gpt, usd: number) => {
  const row = rows.find(r => r.scenario === cell.scenario && r.profileId === cell.profile.id && r.slice === slice);
  assert.equal(Number(usd.toFixed(6)), row?.test.arms.oxford.usd);
};
const folds = { fi16: await fit('fi16'), 'pi-local': await fit('pi-local') };
const openai = sliceIds.map(slice => {
  const result = comparison();
  for (const trace of traces.filter(t => t.slice === slice)) {
    const input = { ...policy, ...folds[sourceOf(slice)], turns: trace.turns };
    analyzeOpenAI({ ...input, ...gpt }, result);
    if (slice === 'pi-fi16') analyzeAnthropic({ ...input, ...sonnet });
  }
  verify(slice, gpt, result.baseline.usd);
  return { slice, ...result };
});
verify('pi-fi16', sonnet, anthropic.oxford.usd);
const mean = (value: (r: typeof openai[number]) => number) => openai.reduce((n, r) => n + value(r), 0) / openai.length;
const readShare = (t: Total) => t.reads / (t.reads + t.writes + t.ordinary);
const macro = {
  baseReadPct: 100 * mean(r => readShare(r.baseline)), strictReadPct: 100 * mean(r => readShare(r.strict)),
  strictSavingPct: 100 * mean(r => 1 - r.strict.usd / r.strictLive.usd),
  strictMixedSavingPct: 100 * mean(r => 1 - r.strictMixed.usd / r.strictLive.usd),
};
const round = (_: string, v: unknown) => typeof v === 'number' ? Number(v.toFixed(6)) : v;
console.log(JSON.stringify({ anthropic, openai, macro }, round, 2));
