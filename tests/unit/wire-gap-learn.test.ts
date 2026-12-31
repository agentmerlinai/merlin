/* External contracts of generic sample extraction, online incremental
   fine-tuning (no lookahead, no premature terminal labels, bounded memory),
   and dataset-aware training CLI (overlap guard, train-split isolation).
   Uses real temp files and real module code paths (no mocks). */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  OnlineWireGapLearner, WireSampleExtractor,
  type WireTurnEvent,
} from '../../apps/web/src/data/wire-gap-learn.ts';
import {
  accumulateWireGapCounts, compileWireGapModel, fineTuneWireGapModelData, wireGapModelFromData,
  wireGapModelToData, type WireGapSample,
} from '../../apps/web/src/data/wire-router.ts';
import { sessionInTrain } from '../../scripts/lib/wire-telemetry-io.ts';
import { runTrainWireModel } from '../../scripts/train-wire-model.ts';

const event = (sessionId: string, lineageId: string, arrivalMs: number, responseEndMs: number, user = false): WireTurnEvent => ({
  sessionId, lineageId, arrivalMs, responseEndMs, trigger: user ? 'user' : 'tool',
});

const canonicalLine = (t: WireTurnEvent, step: number): string => JSON.stringify({
  session: t.sessionId, lineageId: t.lineageId, step, startMs: t.arrivalMs, endMs: t.responseEndMs,
  tot: 10_000, out: 500, diagCached: 0, staticPrefixTokens: 5_000,
  mutation: null, mutationCause: null, stepTrigger: t.trigger, lcpTokensVsPrevSameSession: 0, harness: 'test',
});

const writeCanonical = (dir: string, events: readonly WireTurnEvent[]): void => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'turns.ndjson'), events.map((t, i) => canonicalLine(t, i)).join('\n') + '\n');
};

const sessionStream = (sessionId: string, branches: number, turnsPerBranch: number, seedMs: number): WireTurnEvent[] => {
  const out: WireTurnEvent[] = [];
  for (let b = 0; b < branches; b += 1) {
    let ms = seedMs + b * 1_000_000;
    for (let i = 0; i < turnsPerBranch; i += 1) {
      const gapMs = (i % 5 + 1) * 30_000 + b * 1_000;
      const start = ms + gapMs;
      out.push(event(sessionId, `${sessionId}-br${b}`, start, start + 10_000, i % 7 === 0));
      ms = start + 10_000;
    }
  }
  return out.sort((a, b) => a.arrivalMs - b.arrivalMs);
};

const sortSamples = (samples: readonly WireGapSample[]): string[] =>
  samples.map((s) => JSON.stringify(s)).sort();

const priorData = () => {
  const samples: WireGapSample[] = [];
  for (let i = 0; i < 200; i += 1) samples.push({ trigger: 'tool', priorGapBand: 1, cadenceBand: 0, nextIdleGapSec: 40 });
  for (let i = 0; i < 40; i += 1) samples.push({ trigger: 'user', priorGapBand: 2, cadenceBand: 1, nextIdleGapSec: 3_600 });
  return wireGapModelToData(accumulateWireGapCounts(samples), { priorN: 50 }, {
    createdAt: '2026-12-30T00:00:00.000Z', split: 'all',
    sources: [{ id: 'base', label: 'base', turns: 240, sessions: 4 }],
  });
};

test('extractor labels only observable gaps and is invariant to cross-session interleaving', () => {
  const s1 = sessionStream('s1', 2, 12, 1_000_000_000);
  const s2 = sessionStream('s2', 3, 10, 1_000_000_000);
  const grouped = new WireSampleExtractor();
  const fromGrouped: WireGapSample[] = [];
  for (const ev of [...s1, ...s2]) fromGrouped.push(...grouped.observe(ev));
  fromGrouped.push(...grouped.flushAll());

  // Zip-interleave two sessions (simulates concurrent live traffic).
  const interleaved = new WireSampleExtractor();
  const fromMixed: WireGapSample[] = [];
  const maxLen = Math.max(s1.length, s2.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (i < s1.length) fromMixed.push(...interleaved.observe(s1[i]!));
    if (i < s2.length) fromMixed.push(...interleaved.observe(s2[i]!));
  }
  assert.ok(fromMixed.length === s1.length + s2.length - 5, 'only final pending turn per lineage awaits session close');
  fromMixed.push(...interleaved.flushAll());

  assert.deepEqual(sortSamples(fromMixed), sortSamples(fromGrouped), 'interleaved sessions yield identical labelled samples');
  assert.deepEqual(sortSamples(new WireSampleExtractor().flushAll()), []);
  const nonNull = fromGrouped.filter((s) => s.nextIdleGapSec !== null).length;
  const terminals = fromGrouped.filter((s) => s.nextIdleGapSec === null).length;
  assert.equal(terminals, 5, 'exactly one terminal label per open lineage on close');
  assert.equal(nonNull, s1.length + s2.length - 5, 'every non-final turn gets a real gap label');

  // Explicit close is idempotent and scoped to one session.
  const scoped = new WireSampleExtractor();
  for (const ev of s1) scoped.observe(ev);
  assert.equal(scoped.closeSession('s1').length, 2);
  assert.equal(scoped.closeSession('s1').length, 0);
});

