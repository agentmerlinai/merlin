/* External invariants of wire-only Decision-A routing policy logic:
   no warming action, survival monotonicity and trigger separation, margin
   gate, purity (no hidden lookahead state), and candidate set restricted to
   catalog tiers. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WIRE_GAP_EDGES_SECONDS, chooseWireAction, compileWireGapModel, fineTuneWireGapModelData,
  fitWireGapModel, scoreWireCandidate, wireCandidateKey, wireCandidates, wireGapFeatures,
  wireGapModelDataProblems, wireGapModelFromData, wireGapModelToData, accumulateWireGapCounts,
  type WireGapSample, type WireCandidateEval, type WireGapModel, type WireGapModelData,
} from '../../apps/web/src/data/wire-router.ts';
import { ALL } from '../../scripts/lib/replay-catalog.ts';

const syntheticSamples = (): WireGapSample[] => {
  const out: WireGapSample[] = [];
  for (let i = 0; i < 500; i += 1) {
    out.push({ trigger: 'tool', priorGapBand: 0, cadenceBand: 0, nextIdleGapSec: 5 });
    out.push({ trigger: 'user', priorGapBand: 3, cadenceBand: 2, nextIdleGapSec: 3600 });
  }
  for (let i = 0; i < 50; i += 1) {
    out.push({ trigger: 'user', priorGapBand: 3, cadenceBand: 2, nextIdleGapSec: null });
  }
  return out;
};

test('wire survival model separates user vs tool silences and stays bounded/monotone', () => {
  const model = fitWireGapModel(syntheticSamples());
  const userF = { trigger: 'user' as const, priorGapBand: 3, cadenceBand: 2 };
  const toolF = { trigger: 'tool' as const, priorGapBand: 0, cadenceBand: 0 };
  assert.ok(model.lookupMissProb(userF, 60) > 0.9, 'long user gaps exceed 60s remaining TTL');
  assert.ok(model.lookupMissProb(toolF, 60) < 0.1, 'short tool gaps do not exceed 60s remaining TTL');
  for (const f of [userF, toolF]) {
    for (const threshold of WIRE_GAP_EDGES_SECONDS) {
      const p = model.lookupMissProb(f, threshold);
      assert.ok(p >= 0 && p <= 1 && Number.isFinite(p));
    }
    assert.equal(model.lookupMissProb(f, 0), 1, 'zero remaining TTL always misses');
    assert.ok(model.lookupMissProb(f, 30) >= model.lookupMissProb(f, 300) - 1e-12, 'longer remaining TTL never raises miss prob');
  }
  assert.ok(model.terminalProbability('user') > model.terminalProbability('tool'), 'terminal fraction learned per trigger');
  assert.ok(model.terminalProbability('user') < 0.5);
});

const poolEval = (over: Partial<WireCandidateEval>): WireCandidateEval => ({
  costNowUsd: 1, nextCostHitUsd: 0.1, nextCostMissUsd: 1,
  poolIndex: 0, poolLivesAfterSec: [1700], freshLifeSec: 1700, floorLifeSec: 1700,
  queueWaitSec: 0, wallAdvanceSec: 60, ...over,
});

test('chooseWireAction margin gate is horizon-invariant (fraction of turn cost)', () => {
  const evals: WireCandidateEval[] = [
    poolEval({ poolIndex: 0, costNowUsd: 1.0, poolLivesAfterSec: [1700, 1700] }),
    poolEval({ poolIndex: 1, costNowUsd: 0.99, poolLivesAfterSec: [1700, 1700] }),
    poolEval({ poolIndex: 1, costNowUsd: 0.5, poolLivesAfterSec: [1700, 1700] }),
  ];
  const snapshot = structuredClone(evals);
  for (const terminalProb of [0.05, 0.5]) {
    const opts = {
      missProbAtLife: () => 0.1, terminalProb, baselineIndex: 0, margin: 0.5,
      incumbentPool: 0, poolSwitchCostUsd: () => 0,
    };
    assert.equal(chooseWireAction([evals[0]!, evals[1]!], opts), 0, 'tiny per-turn advantage below 50% turn-cost margin stays on baseline at any horizon');
    assert.equal(chooseWireAction(evals, opts), 2, 'clear advantage well above margin wins at any horizon');
  }
  assert.deepEqual(evals, snapshot, 'chooser never mutates caller arrays');
});

test('OpenAI 3h isolated batch trap: multi-turn pool value rejects 0%-hit 30m batch lock-in', () => {
  /* Survival of idle gaps: S(0)=1, S(1700)~0.10, S(30000)~0.006 (empirical tool-like
     shape: 90% of gaps under 30m, multi-hour tails small). Batch queue 12,000s
     exceeds 30m TTL (1,700s life after write), so 30m batch never hits. */
  const missProbAtLife = (lifeSec: number): number => (lifeSec <= 0 ? 1 : Math.min(0.999, 180 / (lifeSec + 180)));
  const gapOpts = { missProbAtLife, terminalProb: 0.02, baselineIndex: 0, margin: 0.02, incumbentPool: 0, poolSwitchCostUsd: () => 0 };
  const live30m = poolEval({
    costNowUsd: 1.25, nextCostHitUsd: 0.1, nextCostMissUsd: 1.25,
    poolIndex: 0, poolLivesAfterSec: [1700, 0], queueWaitSec: 0, wallAdvanceSec: 80,
    freshLifeSec: 1700, floorLifeSec: 1700,
  });
  const batch30m = poolEval({
    costNowUsd: 0.625, nextCostHitUsd: 0.05, nextCostMissUsd: 0.625,
    poolIndex: 1, poolLivesAfterSec: [0, 1700], queueWaitSec: 12_000, wallAdvanceSec: 12_080,
    freshLifeSec: 1700, floorLifeSec: 1700,
  });
  const evals = [live30m, batch30m];
  assert.ok(scoreWireCandidate(evals, 1, gapOpts) > scoreWireCandidate(evals, 0, gapOpts), '30m batch pool is worse even with option to switch back to live');
  assert.equal(chooseWireAction(evals, gapOpts), 0, 'rebuilds warm live pool instead of locking into cold batch');
});

