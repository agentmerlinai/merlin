/* External-contract tests for the stateful cache replay API in the model.
   Invariants only: token conservation, minimum-token gate, TTL refresh
   rules per class (incl. 12h non-restart and 5m never upgraded), TTL from
   request start, frozen-tier wait aging, cross-model namespace isolation,
   compaction invalidation, trailing recompute, warmer touches, and that
   the legacy implicit write carries zero premium. */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ESTIMATION_DEFAULTS,
  advanceCacheTurn,
  cloneCacheState,
  createCacheState,
  priceStatefulTurn,
  priceTurn,
  pruneCacheState,
  type CacheState,
  type CacheTurnFacts,
  type EstimationInputs,
} from '../../apps/web/src/data/batch-estimation.ts';
import { priceFor, profileById, tierById, type ProviderProfile, type Route } from '../../apps/web/src/data/batch-catalog.ts';
import { OPENAI_LEGACY_CACHE, makeProfile, makeTier, meteredPrice } from '../../apps/web/src/data/batch-catalog-shared.ts';
import type { Step } from '../../apps/web/src/data/batch-workloads.ts';

const MIN = 60_000;
const inputFor = (profileId: string): EstimationInputs => ({
  ...ESTIMATION_DEFAULTS, profileId, cacheMode: 'measured', pricingDate: '2026-12-29',
});
const facts = (over: Partial<CacheTurnFacts>): CacheTurnFacts => ({
  submittedStartMs: 0, inputTokens: 20_000, prefixTokens: 20_000, prefixKey: 's1',
  staticPrefixTokens: 4_000, staticPrefixKey: 's1-static', ...over,
});
const turn = (state: CacheState, profile: ProviderProfile, route: Route, over: Partial<CacheTurnFacts>) =>
  advanceCacheTurn(state, profile, tierById(profile, route), facts(over), inputFor(profile.id));
const conserved = (o: { readTokens: number; writeTokens: number; ordinaryTokens: number }, tot: number): void =>
  assert.equal(o.readTokens + o.writeTokens + o.ordinaryTokens, tot);
const SONNET = 'anthropic-sonnet-5.6';

test('cold turn writes full eligible prefix, warm turn reads it, conservation holds', () => {
  const p = profileById(SONNET);
  const s = createCacheState();
  const cold = turn(s, p, 'live', {});
  assert.equal(cold.readTokens, 0);
  assert.equal(cold.writeTokens, 20_000);
  assert.equal(cold.writeClassId, '5m');
  conserved(cold, 20_000);
  const warm = turn(s, p, 'live', { submittedStartMs: 2 * MIN });
  assert.equal(warm.readTokens, 20_000);
  assert.equal(warm.writeTokens, 0);
  conserved(warm, 20_000);
});

test('below model minimum: zero reads and zero writes', () => {
  const p = profileById(SONNET);
  const s = createCacheState();
  const o = turn(s, p, 'live', { inputTokens: 1000, prefixTokens: 511, writeTargetTokens: 511, staticPrefixTokens: 0 });
  assert.equal(o.readTokens, 0);
  assert.equal(o.writeTokens, 0);
  conserved(o, 1000);
});

test('5m TTL runs from request start and expires at start+300s', () => {
  const p = profileById(SONNET);
  const a = createCacheState();
  turn(a, p, 'live', {});
  assert.ok(turn(a, p, 'live', { submittedStartMs: 299_000 }).readTokens > 0);
  const b = createCacheState();
  turn(b, p, 'live', {});
  const expired = turn(b, p, 'live', { submittedStartMs: 300_000 });
  assert.equal(expired.readTokens, 0);
  assert.equal(expired.writeTokens, 20_000);
});

test('5m entry read by a 1h request is NOT upgraded to 1h', () => {
  const p = profileById(SONNET);
  const s = createCacheState();
  turn(s, p, 'live', { writeId: '5m' });
  const read = turn(s, p, 'live', { submittedStartMs: 4 * MIN, writeId: '1h' });
  assert.ok(read.hit);
  const later = turn(s, p, 'live', { submittedStartMs: 4 * MIN + 301_000 });
  assert.equal(later.readTokens, 0);
});

