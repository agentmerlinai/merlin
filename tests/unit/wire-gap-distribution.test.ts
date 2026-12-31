import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OnlineWireGapLearner, WireSampleExtractor } from '../../apps/web/src/data/wire-gap-learn.ts';
import {
  accumulateWireGapCounts, fineTuneWireGapModelData, fitWireGapModel, wireGapModelFromData,
  wireGapModelToData, type WireGapSample, type WireGapModelData,
} from '../../apps/web/src/data/wire-router.ts';
import { runTrainWireModel } from '../../scripts/train-wire-model.ts';

const fast = { trigger: 'tool', priorGapBand: 0, cadenceBand: 0 } as const;
const slow = { ...fast, priorGapBand: 3 };
const observations = (...gaps: (number | null)[]) => gaps.map(nextIdleGapSec => ({ ...fast, nextIdleGapSec }));
const priorOf = (samples: WireGapSample[]) => wireGapModelToData(accumulateWireGapCounts(samples), { priorN: 0 }, {
  createdAt: '2026-12-31', sources: [], split: 'all',
});
const turn = (sessionId: string, arrivalMs: number) => ({
  sessionId, lineageId: 'a', arrivalMs, responseEndMs: arrivalMs + 1000, trigger: fast.trigger,
});
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-10, `${x} != ${y}`);

test('equality misses, a zero gap stays at zero, and tails end on both lookup paths', () => {
  const model = fitWireGapModel(observations(0, 300, 43200, 700000, null));
  for (const context of [fast, fast.trigger]) {
    const law = model.distribution(context);
    assert.equal(law.survival(0), 1);
    assert.equal(law.survival(0.001), 0.75);
    assert.equal(law.survival(300), 0.75);
    assert.equal(law.survival(300.001), 0.5);
    assert.equal(law.survival(43200), 0.5);
    assert.equal(law.survival(700000), 0.25);
    assert.equal(law.survival(700001), 0);
    assert.equal(law.meanSec, (300 + 43200 + 700000) / 4);
    assert.deepEqual([0, 0.25, 0.5, 0.75, 1].map(law.quantile), [0, 0, 300, 43200, 700000]);
    assert.throws(() => law.quantile(NaN), /quantile/);
  }
});

test('quantiles, mean, survival and the expert blend describe the same distribution', () => {
  const prior = priorOf([...observations(3), { ...slow, nextIdleGapSec: 300 }]);
  const learner = new OnlineWireGapLearner(prior);
  const model = learner.expertBlendedModelSnapshot();
  const warm = model.distribution(fast), cold = model.distribution('tool');
  near(cold.meanSec, (3 + 300) / 2);
  near(warm.meanSec, (3 + cold.meanSec) / 2);
  near(warm.quantile(0.375), 3);
  near(warm.survival(3), 0.625);
  near(warm.quantile(0.8), 300);
  near(cold.quantile(0.6), 300);
  near(model.lookupMissProb(fast, 3), warm.survival(3));
  near(model.lookupTriggerSurvival('tool', 3), cold.survival(3));
});

test('fractional cells stay normalized, empty cells back off and no gaps cannot imply infinite silence', () => {
  const prior = priorOf([...observations(5, 30), { ...slow, nextIdleGapSec: 1800 }]);
  const local = accumulateWireGapCounts([{ ...fast, trigger: 'user', nextIdleGapSec: 300 }]);
  const data = fineTuneWireGapModelData(prior, local, { priorStrength: 0.001 });
  const { model } = wireGapModelFromData(data);
  for (const f of [fast, slow]) near(model.lookupMissProb(f, 0.001), 1);
  near(model.distribution(fast).meanSec, 17.5);
  near(model.distribution('tool').meanSec, (5 + 30 + 1800) / 3);
  data.counts.cells['full:tool|0|1'] = { n: 0, hist: data.counts.cells.all.hist.map(() => 0) };
  near(wireGapModelFromData(data).model.distribution({ ...fast, cadenceBand: 1 }).meanSec, 17.5);
  const ended = fitWireGapModel(observations(null));
  assert.equal(ended.terminalProbability('tool'), 1);
  assert.throws(() => ended.distribution(fast), /without nonterminal/);
});

test('old count semantics are rejected before serving or learning', () => {
  const bad = { ...priorOf(observations(1)), schemaVersion: 2 } as unknown as WireGapModelData;
  assert.throws(() => wireGapModelFromData(bad), /schemaVersion/);
  assert.throws(() => new OnlineWireGapLearner(bad), /schemaVersion/);
});

test('lineage age crosses every exit band after cadence saturates; current gap is separate', () => {
  const extractor = new WireSampleExtractor();
  const samples = Array.from({ length: 66 }, (_, i) => turn('a', i * 2000 + (i > 63 ? 400000 : 0)))
    .flatMap(t => extractor.observe(t));
  assert.deepEqual(samples.map(s => s.turnIndex), Array.from({ length: 65 }, (_, i) => i));
  assert.equal(samples[64].priorGapBand, 2);
  assert.equal(samples[64].cadenceBand, 0);
  const model = fitWireGapModel(samples.map(s => ({ ...s, nextIdleGapSec: [4, 64].includes(s.turnIndex ?? 0) ? null : 1 })), { priorN: 0 });
  assert.deepEqual([3, 4, 15, 16, 63, 64].map(age => model.terminalProbability('tool', age)), [0, 1/12, 1/12, 0, 0, 1]);
});

test('expert updates use the local forecast from before the label, even across interleaved traffic', () => {
  const learner = new OnlineWireGapLearner(priorOf([...observations(1), { ...slow, nextIdleGapSec: 300 }]), { priorStrength: 2, expertLearningRate: 1 });
  learner.observe(turn('train', 0));
  learner.observe(turn('train', 301000));
  learner.observe(turn('a', 0));
  const weight = learner.stats.fullExpertWeight;
  const predicted = learner.expertBlendedModelSnapshot().lookupMissProb(fast, 15);
  near(predicted, weight * 0.5 + (1 - weight) * 2/3);
  learner.observe(turn('b', 0));
  learner.observe(turn('b', 2000));
  const before = learner.stats.fullExpertWeight;
  learner.observe(turn('a', 301000));
  // The 300s label misses at 15, 60 and exactly 300s. Both experts agree at 1800s.
  const gradient = 3 * 2 * (predicted - 1) * (0.5 - 2/3) * weight * (1 - weight);
  near(learner.stats.fullExpertWeight, 1 / (1 + (1 - before) / before * Math.exp(gradient)));
});

test('clock overlap serializes at zero; negative, reversed or missing clocks fail', async t => {
  const extractor = new WireSampleExtractor();
  extractor.observe(turn('a', 0));
  assert.equal(extractor.observe(turn('a', 500))[0].nextIdleGapSec, 0);
  assert.throws(() => extractor.observe(turn('a', 499)), /clock/);
  assert.throws(() => extractor.observe(turn('b', -1)), /clock/);
  assert.throws(() => extractor.observe({ ...turn('b', 10), responseEndMs: 9 }), /clock/);
  const dir = mkdtempSync(join(tmpdir(), 'wire-clock-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'turns.ndjson'), JSON.stringify({ session: 's', startMs: null, endMs: 10 }));
  await assert.rejects(runTrainWireModel(['--mode=pretrain', `--sources=x=${dir}`, `--out=${dir}/model.json`]), /startMs/);
});
