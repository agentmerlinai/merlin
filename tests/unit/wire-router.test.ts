import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WIRE_GAP_EDGES_SECONDS, compileWireGapModel, fineTuneWireGapModelData,
  fitWireGapModel, wireGateFromScores, wireCandidateKey, wireCandidates, wireGapFeatures,
  wireGapModelDataProblems, wireGapModelFromData, wireGapModelToData, accumulateWireGapCounts,
  type WireGapSample, type WireCandidateEval, type WireGapModel, type WireGapModelData,
} from '../../apps/web/src/data/wire-router.ts';
import { ALL } from '../../scripts/lib/replay-catalog.ts';

const candidate = (poolIndex: number, costNowUsd: number, queueWaitSec = 0): WireCandidateEval => ({
  poolIndex, costNowUsd, queueWaitSec, poolLivesAfterSec: [0, 0],
});

test('switching pools must beat the best incumbent by more than a fraction of this baseline turn', () => {
  const evals = [candidate(1, 1), candidate(0, 2), candidate(1, 0.5)];
  const snapshot = structuredClone(evals);
  const opts = { incumbentPool: 1, baselineIndex: 1, margin: 0.25 };
  for (const total of [5, 500]) {
    const scores = Object.freeze([total + 1, total - 0.5, total]);
    assert.deepEqual(wireGateFromScores(evals, scores, opts), {
      scores, bestIndex: 1, refIndex: 2, turnCostUsd: 2, gateScoreUsd: total - 0.5, chosenIndex: 2,
    });
    assert.equal(wireGateFromScores(evals, [total + 1, total - 0.51, total], opts).chosenIndex, 1);
  }
  assert.deepEqual(evals, snapshot);
});

test('no margin for a same-pool change or when the incumbent pool is unavailable', () => {
  const evals = [candidate(0, 1), candidate(0, 0.99)];
  for (const incumbentPool of [0, 1]) {
    const gate = wireGateFromScores(evals, [10, 9.99], { incumbentPool, baselineIndex: 0, margin: 0.5 });
    assert.equal(gate.chosenIndex, 1);
    assert.equal(gate.gateScoreUsd, 9.99);
  }
});

test('zero margin uses wait only to break economic ties', () => {
  const evals = [candidate(0, 1, 120), candidate(0, 1, 30), candidate(1, 1)];
  const opts = { incumbentPool: 0, baselineIndex: 0, margin: 0 };
  const tie = wireGateFromScores(evals, [3, 3, 3], opts);
  assert.equal(tie.refIndex, 1);
  assert.equal(tie.chosenIndex, 2);
  assert.equal(wireGateFromScores(evals, [3, 3, 3.001], opts).chosenIndex, 1);
  assert.equal(wireGateFromScores(evals, [3, 3, 3], { ...opts, margin: 0.02 }).chosenIndex, 0);
});

test('gate rejects missing candidates, invalid scores and invalid margins', () => {
  const evals = [candidate(0, 1)];
  const opts = { incumbentPool: 0, baselineIndex: 0, margin: 0 };
  assert.throws(() => wireGateFromScores([], [], opts), /candidates/);
  assert.throws(() => wireGateFromScores(evals, [], opts), /candidates/);
  assert.throws(() => wireGateFromScores(evals, [NaN], opts), /score/);
  assert.throws(() => wireGateFromScores(evals, [1], { ...opts, margin: -1 }), /margin/);
});

test('catalog candidates have one Live baseline and distinct route/write choices', () => {
  for (const profile of ALL.values()) {
    const { candidates, baselineIndex } = wireCandidates(profile, { includeStaticMixed: true });
    assert.equal(baselineIndex, 0);
    assert.deepEqual(candidates[0], { route: 'live' });
    assert.equal(new Set(candidates.map(wireCandidateKey)).size, candidates.length);
    for (const c of candidates) {
      assert.ok(profile.tiers.some(t => t.id === c.route), `${profile.id} supports ${c.route}`);
      assert.ok(c.route !== 'priority' && c.route !== 'ultrafast');
      assert.equal(c.writeEnabled, undefined);
      if (c.staticWriteId !== undefined) assert.notEqual(c.staticWriteId, c.writeId, profile.id);
    }
    const plain = wireCandidates(profile, { includeStaticMixed: false });
    assert.deepEqual(plain.candidates, candidates.filter(c => !c.staticWriteId));
  }
});