test('Long-TTL write amortizes across remaining session when its pool life spans queue wait', () => {
  const missProbAtLife = (lifeSec: number): number => (lifeSec <= 0 ? 1 : Math.min(0.999, 180 / (lifeSec + 180)));
  const batch30m = poolEval({
    costNowUsd: 0.625, nextCostHitUsd: 0.05, nextCostMissUsd: 0.625,
    poolIndex: 0, poolLivesAfterSec: [1700], queueWaitSec: 12_000, wallAdvanceSec: 12_080,
    freshLifeSec: 1700, floorLifeSec: 1700,
  });
  const batch12h = poolEval({
    costNowUsd: 1.25, nextCostHitUsd: 0.05, nextCostMissUsd: 1.25,
    poolIndex: 0, poolLivesAfterSec: [42_000], queueWaitSec: 12_000, wallAdvanceSec: 12_080,
    freshLifeSec: 42_000, floorLifeSec: 1700,
  });
  const evals = [batch30m, batch12h];
  const opts = { terminalProb: 0.02, missProbAtLife, incumbentPool: 0, poolSwitchCostUsd: () => 0 };
  assert.ok(batch12h.costNowUsd > batch30m.costNowUsd * 1.9, '12h write costs double now');
  assert.ok(scoreWireCandidate(evals, 1, opts) < scoreWireCandidate(evals, 0, opts) * 0.5, '12h write premium pays back over future warm turns');
});