test('train-split filter in extractor never leaks excluded sessions into state', () => {
  const trainEv = sessionStream('train-s', 1, 8, 5_000_000);
  assert.equal(sessionInTrain('train-s'), sessionInTrain('train-s'), 'hash deterministic');
  const ex = new WireSampleExtractor({ includeSession: () => false });
  for (const ev of trainEv) assert.deepEqual(ex.observe(ev), []);
  assert.equal(ex.openLineages, 0);
  assert.deepEqual(ex.flushAll(), []);
});

test('online fine-tuner matches batch fine-tune after session close and has no lookahead', () => {
  const prior = priorData();
  const s1 = sessionStream('os-1', 2, 20, 1_000_000_000);
  const s2 = sessionStream('os-2', 1, 15, 1_100_000_000);
  const online = new OnlineWireGapLearner(prior, { priorStrength: 1_000 });
  const ex = new WireSampleExtractor();
  const batchSamples: WireGapSample[] = [];

  for (const ev of [...s1, ...s2]) {
    online.observe(ev);
    batchSamples.push(...ex.observe(ev));
  }
  const earlyModel = online.modelSnapshot();
  const earlyProbes = probeModel(earlyModel);
  // Feed future events with radically different gaps; already-returned snapshot must not change.
  for (let i = 0; i < 50; i += 1) online.observe(event('future', 'future-br', 9_000_000_000 + i * 50_000_000, 9_000_000_000 + i * 50_000_000 + 1_000));
  assert.deepEqual(probeModel(earlyModel), earlyProbes, 'previously returned model snapshot is immutable');

  const online2 = new OnlineWireGapLearner(prior, { priorStrength: 1_000 });
  const ex2 = new WireSampleExtractor();
  const batch2: WireGapSample[] = [];
  for (const ev of [...s1, ...s2]) {
    online2.observe(ev);
    batch2.push(...ex2.observe(ev));
  }
  online2.closeSession('os-1');
  online2.closeSession('os-2');
  batch2.push(...ex2.closeSession('os-1'), ...ex2.closeSession('os-2'));
  assert.equal(online2.stats.openLineages, 0);
  const expectedData = fineTuneWireGapModelData(prior, accumulateWireGapCounts(batch2), { priorStrength: 1_000 });
  assert.deepEqual(probeModel(online2.modelSnapshot()), probeModel(wireGapModelFromData(expectedData).model), 'online learner and batch fine-tune produce identical models');
});

const probeModel = (m: ReturnType<typeof compileWireGapModel>): number[] => {
  const out = [m.terminalProbability('user'), m.terminalProbability('tool')];
  for (const trigger of ['user', 'tool'] as const) {
    for (const pg of [0, 1, 2, 3]) for (const life of [1, 30, 120, 600, 3600]) out.push(m.lookupMissProb({ trigger, priorGapBand: pg, cadenceBand: 0 }, life));
  }
  return out;
};

test('online learner enforces open-lineage cap without fabricating terminal samples', () => {
  const learner = new OnlineWireGapLearner(priorData(), { priorStrength: 1_000, maxOpenLineages: 3 });
  for (let i = 0; i < 10; i += 1) learner.observe(event(`cap-s${i}`, `cap-l${i}`, i * 60_000, i * 60_000 + 5_000));
  assert.ok(learner.stats.openLineages <= 3);
  assert.equal(learner.stats.evictedUnlabelled, 7);
  assert.equal(learner.stats.localSamples, 0, 'evicted unlabelled tails never counted as terminal observations');
});