test('multiple write classes offer Live mixed and long, and Batch long', () => {
  const astra = ALL.get('openai-gpt-6.3-astra');
  assert.ok(astra);
  const { candidates } = wireCandidates(astra, { includeStaticMixed: true });
  const mixed = candidates.find(c => c.staticWriteId !== undefined);
  assert.ok(mixed?.writeId && mixed.route === 'live');
  for (const route of ['live', 'batch']) {
    assert.ok(candidates.some(c => c.route === route && c.writeId === mixed.staticWriteId));
  }
});

const tool = { trigger: 'tool', priorGapBand: 0, cadenceBand: 0 } as const;
const user = { trigger: 'user', priorGapBand: 3, cadenceBand: 2 } as const;
const samplesOf = (sample: WireGapSample, n: number) => Array.from({ length: n }, () => sample);
const syntheticSamples = [
  ...samplesOf({ ...tool, nextIdleGapSec: 5 }, 500),
  ...samplesOf({ ...user, nextIdleGapSec: 3600 }, 500),
  ...samplesOf({ ...user, nextIdleGapSec: null }, 50),
];

const assertSurvival = (lookup: (life: number) => number, thresholds = WIRE_GAP_EDGES_SECONDS) => {
  assert.equal(lookup(0), 1, 'zero remaining TTL always misses');
  let prev = 1;
  for (const life of thresholds) {
    const p = lookup(life);
    assert.ok(p >= 0 && p <= 1 && p <= prev + 1e-12, `survival at ${life}s: ${p} after ${prev}`);
    prev = p;
  }
};

test('wire survival separates user and tool silences and stays bounded and monotone', () => {
  const model = fitWireGapModel(syntheticSamples);
  assert.ok(model.lookupMissProb(user, 60) > 0.9);
  assert.ok(model.lookupMissProb(tool, 60) < 0.1);
  for (const f of [user, tool]) assertSurvival(life => model.lookupMissProb(f, life));
  assert.ok(model.terminalProbability('user') > model.terminalProbability('tool'));
  assert.ok(model.terminalProbability('user') < 0.5);
});

const priorUrl = new URL('../../apps/web/src/data/wire-gap-prior.json', import.meta.url);
const priorData = JSON.parse(readFileSync(priorUrl, 'utf8')) as WireGapModelData;

test('shipped prior loads with deduplicated sources and monotone survival', () => {
  assert.deepEqual(wireGapModelDataProblems(priorData), []);
  assert.deepEqual(priorData.provenance.sources.map(s => s.id), ['freeinference-16w', 'pi-local']);
  assert.ok(priorData.counts.globalN > 1_700_000 && priorData.counts.globalN < 1_800_000);
  assert.equal(priorData.provenance.split, 'all');
  const { model } = wireGapModelFromData(priorData);
  for (const trigger of ['user', 'tool'] as const) {
    const f = { trigger, priorGapBand: 1, cadenceBand: 0 };
    assert.ok(model.terminalProbability(trigger) > 0 && model.terminalProbability(trigger) < 1);
    assertSurvival(life => model.lookupMissProb(f, life));
  }
});

test('trigger marginal survival is monotone and distinct from fast and slow bands', () => {
  const { model } = wireGapModelFromData(priorData);
  for (const trigger of ['user', 'tool'] as const) {
    assertSurvival(life => model.lookupTriggerSurvival(trigger, life), [1, 15, 60, 300, 900, 1800, 3600, 10_000]);
  }
  const fastCell = model.lookupMissProb(tool, 30);
  const slowCell = model.lookupMissProb({ ...user, trigger: 'tool' }, 30);
  const marg = model.lookupTriggerSurvival('tool', 30);
  assert.ok(fastCell < marg && marg < slowCell);
});

test('wireGapFeatures are deterministic and banded', () => {
  const f = wireGapFeatures({ trigger: 'tool', priorIdleGapSec: 400, pastIdleGapsSec: [10, 100, 400] });
  assert.deepEqual(f, { trigger: 'tool', priorGapBand: 2, cadenceBand: 1 });
});

const modelData = (samples: WireGapSample[]) => wireGapModelToData(accumulateWireGapCounts(samples), { priorN: 50 }, {
  createdAt: '2026-12-31T00:00:00.000Z', split: 'all',
  sources: [{ id: 'synthetic', label: 'test', turns: samples.length, sessions: 1 }],
});

const richSamples = (): WireGapSample[] => {
  const out = [...syntheticSamples];
  const f = { ...tool, priorGapBand: 1, cadenceBand: 1 };
  for (let i = 0; i < 80; i++) out.push({ ...f, nextIdleGapSec: 20 + i * 7 }, { ...f, nextIdleGapSec: null });
  return out;
};