test('Shared pool warmth left by batch lowers its continuation value vs isolated pools', () => {
  const missProbAtLife = (lifeSec: number): number => (lifeSec <= 0 ? 1 : Math.min(0.999, 180 / (lifeSec + 180)));
  const opts = { terminalProb: 0.02, missProbAtLife, incumbentPool: 0, poolSwitchCostUsd: () => 0 };
  const batchTurn = (poolIndex: number, poolLivesAfterSec: readonly number[]) => poolEval({
    costNowUsd: 0.625, nextCostHitUsd: 0.05, nextCostMissUsd: 0.625,
    poolIndex, poolLivesAfterSec, queueWaitSec: 2000, wallAdvanceSec: 2080,
    freshLifeSec: 1700, floorLifeSec: 1700,
  });
  const liveAtZero = (poolLivesAfterSec: readonly number[]) => poolEval({
    costNowUsd: 1.25, nextCostHitUsd: 0.1, nextCostMissUsd: 1.25,
    poolIndex: 0, poolLivesAfterSec, queueWaitSec: 0, wallAdvanceSec: 80,
  });
  /* Same prices and batch queue, but on shared pool a later live turn reuses
     batch's warmth; on disjoint pools live's pool was starved during batch. */
  const sharedScore = scoreWireCandidate([liveAtZero([1700]), batchTurn(0, [1700])], 1, opts);
  const isolatedScore = scoreWireCandidate([liveAtZero([0, 1700]), batchTurn(1, [0, 1700])], 1, opts);
  assert.ok(sharedScore < isolatedScore, 'shared-pool batch leaves warm cache usable by live continuation');
});

test('wireCandidates stay within profile tiers and keep live default as index 0', () => {
  const astra = ALL.get('openai-gpt-6.3-astra')!;
  const { candidates, baselineIndex } = wireCandidates(astra, { includeStaticMixed: true });
  assert.equal(baselineIndex, 0);
  assert.deepEqual(candidates[0], { route: 'live' });
  for (const c of candidates) {
    assert.ok(astra.tiers.some((t) => t.id === c.route), `route ${c.route} exists on profile`);
    assert.equal(c.route === 'priority' || c.route === 'ultrafast', false, 'never proposes warming/priority-only side tiers implicitly');
  }
  const seen = new Set(candidates.map(wireCandidateKey));
  assert.equal(seen.size, candidates.length, 'no duplicate candidate actions');
});

test('shipped baked prior loads cleanly, has pooled deduplicated sources, and monotone survival', () => {
  const raw = readFileSync(new URL('../../apps/web/src/data/wire-gap-prior.json', import.meta.url), 'utf8');
  const data = JSON.parse(raw) as WireGapModelData;
  assert.deepEqual(wireGapModelDataProblems(data), []);
  const ids = data.provenance.sources.map((s) => s.id);
  assert.deepEqual(ids, ['freeinference-16w', 'pi-local'], 'pooled over FI16 + local Pi, excludes overlapping fi5w');
  assert.ok(data.counts.globalN > 1_700_000 && data.counts.globalN < 1_800_000);
  assert.equal(data.provenance.split, 'all');
  const { model } = wireGapModelFromData(data);
  for (const trigger of ['user', 'tool'] as const) {
    const f = { trigger, priorGapBand: 1, cadenceBand: 0 };
    assert.ok(model.terminalProbability(trigger) > 0 && model.terminalProbability(trigger) < 1);
    for (let i = 0; i < WIRE_GAP_EDGES_SECONDS.length - 1; i += 1) {
      const a = WIRE_GAP_EDGES_SECONDS[i]!, b = WIRE_GAP_EDGES_SECONDS[i + 1]!;
      assert.ok(model.lookupMissProb(f, a) >= model.lookupMissProb(f, b) - 1e-12);
    }
  }
});

test('wireGapFeatures are deterministic and banded', () => {
  const f = wireGapFeatures({ trigger: 'tool', priorIdleGapSec: 400, pastIdleGapsSec: [10, 100, 400] });
  assert.deepEqual(f, { trigger: 'tool', priorGapBand: 2, cadenceBand: 1 });
});

const richSamples = (): WireGapSample[] => {
  const out = syntheticSamples();
  for (let i = 0; i < 80; i += 1) {
    out.push({ trigger: 'tool', priorGapBand: 1, cadenceBand: 1, nextIdleGapSec: 20 + i * 7 });
    out.push({ trigger: 'tool', priorGapBand: 1, cadenceBand: 1, nextIdleGapSec: null });
  }
  return out;
};