test('1h entry refreshes to a full hour on read', () => {
  const p = profileById(SONNET);
  const s = createCacheState();
  turn(s, p, 'live', { writeId: '1h' });
  assert.ok(turn(s, p, 'live', { submittedStartMs: 50 * MIN, writeId: '1h' }).hit);
  assert.ok(turn(s, p, 'live', { submittedStartMs: 50 * MIN + 59 * MIN, writeId: '1h' }).hit);
});
test('OpenAI 30m entry refreshes on read; 12h entry never restarts its clock', () => {
  const p = profileById('openai-gpt-6.2-sol');
  const a = createCacheState();
  turn(a, p, 'live', { writeId: '30m' });
  assert.ok(turn(a, p, 'live', { submittedStartMs: 29 * MIN, writeId: '30m' }).hit);
  assert.ok(turn(a, p, 'live', { submittedStartMs: 58 * MIN, writeId: '30m' }).hit);
  const b = createCacheState();
  turn(b, p, 'live', { writeId: '12h' });
  assert.ok(turn(b, p, 'live', { submittedStartMs: 11 * 60 * MIN, writeId: '12h' }).hit);
  const after = turn(b, p, 'live', { submittedStartMs: 12 * 60 * MIN + 1000, writeId: '12h' });
  assert.equal(after.readTokens, 0);
});

test('cross-model switch never reads prior model cache; switching back reuses it', () => {
  const sonnet = profileById(SONNET);
  const sol = profileById('openai-gpt-6.2-sol');
  const s = createCacheState();
  turn(s, sonnet, 'live', {});
  const switched = turn(s, sol, 'live', { submittedStartMs: MIN, writeId: '30m' });
  assert.equal(switched.readTokens, 0);
  assert.ok(switched.writeTokens > 0);
  const back = turn(s, sonnet, 'live', { submittedStartMs: 2 * MIN });
  assert.ok(back.readTokens > 0);
});

test('compaction invalidates conversation prefix but static prefix still reads', () => {
  const p = profileById(SONNET);
  const s = createCacheState();
  turn(s, p, 'live', {});
  const o = turn(s, p, 'live', { submittedStartMs: MIN, compaction: true, prefixTokens: 6000, writeTargetTokens: 6000, inputTokens: 9000, staticPrefixTokens: 4000 });
  assert.equal(o.readTokens, 4000);
  assert.equal(o.writeTokens, 2000);
  conserved(o, 9000);
});

test('frozen batch execution ages cache through provider wait', () => {
  const p = profileById(SONNET);
  const s = createCacheState();
  turn(s, p, 'live', {});
  const o = turn(s, p, 'batch', { submittedStartMs: MIN });
  assert.equal(o.readTokens, 0);
  assert.ok(o.execStartMs >= MIN + 3600_000);
});

test('Gemini trailing recompute: repaid unless turn adds >= 2050 past prefix', () => {
  const p = profileById('gemini-helium');
  const a = createCacheState();
  turn(a, p, 'live', {});
  const small = turn(a, p, 'live', { submittedStartMs: MIN, inputTokens: 20_500 });
  assert.equal(small.readTokens, 20_000 - 2050);
  conserved(small, 20_500);
  const b = createCacheState();
  turn(b, p, 'live', {});
  const big = turn(b, p, 'live', { submittedStartMs: MIN, inputTokens: 23_000 });
  assert.equal(big.readTokens, 20_000);
});
test('warmer touches refresh TTL explicitly across the 5m boundary', () => {
  const p = profileById(SONNET);
  const s = createCacheState();
  turn(s, p, 'live', {});
  const o = turn(s, p, 'live', { submittedStartMs: 10 * MIN, warmerTouchesMs: [270_000, 540_000] });
  assert.ok(o.readTokens > 0);
});

test('evaluating a candidate on a clone leaves committed state untouched', () => {
  const p = profileById(SONNET);
  const s = createCacheState();
  turn(s, p, 'live', {});
  const clone = cloneCacheState(s);
  turn(clone, p, 'live', { submittedStartMs: 10 * MIN });
  const committed = turn(s, p, 'live', { submittedStartMs: 2 * MIN });
  assert.ok(committed.readTokens > 0);
});

test('legacy implicit write carries zero premium when priced statefully', () => {
  const legacy = makeProfile('test-gpt-5.5', 'OpenAI', 'GPT-5.5', 'gpt-5.5', [
    makeTier('live', 'test', [], [meterPriceBand()], OPENAI_LEGACY_CACHE, {}),
  ]);
  const step: Step = {
    id: 't', workload: 'triage', label: 't', inputTokens: 1, outputTokens: 10,
    liveCache: 0, batchCache: 0, newTokenShare: 0, toolSeconds: 0,
  };
  const s = createCacheState();
  const { outcome, priced } = priceStatefulTurn(s, legacy, 'live', step, facts({}), inputFor(legacy.id));
  assert.equal(outcome.writeClassId, 'implicit');
  assert.equal(outcome.writeTokens, 20_000);
  const expected = (outcome.writeTokens / 1_000_000) * 5;
  assert.ok(Math.abs(priced.face.cacheWrite - expected) < 1e-12);
});

function meterPriceBand() {
  return { maxInputTokens: null as number | null, price: meteredPrice(5, 30, 0.1, 1) };
}

test('unknown write class ids throw instead of pricing at a default', () => {
  const p = profileById(SONNET);
  const s = createCacheState();
  assert.throws(() => turn(s, p, 'live', { writeId: '7m' }), /not found/);
});

