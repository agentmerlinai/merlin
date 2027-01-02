import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOG_DATE,
  OPENROUTER_FEES,
  priceFor,
  profileById,
  tierById,
  type CacheWrite,
  type Route,
  type Tier,
} from '../../apps/web/src/data/batch-catalog.ts';
import { scalePrice } from '../../apps/web/src/data/batch-catalog-shared.ts';
import {
  ESTIMATION_DEFAULTS,
  priceTurn,
  switchCostUsd,
} from '../../apps/web/src/data/batch-estimation.ts';
import type { Step } from '../../apps/web/src/data/batch-workloads.ts';
import {
  POLICY_PRESETS,
  comparePolicyTargets,
  postPromoUltrafastPrice,
  runPolicyScenario,
  type PolicyScenarioInputs,
  type ScenarioBill,
} from '../../apps/web/src/pages/runtime-routing/policy-model.ts';

const close = (actual: number, expected: number, label = 'value'): void => {
  assert.ok(Math.abs(actual - expected) < 1e-10, `${label}: expected ${expected}, received ${actual}`);
};
const preset = (id: string): PolicyScenarioInputs => {
  const found = POLICY_PRESETS.find((candidate) => candidate.id === id);
  assert.ok(found, `missing preset ${id}`);
  return found.inputs;
};
const inputsFor = (
  profileId: string, tier: Route, cacheWriteId: string,
  overrides: Partial<PolicyScenarioInputs> = {},
): PolicyScenarioInputs => ({
  ...POLICY_PRESETS[0].inputs,
  presetId: 'test', profileId, tier, cacheWriteId,
  baselineProfileId: profileId, baselineTier: tier, baselineCacheWriteId: cacheWriteId,
  ...overrides,
});

const effectiveTestWrite = (tier: Tier, writeId: string, pricingDate: string): CacheWrite => {
  const write = tier.cache.writes.find((candidate) => candidate.id === writeId) ?? tier.cache.writes[0];
  assert.ok(write, `missing write ${writeId}`);
  const future = tier.cache.futureWrite;
  return future && write.id === 'implicit' && pricingDate >= future.effectiveDate
    ? { ...write, multiplier: future.multiplier, ttlSeconds: future.ttlSeconds ?? write.ttlSeconds }
    : write;
};
const manualFace = (
  inputs: PolicyScenarioInputs, profileId: string, tierId: Route, writeId: string, hit: boolean,
) => {
  const profile = profileById(profileId);
  const tier = tierById(profile, tierId);
  const total = inputs.prefixTokens + inputs.freshInputTokens;
  const price = priceFor(profile, tierId, total);
  const write = effectiveTestWrite(tier, writeId, inputs.pricingDate);
  const writePrice = price.input * write.multiplier;
  const ordinaryUsd = inputs.freshInputTokens * price.input / 1_000_000;
  const cacheReadUsd = hit ? inputs.prefixTokens * price.cacheRead / 1_000_000 : 0;
  const cacheWriteUsd = hit ? 0 : inputs.prefixTokens * writePrice / 1_000_000;
  const outputUsd = inputs.outputTokens * price.output / 1_000_000;
  return {
    ordinaryUsd, cacheReadUsd, cacheWriteUsd, outputUsd,
    tokenBillUsd: ordinaryUsd + cacheReadUsd + cacheWriteUsd + outputUsd,
  };
};
const assertFace = (bill: ScenarioBill, expected: ReturnType<typeof manualFace>): void => {
  for (const key of ['ordinaryUsd', 'cacheReadUsd', 'cacheWriteUsd', 'outputUsd', 'tokenBillUsd'] as const) {
    close(bill[key], expected[key], key);
  }
};