const probeGrid = (m: WireGapModel): [number, number][] => {
  const out: [number, number][] = [];
  for (const trigger of ['user', 'tool'] as const) {
    out.push([0, m.terminalProbability(trigger)]);
    for (const priorGapBand of [0, 1, 3]) {
      for (const cadenceBand of [0, 1, 2]) {
        for (const life of [1, 15, 60, 299, 300, 301, 900, 3600, 50_000]) {
          out.push([life, m.lookupMissProb({ trigger, priorGapBand, cadenceBand }, life)]);
        }
      }
    }
  }
  return out;
};

test('model serialization round-trips bit-identically and rejects malformed data', () => {
  const counts = accumulateWireGapCounts(richSamples());
  const data = wireGapModelToData(counts, { priorN: 50 }, {
    createdAt: '2026-12-30T00:00:00.000Z', split: 'all',
    sources: [{ id: 'synthetic', label: 'test', turns: richSamples().length, sessions: 1 }],
  });
  const parsed = JSON.parse(JSON.stringify(data)) as WireGapModelData;
  assert.deepEqual(wireGapModelDataProblems(parsed), []);
  const loaded = wireGapModelFromData(parsed).model;
  const direct = compileWireGapModel(counts, data.config);
  assert.deepEqual(probeGrid(loaded), probeGrid(direct));

  const badHist = structuredClone(parsed);
  badHist.counts.cells[Object.keys(badHist.counts.cells)[0]!]!.hist.pop();
  assert.ok(wireGapModelDataProblems(badHist).some((p) => p.includes('hist length')));
  assert.throws(() => wireGapModelFromData(badHist), /invalid wire gap model data/);

  const badSum = structuredClone(parsed);
  badSum.counts.cells[Object.keys(badSum.counts.cells)[0]!]!.n += 5;
  assert.ok(wireGapModelDataProblems(badSum).some((p) => p.includes('sum(hist)')));
});

test('fine-tune blends normalized prior without drowning local telemetry and stays monotone', () => {
  const priorCounts = accumulateWireGapCounts(richSamples());
  const priorData = wireGapModelToData(priorCounts, { priorN: 50 }, {
    createdAt: '2026-12-30T00:00:00.000Z', split: 'all',
    sources: [{ id: 'prior', label: 'prior', turns: priorCounts.globalN, sessions: 1 }],
  });
  const priorModel = wireGapModelFromData(priorData).model;
  const f = { trigger: 'tool' as const, priorGapBand: 0, cadenceBand: 0 };

  const noLocal = fineTuneWireGapModelData(priorData, accumulateWireGapCounts([]), { priorStrength: 5_000 });
  assert.deepEqual(probeGrid(wireGapModelFromData(noLocal).model), probeGrid(priorModel), 'zero local counts reproduce exact prior');

  // Probe exact grid edge life=1s (no linear interp): prior 5s gaps exceed 1s (P=1),
  // local 0.5s gaps fall below 1s (bin contribution P(G>=1)=0).
  let prevMiss = Number.POSITIVE_INFINITY;
  for (const nLocal of [0, 50, 500, 5_000]) {
    const local = Array.from({ length: nLocal }, () => ({ ...f, nextIdleGapSec: 0.5 }));
    const ftData = fineTuneWireGapModelData(priorData, accumulateWireGapCounts(local), { priorStrength: 1_000 });
    assert.deepEqual(wireGapModelDataProblems(ftData), [], 'float pseudo-count blend passes validator');
    const m = wireGapModelFromData(JSON.parse(JSON.stringify(ftData))).model;
    const missAt1 = m.lookupMissProb(f, 1);
    assert.ok(missAt1 <= prevMiss + 1e-12, `miss prob at 1s non-increasing as local 0.5s mass grows (${nLocal}: ${missAt1} <= ${prevMiss})`);
    prevMiss = missAt1;
  }
  const priorAt1 = priorModel.lookupMissProb(f, 1);
  assert.ok(priorAt1 > 0.8 && prevMiss < 0.15 * priorAt1, `dominant local 0.5s gaps pull miss prob at 1s strongly below prior (${prevMiss} vs prior ${priorAt1})`);
  const heavyLocal = accumulateWireGapCounts(Array.from({ length: 5_000 }, () => ({ ...f, nextIdleGapSec: 0.5 })));
  const heavyModel = wireGapModelFromData(fineTuneWireGapModelData(priorData, heavyLocal, { priorStrength: 1_000 })).model;
  assert.ok(heavyModel.lookupMissProb(f, 1) < priorModel.lookupMissProb(f, 1), 'local 0.5s gaps lower miss prob at 1s TTL');
  for (const life of [10, 30, 60, 300, 1800, 3600, 7200]) {
    assert.ok(heavyModel.lookupMissProb(f, life) >= heavyModel.lookupMissProb(f, life + 10) - 1e-12, 'survival monotone after fine-tune');
  }
});