test('entry is unreadable before availabilityDelayMs and after expiry', () => {
  const p = profileById(SONNET);
  const a = createCacheState();
  turn(a, p, 'live', { availabilityDelayMs: 5000 });
  assert.equal(turn(a, p, 'live', { submittedStartMs: 4999, writeEnabled: false }).readTokens, 0);
  assert.equal(turn(a, p, 'live', { submittedStartMs: 5000, writeEnabled: false }).readTokens, 20_000);
  const b = createCacheState();
  turn(b, p, 'live', { availabilityDelayMs: 5000 });
  assert.equal(turn(b, p, 'live', { submittedStartMs: 300_000, writeEnabled: false }).readTokens, 0);
});

test('OpenAI live, background, and batch pools never read each other', () => {
  const p = profileById('openai-gpt-6.3-astra');
  const a = createCacheState();
  turn(a, p, 'live', { writeId: '12h' });
  assert.equal(turn(a, p, 'background2h', { submittedStartMs: MIN, writeId: '12h' }).readTokens, 0);
  assert.equal(turn(a, p, 'batch', { submittedStartMs: 2 * MIN, writeId: '12h' }).readTokens, 0);
  assert.equal(turn(a, p, 'live', { submittedStartMs: 3 * MIN, writeId: '12h' }).readTokens, 20_000);
  const b = createCacheState();
  turn(b, p, 'background2h', { writeId: '12h' });
  assert.equal(turn(b, p, 'live', { submittedStartMs: MIN, writeId: '12h' }).readTokens, 0);
  assert.equal(turn(b, p, 'background2h', { submittedStartMs: 2 * MIN, writeId: '12h' }).readTokens, 20_000);
});

test('writeEnabled false reads warm entry but writes and stores nothing; enabled writes 1.25x after 2027-01-12', () => {
  const p = profileById('gemini-helium');
  const after: EstimationInputs = { ...inputFor(p.id), pricingDate: '2027-01-13' };
  const s = createCacheState();
  const warm = advanceCacheTurn(s, p, tierById(p, 'live'), facts({}), after);
  assert.ok(warm.writeTokens > 0);
  const stored = [...s.values()].reduce((n, list) => n + list.length, 0);
  const step: Step = {
    id: 't', workload: 'triage', label: 't', inputTokens: 1, outputTokens: 0,
    liveCache: 0, batchCache: 0, newTokenShare: 0, toolSeconds: 0,
  };
  const readOnlyPriced = priceStatefulTurn(s, p, 'live', step, facts({ submittedStartMs: MIN, writeEnabled: false }), after);
  const readOnly = readOnlyPriced.outcome;
  assert.equal(readOnly.writeTokens, 0);
  assert.deepEqual(readOnly.writeClasses, []);
  assert.equal(readOnly.readTokens, 20_000 - 2_050);
  assert.ok(Math.abs(readOnlyPriced.priced.face.cacheRead - (readOnly.readTokens * 0.075) / 1_000_000) < 1e-12);
  assert.equal([...s.values()].reduce((n, list) => n + list.length, 0), stored);
  conserved(readOnly, 20_000);
  const { outcome, priced } = priceStatefulTurn(createCacheState(), p, 'live', step, facts({}), after);
  assert.equal(outcome.writeClassId, 'implicit');
  const expected = (outcome.writeTokens * priceFor(p, 'live', 20_000).input * 1.25) / 1_000_000;
  assert.ok(Math.abs(priced.face.cacheWrite - expected) < 1e-12);
});

test('trailingUncachedTokens is always ordinary and counts in the 272k band', () => {
  const p = profileById('openai-gpt-6.3-astra');
  const big = { inputTokens: 280_000, prefixTokens: 280_000, staticPrefixTokens: 40_000, trailingUncachedTokens: 20_000 };
  const fresh = createCacheState();
  const c = advanceCacheTurn(fresh, p, tierById(p, 'live'), facts(big), inputFor(p.id));
  assert.equal(c.writeTokens, 260_000);
  assert.equal(c.ordinaryTokens, 20_000);
  conserved(c, 280_000);
  const warm = advanceCacheTurn(fresh, p, tierById(p, 'live'), facts({ ...big, submittedStartMs: MIN }), inputFor(p.id));
  assert.equal(warm.readTokens, 260_000);
  assert.equal(warm.writeTokens, 0);
  assert.equal(warm.ordinaryTokens, 20_000);
  conserved(warm, 280_000);
  const step: Step = {
    id: 't', workload: 'triage', label: 't', inputTokens: 1, outputTokens: 0,
    liveCache: 0, batchCache: 0, newTokenShare: 0, toolSeconds: 0,
  };
  const cliff = priceStatefulTurn(createCacheState(), p, 'live', step, facts({
    inputTokens: 272_001, prefixTokens: 272_001, staticPrefixTokens: 0, trailingUncachedTokens: 5_000,
  }), inputFor(p.id));
  assert.equal(cliff.outcome.ordinaryTokens, 5_000);
  assert.ok(Math.abs(cliff.priced.face.ordinary - (5_000 * 16) / 1_000_000) < 1e-12);
});