const directStep = (inputs: PolicyScenarioInputs, hit: boolean): Step => {
  const total = inputs.prefixTokens + inputs.freshInputTokens;
  const share = total > 0 ? inputs.prefixTokens / total : 0;
  return {
    id: 'independent-check', workload: 'triage', label: 'Independent check',
    inputTokens: total, outputTokens: inputs.outputTokens, toolSeconds: 0,
    liveCache: hit ? share : 0, batchCache: hit ? share : 0, newTokenShare: hit ? 0 : share,
  };
};
const directPriceTurn = (
  inputs: PolicyScenarioInputs, profileId: string, tierId: Route, writeId: string, hit: boolean, wait: number,
) => {
  const profile = profileById(profileId);
  const estimate = {
    ...ESTIMATION_DEFAULTS, profileId, cacheMode: 'measured' as const,
    cacheWriteIds: { [tierId]: writeId }, pricingDate: inputs.pricingDate,
    tierWaitSeconds: { [tierId]: wait }, retryCount: 0, expiryRate: 0, offPeakShare: 0,
  };
  return priceTurn(profile, tierId, directStep(inputs, hit), estimate);
};
const assertDirectFace = (
  priced: ReturnType<typeof priceTurn>, expected: ReturnType<typeof manualFace>,
): void => {
  const keys = [['ordinary', 'ordinaryUsd'], ['cacheRead', 'cacheReadUsd'],
    ['cacheWrite', 'cacheWriteUsd'], ['output', 'outputUsd']] as const;
  for (const [faceKey, expectedKey] of keys) close(priced.face[faceKey], expected[expectedKey], faceKey);
  close(priced.face.ordinary + priced.face.cacheRead + priced.face.cacheWrite + priced.face.output,
    expected.tokenBillUsd, 'direct token bill');
};

const sonnetInputs = (tier: Route, write: string, wait: number): PolicyScenarioInputs =>
  inputsFor('anthropic-sonnet-5.6', tier, write, { queueWaitSeconds: wait });

test('four deterministic presets expose the declared stories', () => {
  assert.deepEqual(POLICY_PRESETS.map((item) => item.id),
    ['model-overkill', 'model-underpowered', 'provider-upstream', 'tier-ttl']);
  assert.deepEqual(POLICY_PRESETS.map((item) => item.story),
    ['model-overkill', 'model-underpowered', 'provider-upstream', 'tier-ttl']);
  for (const item of POLICY_PRESETS) {
    assert.deepEqual(runPolicyScenario(item.inputs), runPolicyScenario({ ...item.inputs }));
  }
});

test('Sonnet Live 5m and Batch 1h warm faces reconcile to independent catalog math', () => {
  const liveInputs = sonnetInputs('live', '5m', 0);
  const live = runPolicyScenario(liveInputs).policyBill;
  const liveExpected = manualFace(liveInputs, live.profile.id, 'live', '5m', true);
  assertFace(live, liveExpected);
  assertDirectFace(directPriceTurn(liveInputs, live.profile.id, 'live', '5m', true, 0), liveExpected);
  close(live.tokenBillUsd, 0.054, 'Live warm');
  const batchInputs = sonnetInputs('batch', '1h', 0);
  const batch = runPolicyScenario(batchInputs).policyBill;
  const batchExpected = manualFace(batchInputs, batch.profile.id, 'batch', '1h', true);
  assertFace(batch, batchExpected);
  assertDirectFace(directPriceTurn(batchInputs, batch.profile.id, 'batch', '1h', true, 0), batchExpected);
  close(batch.tokenBillUsd, 0.027, 'Batch warm');
});

test('Batch 5m expires at 1,800s while the Live baseline remains warm', () => {
  const inputs = sonnetInputs('batch', '5m', 1_800);
  const result = runPolicyScenario({ ...inputs, baselineTier: 'live', baselineCacheWriteId: '5m' });
  const expected = manualFace(inputs, inputs.profileId, 'batch', '5m', false);
  assert.equal(result.policyBill.cacheSurvivesQueue, false);
  assert.equal(result.policyBill.cacheHit, false);
  assert.equal(result.baselineBill.cacheHit, true);
  assert.equal(result.baselineBill.providerWaitSeconds, 0);
  assertFace(result.policyBill, expected);
  assertDirectFace(directPriceTurn(inputs, inputs.profileId, 'batch', '5m', false, 1_800), expected);
  close(result.policyBill.tokenBillUsd, 0.147, 'Batch miss');
  close(result.policyBill.tokenBillUsd / result.baselineBill.tokenBillUsd, 0.147 / 0.054, 'miss ratio');
});