test('pool switch cost and incumbent gate give symmetric Schmitt hysteresis (no chattering near boundary)', () => {
  const missProbAtLife = () => 0.1;
  const mk = (pool: number, costNowUsd: number) => poolEval({
    poolIndex: pool, costNowUsd, nextCostHitUsd: 0.1, nextCostMissUsd: 1,
    poolLivesAfterSec: [1700, 1700], wallAdvanceSec: 60, queueWaitSec: 0,
  });
  const base = {
    missProbAtLife, terminalProb: 0.02, margin: 0.001,
    incumbentPool: 0, poolSwitchCostUsd: () => 0,
  };
  /* Near tie: live 1.00 on pool 0, batch 0.97 on pool 1. No switch charge picks batch. */
  const evals = [mk(0, 1.0), mk(1, 0.97)];
  assert.equal(chooseWireAction(evals, { ...base, baselineIndex: 0 }), 1);
  /* Leaving incumbent pool 0 costs 0.04: 0.97 + 0.04 > 1.00 -> stay on live pool. */
  assert.equal(chooseWireAction(evals, {
    ...base, baselineIndex: 0,
    poolSwitchCostUsd: (from, to) => (from === to ? 0 : 0.04),
  }), 0);
  /* Decisive saving (0.80 vs 1.00) exceeds the 0.04 switch charge -> switches. */
  assert.equal(chooseWireAction([mk(0, 1.0), mk(1, 0.8)], {
    ...base, baselineIndex: 0, incumbentPool: 0,
    poolSwitchCostUsd: (from, to) => (from === to ? 0 : 0.04),
  }), 1);
  /* Incumbent is pool 1 (not fixed baseline 0): tiny live advantage 0.96 vs 1.00
     cannot pull policy back to pool 0 while switch charge is 0.08. */
  assert.equal(chooseWireAction([mk(0, 0.96), mk(1, 1.0)], {
    ...base, baselineIndex: 0, incumbentPool: 1,
    poolSwitchCostUsd: (from, to) => (from === to ? 0 : 0.08),
  }), 1);
});

test('outer switch charge adds linearly once outside rollout', () => {
  const missProbAtLife = (life: number) => (life <= 0 ? 1 : Math.min(0.9, 200 / (life + 200)));
  const live = poolEval({ poolIndex: 0, costNowUsd: 1.0, nextCostHitUsd: 0.2, nextCostMissUsd: 1.2, poolLivesAfterSec: [1700, 1700] });
  const batch = poolEval({ poolIndex: 1, costNowUsd: 0.6, nextCostHitUsd: 0.05, nextCostMissUsd: 0.6, poolLivesAfterSec: [1700, 1700] });
  const opts = { terminalProb: 0.05, missProbAtLife, incumbentPool: 0, poolSwitchCostUsd: () => 0 };
  const plain = scoreWireCandidate([live, batch], 1, opts);
  const charged = scoreWireCandidate([live, batch], 1, {
    ...opts, poolSwitchCostUsd: (from, to) => (from === to ? 0 : 0.5),
  });
  assert.ok(Math.abs(charged - plain - 0.5) < 1e-9, `outer switch charge counted once (${charged - plain})`);
});