test('mixed 12h static + 30m tail writes static once and never re-bills it', () => {
  const p = profileById('openai-gpt-6.2-astra');
  const s = createCacheState();
  const step: Step = {
    id: 't', workload: 'triage', label: 't', inputTokens: 1, outputTokens: 0,
    liveCache: 0, batchCache: 0, newTokenShare: 0, toolSeconds: 0,
  };
  const call = (over: Partial<CacheTurnFacts>) =>
    priceStatefulTurn(s, p, 'live', step, facts({ writeId: '30m', staticWriteId: '12h', ...over }), inputFor(p.id));
  const cold = call({});
  assert.equal(cold.outcome.writeTokens, 20_000);
  assert.deepEqual(cold.outcome.writeClasses.map((c) => ({ ...c })), [
    { classId: '12h', tokens: 4_000 }, { classId: '30m', tokens: 16_000 },
  ]);
  assert.equal(cold.outcome.writeClassId, '30m');
  assert.ok(Math.abs(cold.priced.face.cacheWrite - (4_000 * 8 * 2.5 + 16_000 * 8 * 1.25) / 1_000_000) < 1e-12);
  const warm = call({ submittedStartMs: 10 * MIN });
  assert.equal(warm.outcome.readTokens, 20_000);
  assert.equal(warm.outcome.writeTokens, 0);
  assert.deepEqual(warm.outcome.writeClasses, []);
  assert.equal(warm.priced.face.cacheWrite, 0);
  const afterTail = call({ submittedStartMs: 40 * MIN });
  assert.equal(afterTail.outcome.readTokens, 4_000);
  assert.equal(afterTail.outcome.writeTokens, 16_000);
  assert.deepEqual(afterTail.outcome.writeClasses.map((c) => ({ ...c })), [{ classId: '30m', tokens: 16_000 }]);
  assert.ok(Math.abs(afterTail.priced.face.cacheWrite - (16_000 * 8 * 1.25) / 1_000_000) < 1e-12);
  conserved(afterTail.outcome, 20_000);
  const same = priceStatefulTurn(createCacheState(), p, 'live', step, facts({ writeId: '12h', staticWriteId: '12h' }), inputFor(p.id));
  assert.deepEqual(same.outcome.writeClasses.map((c) => ({ ...c })), [{ classId: '12h', tokens: 20_000 }]);
});

test('implicit write price honours futureWrite multiplier identically in measured and estimated paths', () => {
  const p = profileById('gemini-helium');
  const basePrice = priceFor(p, 'live', 20_000).input;
  const before: EstimationInputs = { ...inputFor(p.id), pricingDate: '2026-12-29' };
  const after: EstimationInputs = { ...inputFor(p.id), pricingDate: '2027-01-13' };
  const step: Step = {
    id: 't', workload: 'triage', label: 't', inputTokens: 20_000, outputTokens: 0,
    liveCache: 0, batchCache: 0, newTokenShare: 0, toolSeconds: 0,
  };
  for (const [inp, mult] of [[before, 1], [after, 1.25]] as const) {
    const measured = priceStatefulTurn(createCacheState(), p, 'live', step, facts({}), inp);
    const measuredExpected = (measured.outcome.writeTokens * basePrice * mult) / 1_000_000;
    assert.ok(Math.abs(measured.priced.face.cacheWrite - measuredExpected) < 1e-12);
    const estimated = priceTurn(p, 'live', { ...step, writeSharesByClass: { implicit: 0.5 } }, { ...inp, cacheMode: 'estimated' });
    const estimatedExpected = (10_000 * basePrice * mult) / 1_000_000;
    assert.ok(Math.abs(estimated.face.cacheWrite - estimatedExpected) < 1e-12);
  }
});

test('pruneCacheState removes only expired entries and empty keys', () => {
  const p = profileById(SONNET);
  const s = createCacheState();
  turn(s, p, 'live', { prefixKey: 'a', staticPrefixKey: 'a-static' });
  turn(s, p, 'live', { prefixKey: 'b', staticPrefixKey: 'b-static', submittedStartMs: 200_000 });
  assert.equal(s.size, 4);
  pruneCacheState(s, 300_000);
  assert.equal(s.size, 2);
  assert.equal([...s.values()].flat().length, 2);
  assert.ok([...s.values()].flat().every((e) => e.expiryMs > 300_000));
  pruneCacheState(s, 500_000);
  assert.equal(s.size, 0);
});