test('TTL equality is a miss and one second less survives', () => {
  const boundary = runPolicyScenario(sonnetInputs('batch', '5m', 300)).policyBill;
  const inside = runPolicyScenario(sonnetInputs('batch', '5m', 299)).policyBill;
  assert.equal(boundary.cacheSurvivesQueue, false);
  assert.equal(boundary.cacheHit, false);
  assert.equal(inside.cacheSurvivesQueue, true);
  assert.equal(inside.cacheHit, true);
});

test('Batch 1h cold write reconciles at its TTL boundary', () => {
  const inputs = sonnetInputs('batch', '1h', 3_600);
  const bill = runPolicyScenario(inputs).policyBill;
  const expected = manualFace(inputs, inputs.profileId, 'batch', '1h', false);
  assert.equal(bill.cacheHit, false);
  assertFace(bill, expected);
  assertDirectFace(directPriceTurn(inputs, inputs.profileId, 'batch', '1h', false, 3_600), expected);
  close(bill.tokenBillUsd, 0.222, 'Batch 1h cold');
});

test('two Sonnet Live 5m writes cost more than one 1h write plus one read', () => {
  const profile = profileById('anthropic-sonnet-5.6');
  const tier = tierById(profile, 'live');
  const price = priceFor(profile, 'live', 100_000);
  const write5m = effectiveTestWrite(tier, '5m', CATALOG_DATE);
  const write1h = effectiveTestWrite(tier, '1h', CATALOG_DATE);
  const twoWrites = 2 * 100_000 * price.input * write5m.multiplier / 1_000_000;
  const writeAndRead = 100_000 * (price.input * write1h.multiplier + price.cacheRead) / 1_000_000;
  close(twoWrites, 0.50, 'two 5m writes');
  close(writeAndRead, 0.41, '1h write plus read');
});

test('Fable and Haiku rate ratios use the catalog band at 100k input', () => {
  const fable = priceFor(profileById('anthropic-fable-5.2'), 'live', 100_000);
  const haiku = priceFor(profileById('anthropic-haiku-5.5'), 'live', 100_000);
  close(fable.input / haiku.input, 80, 'input ratio');
  close(fable.output / haiku.output, 80, 'output ratio');
  close(fable.cacheRead / haiku.cacheRead, 20, 'cache-read ratio');
});

test('Haiku 102k request crosses the band cliff; priceTurn and manual math agree', () => {
  const inputs = preset('model-overkill');
  const result = runPolicyScenario(inputs);
  const expected = manualFace(inputs, inputs.profileId, 'live', '5m', true);
  assertFace(result.policyBill, expected);
  assertDirectFace(directPriceTurn(inputs, inputs.profileId, 'live', '5m', true, 0), expected);
  close(result.baselineBill.tokenBillUsd, 0.196, 'Fable warm');
  close(result.policyBill.tokenBillUsd, 0.016, 'Haiku >100k warm');
  const batchInputs = inputsFor('anthropic-haiku-5.5', 'batch', '5m', { queueWaitSeconds: 0 });
  const batch = runPolicyScenario(batchInputs).policyBill;
  assertFace(batch, manualFace(batchInputs, batch.profile.id, 'batch', '5m', true));
  close(batch.tokenBillUsd, 0.008, 'Haiku >100k Batch warm');
});