test('rollout base policy pays pool-switch charge on mu hops (no free pool hopping)', () => {
  const missProbAtLife = () => 0.1;
  const live = poolEval({ poolIndex: 0, costNowUsd: 1.0, nextCostHitUsd: 0.1, nextCostMissUsd: 1.0, poolLivesAfterSec: [1700, 1700] });
  const batch = poolEval({ poolIndex: 1, costNowUsd: 0.5, nextCostHitUsd: 0.6, nextCostMissUsd: 1.2, poolLivesAfterSec: [1700, 1700] });
  const opts = { terminalProb: 0.05, missProbAtLife, incumbentPool: 0, poolSwitchCostUsd: () => 0 };
  const plain = scoreWireCandidate([live, batch], 1, opts);
  /* After choosing batch (pool 1), continuation mu hops to cheaper live (pool 0):
     the switch charge applies outside AND inside rollout, weighted by survival^1
     for the continuation hop. */
  const charge = 0.5;
  const charged = scoreWireCandidate([live, batch], 1, {
    ...opts, poolSwitchCostUsd: (from, to) => (from === to ? 0 : charge),
  });
  const expected = charge + (1 - opts.terminalProb) * charge;
  assert.ok(Math.abs(charged - plain - expected) < 1e-9, `outer + rollout switch charges (${charged - plain} vs ${expected})`);
});

test('scoreWireCandidate tail never multiplies per-step switch charge into geometric tail unit cost', () => {
  const missProbAtLife = (life: number) => (life <= 0 ? 1 : Math.min(0.9, 200 / (life + 200)));
  const live = poolEval({ poolIndex: 0, costNowUsd: 1.0, nextCostHitUsd: 0.2, nextCostMissUsd: 1.2, poolLivesAfterSec: [1700, 1700] });
  const batch = poolEval({ poolIndex: 1, costNowUsd: 0.6, nextCostHitUsd: 0.05, nextCostMissUsd: 0.6, poolLivesAfterSec: [1700, 1700] });
  /* Constant C on EVERY pool relation (including self): outer term pays C once,
     each of the 12 rollout steps pays C weighted by survival^r, and the tail
     (steady-state per-turn cost) pays 0 switch charge. mu ranking is unchanged
     because C is uniform across all candidates. */
  for (const terminalProb of [0.01, 0.02, 0.05]) {
    const baseOpts = { terminalProb, missProbAtLife, incumbentPool: 0 };
    const plain = scoreWireCandidate([live, batch], 1, { ...baseOpts, poolSwitchCostUsd: () => 0 });
    const charged = scoreWireCandidate([live, batch], 1, { ...baseOpts, poolSwitchCostUsd: () => 0.5 });
    const survival = 1 - terminalProb;
    let expectedDelta = 0.5;
    for (let r = 1; r <= 12; r += 1) expectedDelta += (survival ** r) * 0.5;
    assert.ok(Math.abs(charged - plain - expectedDelta) < 1e-9,
      `switch charge bounded to finite 12 steps (delta ${charged - plain} vs ${expectedDelta}, terminalProb ${terminalProb})`);
  }
});

test('wireCandidates uses legacy route/TTL actions without refuted read-only or cache-off variants', () => {
  for (const pid of ['openai-gpt-6.3-astra', 'anthropic-sonnet-5.6', 'gemini-carbon']) {
    const p = ALL.get(pid)!;
    const { candidates, baselineIndex } = wireCandidates(p, { includeStaticMixed: true });
    assert.equal(baselineIndex, 0);
    assert.deepEqual(candidates[0], { route: 'live' });
    assert.equal(new Set(candidates.map(wireCandidateKey)).size, candidates.length);
    assert.ok(candidates.every((c) => c.writeEnabled === undefined), 'no read-only candidates (LODO refuted: cache-miss collapse)');
  }
  const astra = ALL.get('openai-gpt-6.3-astra')!;
  const nonLivePresent = ['batch', 'background2h', 'background8h', 'flex'].filter((r) => astra.tiers.some((t) => t.id === r)).length;
  assert.equal(wireCandidates(astra, { includeStaticMixed: true }).candidates.length, 3 + nonLivePresent + 1);
});