const probeGrid = (m: WireGapModel): number[] => {
  const out: number[] = [];
  for (const trigger of ['user', 'tool'] as const) {
    out.push(m.terminalProbability(trigger));
    for (const priorGapBand of [0, 1, 3]) {
      for (const cadenceBand of [0, 1, 2]) {
        for (const life of [1, 15, 60, 299, 300, 301, 900, 3600, 50_000]) {
          out.push(m.lookupMissProb({ trigger, priorGapBand, cadenceBand }, life));
        }
      }
    }
  }
  return out;
};

const roundTrip = (data: WireGapModelData) => JSON.parse(JSON.stringify(data)) as WireGapModelData;

test('model serialization round-trips bit-identically and rejects malformed data', () => {
  const samples = richSamples();
  const parsed = roundTrip(modelData(samples));
  assert.deepEqual(wireGapModelDataProblems(parsed), []);
  const loaded = wireGapModelFromData(parsed).model;
  const direct = compileWireGapModel(accumulateWireGapCounts(samples), parsed.config);
  assert.deepEqual(probeGrid(loaded), probeGrid(direct));
  const badHist = structuredClone(parsed);
  badHist.counts.cells.all.hist.pop();
  assert.ok(wireGapModelDataProblems(badHist).some(p => p.includes('hist length')));
  assert.throws(() => wireGapModelFromData(badHist), /invalid wire gap model data/);
  const badSum = structuredClone(parsed);
  badSum.counts.cells.all.n += 5;
  assert.ok(wireGapModelDataProblems(badSum).some(p => p.includes('sum(hist)')));
});

test('fine-tuning preserves an empty update and lets local data outweigh the prior', () => {
  const prior = modelData(richSamples());
  const priorModel = wireGapModelFromData(prior).model;
  const noLocal = fineTuneWireGapModelData(prior, accumulateWireGapCounts([]), { priorStrength: 5_000 });
  assert.deepEqual(probeGrid(wireGapModelFromData(noLocal).model), probeGrid(priorModel));
  const priorAt1 = priorModel.lookupMissProb(tool, 1);
  let prevMiss = priorAt1;
  for (const n of [50, 500, 5_000]) {
    const local = samplesOf({ ...tool, nextIdleGapSec: 0.5 }, n);
    const data = fineTuneWireGapModelData(prior, accumulateWireGapCounts(local), { priorStrength: 1_000 });
    assert.deepEqual(wireGapModelDataProblems(data), []);
    const { model } = wireGapModelFromData(roundTrip(data));
    assertSurvival(life => model.lookupMissProb(tool, life));
    const missAt1 = model.lookupMissProb(tool, 1);
    assert.ok(missAt1 <= prevMiss + 1e-12, 'more local 0.5s gaps cannot increase 1s misses');
    prevMiss = missAt1;
  }
  assert.ok(priorAt1 > 0.8 && prevMiss < 0.15 * priorAt1);
});

test('turn-indexed exit hazard uses age bands and rejects invalid indices and keys', () => {
  const samples: WireGapSample[] = [];
  const f = { ...tool, priorGapBand: 1, cadenceBand: 1 };
  for (let i = 0; i < 300; i++) {
    samples.push({ ...f, turnIndex: 2, nextIdleGapSec: i < 270 ? null : 30 });
    samples.push({ ...f, turnIndex: 70, nextIdleGapSec: i < 30 ? null : 30 });
  }
  const hazard = (turn?: number) => model.terminalProbability('tool', turn);
  const model = fitWireGapModel(samples);
  assert.ok(hazard(2) > hazard(70));
  assert.equal(hazard(0), hazard(3));
  assert.ok(Math.abs(hazard() - (hazard(2) + hazard(70)) / 2) < 0.1);
  for (const turnIndex of [-1, 1.5]) assert.throws(() => accumulateWireGapCounts([{ ...f, turnIndex, nextIdleGapSec: 5 }]), /turnIndex/);
  const data = modelData(samples);
  assert.deepEqual(wireGapModelDataProblems(data), []);
  assert.ok(wireGapModelDataProblems({ ...data, schemaVersion: 1 }).some(p => p.includes('schemaVersion')));
  data.counts.termByTurn['bad-key'] = { n: 1, term: 0 };
  assert.ok(wireGapModelDataProblems(data).some(p => p.includes('termByTurn')));
});