test('training CLI rejects overlapping datasets, guards train split, and round-trips model JSON', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'wire-train-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const findSession = (wantTrain: boolean): string => {
    for (let i = 0; i < 100; i += 1) {
      const s = `sess-${wantTrain ? 'tr' : 'te'}-${i}`;
      if (sessionInTrain(s) === wantTrain) return s;
    }
    throw new Error('no session found for split');
  };
  const trainSess = findSession(true);
  const testSess = findSession(false);
  const srcAEvents = [...sessionStream(trainSess, 1, 12, 1_000_000), ...sessionStream(testSess, 1, 10, 3_000_000)];
  const srcBEvents = sessionStream('other-source-sess', 1, 15, 2_000_000);
  writeCanonical(path.join(root, 'a'), srcAEvents);
  writeCanonical(path.join(root, 'b'), srcBEvents);

  const pre = await runTrainWireModel([
    '--mode=pretrain', '--sources=fi=' + path.join(root, 'a') + ',pi=' + path.join(root, 'b'),
    '--out=' + path.join(root, 'prior.json'),
  ]);
  assert.equal(pre.data.provenance.sources.length, 2);
  assert.deepEqual(wireGapModelFromData(pre.data).model.cellsBuilt > 0, true);

  // Source C repeats a session ID from source A (simulates fi5w subset of FI16).
  writeCanonical(path.join(root, 'c'), sessionStream(trainSess, 1, 4, 1_000_000));
  await assert.rejects(
    runTrainWireModel(['--mode=pretrain', `--sources=fi=${path.join(root, 'a')},dup=${path.join(root, 'c')}`, `--out=${path.join(root, 'dup.json')}`]),
    /overlaps source\(s\) fi/,
  );

  // Fine-tune with split=train on srcA vs srcA-with-different-test-turns: weights must be identical.
  const extraTestEvents = sessionStream(testSess, 1, 25, 50_000_000);
  writeCanonical(path.join(root, 'a-mut-test'), [...srcAEvents.slice(0, 12), ...extraTestEvents]);
  const priorPath = path.join(root, 'prior.json');
  const ft1 = await runTrainWireModel([
    '--mode=finetune', `--prior=${priorPath}`, `--telemetry=${path.join(root, 'a')}`,
    '--prior-strength=500', `--out=${path.join(root, 'ft1.json')}`,
  ]);
  const ft2 = await runTrainWireModel([
    '--mode=finetune', `--prior=${priorPath}`, `--telemetry=${path.join(root, 'a-mut-test')}`,
    '--prior-strength=500', `--out=${path.join(root, 'ft2.json')}`,
  ]);
  assert.deepEqual(ft1.data.counts, ft2.data.counts, 'mutating held-out test sessions never alters train-only fine-tuned weights');
  assert.deepEqual(ft1.data.config, ft2.data.config);
});

test('expert-blended snapshot shifts weight toward marginal expert under regime shift and stays monotone/immutable', () => {
  const samples: WireGapSample[] = [];
  for (let i = 0; i < 200; i += 1) {
    samples.push({ trigger: 'tool', priorGapBand: 0, cadenceBand: 0, turnIndex: 0, nextIdleGapSec: 3 });
    samples.push({ trigger: 'tool', priorGapBand: 2, cadenceBand: 2, turnIndex: 4, nextIdleGapSec: 900 });
  }
  const prior = wireGapModelToData(accumulateWireGapCounts(samples), { priorN: 1 }, {
    createdAt: '2026-12-31T00:00:00.000Z', split: 'all', sources: [{ id: 'syn', label: 'syn', turns: samples.length, sessions: 1 }],
  });
  const learner = new OnlineWireGapLearner(prior, { priorStrength: 1_000, expertLearningRate: 5 });
  const w0 = learner.stats.fullExpertWeight;
  assert.equal(w0, 0.5);

  let turnStart = 10_000_000;
  for (let i = 0; i < 60; i += 1) {
    // Prior gaps that land in (pg=0, cb=0) band but now have long 900s next gaps.
    const arrival = turnStart + 3_000;
    learner.observe({ sessionId: `s${i}`, lineageId: `l${i}`, arrivalMs: arrival - 20_000, responseEndMs: arrival - 1_000, trigger: 'tool' });
    learner.observe({ sessionId: `s${i}`, lineageId: `l${i}`, arrivalMs: arrival + 600_000, responseEndMs: arrival + 612_000, trigger: 'tool' });
    learner.closeSession(`s${i}`);
  }
  assert.ok(learner.stats.fullExpertWeight < w0 - 0.05, `weight shifts away from full expert when its cell fails (${w0} -> ${learner.stats.fullExpertWeight})`);

  const blended = learner.expertBlendedModelSnapshot();
  const before = probeModel(blended);
  for (let i = 60; i < 100; i += 1) {
    learner.observe({ sessionId: `z${i}`, lineageId: `zl${i}`, arrivalMs: i * 1e7, responseEndMs: i * 1e7 + 1000, trigger: 'tool' });
  }
  assert.deepEqual(probeModel(blended), before, 'previously returned blended snapshot never mutates');
  for (const f of [{ trigger: 'tool' as const, priorGapBand: 0, cadenceBand: 0 }, { trigger: 'user' as const, priorGapBand: 2, cadenceBand: 1 }]) {
    let prev = 1;
    for (const life of [1, 15, 60, 300, 1800, 3600]) {
      const p = blended.lookupMissProb(f, life);
      assert.ok(p >= 0 && p <= prev + 1e-12);
      prev = p;
    }
  }
});

test('sample extractor assigns lineage turnIndex to emitted samples', () => {
  const ex = new WireSampleExtractor();
  const mk = (ms: number) => ({ sessionId: 's', lineageId: 'l', arrivalMs: ms, responseEndMs: ms + 1000, trigger: 'tool' as const });
  assert.deepEqual(ex.observe(mk(0)), []);
  const s1 = ex.observe(mk(10_000));
  const s2 = ex.observe(mk(25_000));
  const s3 = ex.closeSession('s');
  assert.equal(s1[0]!.turnIndex, 0);
  assert.equal(s2[0]!.turnIndex, 1);
  assert.equal(s3[0]!.turnIndex, 2);
});