test('trigger-marginal survival lookup is bounded, monotone, and distinct from 0/0 fast-band lookup', () => {
  const priorData = JSON.parse(readFileSync(new URL('../../apps/web/src/data/wire-gap-prior.json', import.meta.url), 'utf8')) as WireGapModelData;
  const model = wireGapModelFromData(priorData).model;
  for (const trigger of ['user', 'tool'] as const) {
    assert.equal(model.lookupTriggerSurvival(trigger, 0), 1);
    let prev = 1;
    for (const life of [1, 15, 60, 300, 900, 1800, 3600, 10_000]) {
      const p = model.lookupTriggerSurvival(trigger, life);
      assert.ok(p >= 0 && p <= prev + 1e-12);
      prev = p;
    }
  }
  const fastCell = model.lookupMissProb({ trigger: 'tool', priorGapBand: 0, cadenceBand: 0 }, 30);
  const slowCell = model.lookupMissProb({ trigger: 'tool', priorGapBand: 3, cadenceBand: 2 }, 30);
  const marg = model.lookupTriggerSurvival('tool', 30);
  assert.ok(fastCell < marg && marg < slowCell, 'marginal survival averages across bands rather than repeating band 0/0');
});

test('turn-indexed exit hazard uses banded termByTurn cells, validates keys, and rejects bad turnIndex samples', () => {
  const samples: WireGapSample[] = [];
  for (let i = 0; i < 300; i += 1) {
    samples.push({ trigger: 'tool', priorGapBand: 1, cadenceBand: 1, turnIndex: 2, nextIdleGapSec: i < 270 ? null : 30 });
    samples.push({ trigger: 'tool', priorGapBand: 1, cadenceBand: 1, turnIndex: 70, nextIdleGapSec: i < 30 ? null : 30 });
  }
  const model = fitWireGapModel(samples);
  assert.ok(model.terminalProbability('tool', 2) > model.terminalProbability('tool', 70), 'turn band 0 exit hazard 90% > band 3 exit hazard 10%');
  assert.equal(model.terminalProbability('tool', 0), model.terminalProbability('tool', 3), 'same turn band identical hazard');
  assert.ok(Math.abs(model.terminalProbability('tool') - (model.terminalProbability('tool', 2) + model.terminalProbability('tool', 70)) / 2) < 0.1, 'pooled hazard stays between band hazards');
  assert.throws(() => accumulateWireGapCounts([{ trigger: 'tool', priorGapBand: 1, cadenceBand: 1, turnIndex: -1, nextIdleGapSec: 5 }]), /turnIndex/);
  assert.throws(() => accumulateWireGapCounts([{ trigger: 'tool', priorGapBand: 1, cadenceBand: 1, turnIndex: 1.5, nextIdleGapSec: 5 }]), /turnIndex/);
  const data = wireGapModelToData(accumulateWireGapCounts(samples), { priorN: 50 }, {
    createdAt: '2026-12-31T00:00:00.000Z', split: 'all', sources: [{ id: 's', label: 's', turns: samples.length, sessions: 1 }],
  });
  assert.equal(wireGapModelDataProblems(data).length, 0);
  const badKey = structuredClone(data);
  badKey.counts.termByTurn['bad-key'] = { n: 1, term: 0 };
  assert.ok(wireGapModelDataProblems(badKey).some((p) => p.includes('termByTurn')));
  assert.ok(wireGapModelDataProblems({ ...data, schemaVersion: 1 }).some((p) => p.includes('schemaVersion')));
});