test('Luna and Sol warm and cold unit ratios are exact', () => {
  const inputs = preset('model-underpowered');
  const result = runPolicyScenario(inputs);
  close(result.warmUnitRatio, 16.875, 'warm ratio');
  close(result.coldUnitRatio, 20, 'cold ratio');
  close(result.breakEvenAttempts, result.warmUnitRatio, 'break-even');
  close(result.policyBill.tokenBillUsd, 0.0032, 'Luna warm');
  close(result.baselineBill.tokenBillUsd, 0.054, 'Sol warm');
  const lunaCold = manualFace(inputs, inputs.profileId, 'live', '30m', false).tokenBillUsd;
  const solCold = manualFace(inputs, inputs.baselineProfileId, 'live', '30m', false).tokenBillUsd;
  close(lunaCold, 0.0147, 'Luna cold');
  close(solCold, 0.294, 'Sol cold');
  close(solCold / lunaCold, 20, 'manual cold ratio');
});

test('OpenRouter Morph priority rates and fee remain distinct from token spend', () => {
  const inputs = preset('provider-upstream');
  const result = runPolicyScenario(inputs);
  const profile = profileById(inputs.profileId);
  const total = inputs.prefixTokens + inputs.freshInputTokens;
  const live = priceFor(profile, 'live', total);
  const priority = priceFor(profile, 'priority', total);
  close(priority.input / live.input, 7.8, 'Morph input ratio');
  close(priority.output / live.output, 2.365 / 0.27, 'Morph output ratio');
  assertFace(result.policyBill, manualFace(inputs, inputs.profileId, 'priority', 'implicit', true));
  close(result.policyBill.feeUsd, result.policyBill.tokenBillUsd * OPENROUTER_FEES.cardRate, 'card fee');
  close(result.policyBill.totalFaceUsd, result.policyBill.tokenBillUsd + result.policyBill.feeUsd, 'face total');
});

test('DeepSeek Batch savings derive from direct peak and OpenRouter Batch rates', () => {
  const total = 102_000;
  const direct = priceFor(profileById('deepseek-flash'), 'live', total);
  const profile = profileById('openrouter-deepseek-v4.1-flash-1214');
  const batch = priceFor(profile, 'batch', total);
  close(1 - batch.input / direct.input, 1 - 0.038 / 0.30, 'input saving');
  close(1 - batch.output / direct.output, 1 - 0.135 / 1.20, 'output saving');
  const inputs = inputsFor(profile.id, 'batch', 'implicit', { queueWaitSeconds: 0 });
  assertFace(runPolicyScenario(inputs).policyBill,
    manualFace(inputs, profile.id, 'batch', 'implicit', true));
});

test('Gemini direct and OpenRouter Batch hard expiries stay distinct', () => {
  const direct = runPolicyScenario(inputsFor('gemini-carbon', 'batch', 'implicit', { queueWaitSeconds: 0 }));
  const openrouter = runPolicyScenario(inputsFor('openrouter-gemini-carbon', 'batch', 'implicit', { queueWaitSeconds: 0 }));
  assert.equal(direct.policyBill.tier.expirySeconds, 172_800);
  assert.equal(openrouter.policyBill.tier.expirySeconds, 345_600);
});

test('Gemini future implicit write reprices Flex on 2027-01-12', () => {
  const inputs = inputsFor('gemini-carbon', 'flex', 'implicit', { queueWaitSeconds: 100_000 });
  const before = runPolicyScenario({ ...inputs, pricingDate: '2026-12-23' }).policyBill;
  const after = runPolicyScenario({ ...inputs, pricingDate: '2027-01-12' }).policyBill;
  assert.equal(before.cacheHit, false);
  assert.equal(after.cacheHit, false);
  assert.equal(before.write?.multiplier, 1);
  assert.equal(after.write?.multiplier, 1.25);
  assert.equal(after.write?.ttlSeconds, 300);
  assertFace(before, manualFace(inputs, inputs.profileId, 'flex', 'implicit', false));
  assertFace(after, manualFace({ ...inputs, pricingDate: '2027-01-12' }, inputs.profileId, 'flex', 'implicit', false));
  close(after.cacheWriteUsd, before.cacheWriteUsd * 1.25, 'future write premium');
});

test('Gemini Batch is unchanged by the future non-Batch write rule', () => {
  const inputs = inputsFor('gemini-carbon', 'batch', 'implicit', { queueWaitSeconds: 100_000 });
  const before = runPolicyScenario({ ...inputs, pricingDate: '2026-12-23' }).policyBill;
  const after = runPolicyScenario({ ...inputs, pricingDate: '2027-01-12' }).policyBill;
  assert.equal(before.write?.multiplier, 1);
  assert.equal(after.write?.multiplier, 1);
  close(after.tokenBillUsd, before.tokenBillUsd, 'Batch unchanged');
  assertFace(after, manualFace(inputs, inputs.profileId, 'batch', 'implicit', false));
});

test('post-promo Ultrafast price is six times Live, not the promo tier', () => {
  const profile = profileById('openai-gpt-6.2-sol');
  const actual = postPromoUltrafastPrice(profile, 100_000);
  const expected = scalePrice(priceFor(profile, 'live', 100_000), 6);
  assert.deepEqual(actual, expected);
  close(actual.input, 12, 'post-promo input');
  close(actual.output, 60, 'post-promo output');
  assert.notDeepEqual(actual, priceFor(profile, 'ultrafast', 100_000));
});

test('comparison keeps policy first and deduplicates declared targets', () => {
  const inputs = preset('tier-ttl');
  const policy = { profile: inputs.profileId, tier: inputs.tier, cache_write: inputs.cacheWriteId };
  const baseline = {
    profile: inputs.baselineProfileId, tier: inputs.baselineTier, cache_write: inputs.baselineCacheWriteId,
  };
  const bills = comparePolicyTargets(inputs, [policy, baseline, baseline]);
  assert.equal(bills.length, 2);
  assert.equal(bills[0].tier.id, 'batch');
  assert.equal(bills[1].tier.id, 'live');
  assert.deepEqual(bills[0], runPolicyScenario(inputs).policyBill);
});

test('cold prefix switch cost is zero for one profile and catalog-derived across profiles', () => {
  const crossed = runPolicyScenario(preset('model-overkill'));
  const expected = switchCostUsd(profileById('anthropic-fable-5.2'), profileById('anthropic-haiku-5.5'), 100_000);
  close(crossed.coldPrefixSwitchUsd, expected, 'cross-profile switch');
  const same = runPolicyScenario(sonnetInputs('live', '5m', 0));
  assert.equal(same.coldPrefixSwitchUsd, 0);
});

test('invalid tokens, attempts and queue waits throw explicit errors', () => {
  const inputs = sonnetInputs('live', '5m', 0);
  assert.throws(() => runPolicyScenario({ ...inputs, prefixTokens: -1 }), /prefixTokens/);
  assert.throws(() => runPolicyScenario({ ...inputs, outputTokens: Number.NaN }), /outputTokens/);
  assert.throws(() => runPolicyScenario({ ...inputs, attemptsPerPass: 0 }), /attemptsPerPass/);
  assert.throws(() => runPolicyScenario({ ...inputs, queueWaitSeconds: -1 }), /queueWaitSeconds/);
});

test('unknown profiles, tiers and write ids never fall back silently', () => {
  const inputs = sonnetInputs('live', '5m', 0);
  assert.throws(() => runPolicyScenario({ ...inputs, profileId: 'unknown' }), /Unknown batch provider profile/);
  assert.throws(() => runPolicyScenario({ ...inputs, tier: 'ultrafast' }), /Route ultrafast/);
  assert.throws(() => runPolicyScenario({ ...inputs, cacheWriteId: 'unknown' }), /Cache write/);
  assert.throws(() => runPolicyScenario({ ...inputs, cacheWriteId: '' }), /Cache write/);
  assert.throws(() => runPolicyScenario(inputsFor('deepseek-flash', 'batch', 'implicit')), /Route batch/);
});

test('deferred snapshot is separate from token bill and included in face total', () => {
  const bill = runPolicyScenario(sonnetInputs('batch', '5m', 1_800)).policyBill;
  assert.ok(bill.snapshotUsd > 0);
  assert.equal(bill.feeUsd, 0);
  close(bill.totalFaceUsd, bill.tokenBillUsd + bill.snapshotUsd, 'snapshot face total');
});
