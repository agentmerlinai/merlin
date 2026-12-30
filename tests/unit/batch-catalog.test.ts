import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG_DATE, DEEPSEEK_OFF_PEAK_SHARE, DEFAULT_PROFILE, OPENROUTER_FEES, PROVIDER_PROFILES,
  priceFor, profileById, tierById,
  type Price, type ProviderProfile, type Route,
} from '../../apps/web/src/data/batch-catalog.ts';
import {
  OPENAI_CACHE, OPENAI_LEGACY_CACHE, anthropicCacheForModel, anthropicMinTokens, offPeakShareAt, openaiCacheForModel,
} from '../../apps/web/src/data/batch-catalog-shared.ts';

const EXPECTED_PROFILES: readonly (readonly [string, string, Price])[] = [
  ['anthropic-haiku-5.5', 'claude-haiku-5-5', { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 }],
  ['anthropic-sonnet-5.6', 'claude-sonnet-5-6', { input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10 }],
  ['anthropic-opus-5.6', 'claude-opus-5-6', { input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 }],
  ['anthropic-fable-5.2', 'claude-fable-5-2', { input: 8, cacheRead: 0.2, cacheWrite: 10, output: 40 }],
  ['openai-gpt-6-luna', 'gpt-6-luna', { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 }],
  ['openai-gpt-6.1-terra', 'gpt-6.1-terra', { input: 1, cacheRead: 0.05, cacheWrite: 1.25, output: 5 }],
  ['openai-gpt-6.2-sol', 'gpt-6.2-sol', { input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10 }],
  ['openai-gpt-6.2-astra', 'gpt-6.2-astra', { input: 8, cacheRead: 0.4, cacheWrite: 10, output: 40 }],
  ['openai-gpt-6.3-astra', 'gpt-6.3-astra', { input: 8, cacheRead: 0.4, cacheWrite: 10, output: 40 }],
  ['gemini-carbon', 'gemini-4-carbon', { input: 4, cacheRead: 0.2, cacheWrite: 4, output: 20 }],
  ['gemini-neon', 'gemini-4-neon', { input: 3, cacheRead: 0.15, cacheWrite: 3, output: 15 }],
  ['gemini-helium', 'gemini-helium', { input: 1.5, cacheRead: 0.075, cacheWrite: 1.5, output: 7.5 }],
  ['deepseek-flash', 'deepseek-flash', { input: 0.3, cacheRead: 0.006, cacheWrite: 0.3, output: 1.2 }],
  ['openrouter-anthropic-haiku-5.5', 'anthropic/claude-haiku-5.5', { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 }],
  ['openrouter-anthropic-sonnet-5.6', 'anthropic/claude-sonnet-5.6', { input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10 }],
  ['openrouter-anthropic-opus-5.6', 'anthropic/claude-opus-5.6', { input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 }],
  ['openrouter-anthropic-fable-5.2', 'anthropic/claude-fable-5.2', { input: 8, cacheRead: 0.2, cacheWrite: 10, output: 40 }],
  ['openrouter-openai-gpt-6-luna', 'openai/gpt-6-luna', { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 }],
  ['openrouter-openai-gpt-6.1-terra', 'openai/gpt-6.1-terra', { input: 1, cacheRead: 0.05, cacheWrite: 1.25, output: 5 }],
  ['openrouter-openai-gpt-6.2-sol', 'openai/gpt-6.2-sol', { input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10 }],
  ['openrouter-openai-gpt-6.2-astra', 'openai/gpt-6.2-astra', { input: 8, cacheRead: 0.4, cacheWrite: 10, output: 40 }],
  ['openrouter-gemini-carbon', 'google/gemini-4-carbon', { input: 4, cacheRead: 0.2, cacheWrite: 4, output: 20 }],
  ['openrouter-gemini-neon', 'google/gemini-4-neon', { input: 3, cacheRead: 0.15, cacheWrite: 3, output: 15 }],
  ['openrouter-gemini-helium', 'google/gemini-helium', { input: 1.5, cacheRead: 0.075, cacheWrite: 1.5, output: 7.5 }],
  ['openrouter-deepseek-v4.1-flash-1214', 'deepseek/deepseek-v4.1-flash-1214', { input: 0.075, cacheRead: 0.004, cacheWrite: 0.075, output: 0.27 }],
  ['openrouter-glm-5.4', 'z-ai/glm-5.4', { input: 1.4, cacheRead: 0.26, cacheWrite: 1.4, output: 4.4 }],
];
const close = (actual: number, expected: number): void =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const priceClose = (actual: Price, expected: Price): void => {
  for (const key of ['input', 'cacheRead', 'cacheWrite', 'output'] as const) close(actual[key], expected[key]);
};
const routes = (id: string): readonly Route[] => profileById(id).tiers.map((tier) => tier.id);
const assertRoutes = (id: string, expected: readonly Route[]): void =>
  assert.deepEqual(new Set(routes(id)), new Set(expected));

test('public roster is exact, unique, dated, and excludes unapproved providers/models', () => {
  assert.equal(CATALOG_DATE, '2026-12-23');
  assert.deepEqual(Object.fromEntries(PROVIDER_PROFILES.map((p) => [p.id, p.modelId])),
    Object.fromEntries(EXPECTED_PROFILES.map(([id, modelId]) => [id, modelId])));
  assert.equal(new Set(PROVIDER_PROFILES.map((p) => p.id)).size, PROVIDER_PROFILES.length);
  assert.equal(DEFAULT_PROFILE.id, 'anthropic-sonnet-5.6');
  assert.ok(PROVIDER_PROFILES.every((p) => ['Anthropic', 'OpenAI', 'Gemini', 'DeepSeek', 'OpenRouter'].includes(p.provider)));
  assert.ok(!JSON.stringify(PROVIDER_PROFILES).toLowerCase().includes('vercel'));
});

test('every profile pins its actual live endpoint price', () => {
  for (const [id, , expected] of EXPECTED_PROFILES) priceClose(priceFor(profileById(id), 'live'), expected);
});

test('every tier has ordered open-ended bands, sources, and a consistent default write option', () => {
  for (const profile of PROVIDER_PROFILES) {
    assert.equal(new Set(profile.tiers.map((tier) => tier.id)).size, profile.tiers.length, profile.id);
    for (const tier of profile.tiers) {
      assert.equal(tier.bands.at(-1)?.maxInputTokens, null, `${profile.id}/${tier.id}`);
      assert.ok(tier.sources.length > 0 && tier.sources.every((source) => source.startsWith('https://')));
      assert.ok(tier.expirySeconds === null || tier.targetSeconds === null || tier.expirySeconds > tier.targetSeconds);
      const write = tier.cache.writes[0];
      assert.ok(write, `${profile.id}/${tier.id} missing default write`);
      for (const band of tier.bands) close(band.price.cacheWrite, write.multiplier * band.price.input);
    }
  }
});

test('Flex is scoped to direct Gemini profiles with verified facts', () => {
  for (const profile of PROVIDER_PROFILES) {
    const geminiDirect = ['gemini-carbon', 'gemini-neon', 'gemini-helium'].includes(profile.id);
    assert.equal(profile.tiers.some((tier) => tier.id === 'flex'), geminiDirect, profile.id);
  }
  for (const id of ['gemini-carbon', 'gemini-neon', 'gemini-helium']) {
    const profile = profileById(id);
    const flex = tierById(profile, 'flex');
    const live = priceFor(profile, 'live');
    priceClose(priceFor(profile, 'flex'), { ...live, input: live.input * 0.5, cacheRead: live.cacheRead * 0.5, cacheWrite: live.cacheWrite * 0.5, output: live.output * 0.5 });
    assert.equal(flex.label, 'Flex');
    assert.equal(flex.freezeWhileWaiting, true);
    assert.equal(flex.typicalWaitSeconds, 180);
    assert.equal(flex.targetSeconds, 900);
    assert.ok(flex.sources.includes('https://ai.google.dev/gemini-api/docs/flex-inference.md'));
    assert.deepEqual(flex.cache.futureWrite, { effectiveDate: '2027-01-12', multiplier: 1.25, ttlSeconds: 300 });
    assert.equal(tierById(profile, 'batch').cache.futureWrite, undefined);
  }
});

test('OpenAI GPT-6.3 Astra pins official rates, pools, and omits Ultrafast/Flex', () => {
  const profile = profileById('openai-gpt-6.3-astra');
  assertRoutes(profile.id, ['live', 'background2h', 'background8h', 'batch', 'priority']);
  priceClose(priceFor(profile, 'live'), { input: 8, cacheRead: 0.4, cacheWrite: 10, output: 40 });
  priceClose(priceFor(profile, 'live', 272_001), { input: 16, cacheRead: 0.8, cacheWrite: 20, output: 60 });
  priceClose(priceFor(profile, 'background2h'), { input: 5.6, cacheRead: 0.28, cacheWrite: 7, output: 28 });
  priceClose(priceFor(profile, 'background8h'), { input: 4.8, cacheRead: 0.24, cacheWrite: 6, output: 24 });
  priceClose(priceFor(profile, 'batch'), { input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 });
  assert.equal(tierById(profile, 'live').cachePool, undefined);
  assert.equal(tierById(profile, 'priority').cachePool, undefined);
  assert.equal(tierById(profile, 'background2h').cachePool, 'openai-background');
  assert.equal(tierById(profile, 'background8h').cachePool, 'openai-background');
  assert.equal(tierById(profile, 'batch').cachePool, 'openai-batch');
  assert.throws(() => tierById(profile, 'ultrafast'), /not priced/);
  assert.throws(() => tierById(profile, 'flex'), /not priced/);
});

test('selectors reject unknown profiles/routes and priceFor rejects only unpriced bands', () => {
  assert.throws(() => profileById('vercel'), /Unknown batch provider profile/);
  assert.throws(() => tierById(profileById('deepseek-flash'), 'batch'), /not priced/);
  const base = tierById(DEFAULT_PROFILE, 'live');
  const basePrice = priceFor(DEFAULT_PROFILE, 'live');
  const capped: ProviderProfile = { ...DEFAULT_PROFILE, tiers: [{ ...base, bands: [{ maxInputTokens: 10, price: basePrice }] }] };
  assert.throws(() => priceFor(capped, 'live', 11), /No price band/);
  assert.equal(priceFor(capped, 'live', 10), basePrice);
});

test('Haiku and OpenAI thresholds are rate bands, not input caps', () => {
  const haiku = profileById('anthropic-haiku-5.5');
  priceClose(priceFor(haiku, 'live', 100_000), { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 });
  priceClose(priceFor(haiku, 'live', 100_001), { input: 0.5, cacheRead: 0.05, cacheWrite: 0.625, output: 2.5 });
  priceClose(priceFor(haiku, 'batch', 100_001), { input: 0.25, cacheRead: 0.025, cacheWrite: 0.3125, output: 1.25 });
  const sol = profileById('openai-gpt-6.2-sol');
  priceClose(priceFor(sol, 'live', 272_000), { input: 2, cacheRead: 0.1, cacheWrite: 2.5, output: 10 });
  priceClose(priceFor(sol, 'live', 272_001), { input: 4, cacheRead: 0.2, cacheWrite: 5, output: 15 });
  priceClose(priceFor(sol, 'background2h', 9_999_999), { input: 2.8, cacheRead: 0.14, cacheWrite: 3.5, output: 10.5 });
  priceClose(priceFor(sol, 'priority', 272_001), { input: 8, cacheRead: 0.4, cacheWrite: 10, output: 30 });
  const orHaiku = profileById('openrouter-anthropic-haiku-5.5');
  priceClose(priceFor(orHaiku, 'batch', 100_001), { input: 0.25, cacheRead: 0.025, cacheWrite: 0.3125, output: 1.25 });
  assert.match(tierById(orHaiku, 'batch').note ?? '', /Long band uses the pinned upstream list price/);
  const orSol = profileById('openrouter-openai-gpt-6.2-sol');
  priceClose(priceFor(orSol, 'live', 272_001), { input: 4, cacheRead: 0.2, cacheWrite: 5, output: 15 });
});

test('mode roster follows model and endpoint support instead of generic assumptions', () => {
  assertRoutes('openai-gpt-6-luna', ['live', 'background2h', 'background8h', 'batch', 'priority']);
  assertRoutes('openai-gpt-6.1-terra', ['live', 'background2h', 'background8h', 'batch', 'priority']);
  assertRoutes('openai-gpt-6.2-sol', ['live', 'background2h', 'background8h', 'batch', 'priority', 'ultrafast']);
  assertRoutes('openai-gpt-6.2-astra', ['live', 'background2h', 'background8h', 'batch', 'priority', 'ultrafast']);
  assertRoutes('openrouter-openai-gpt-6.2-sol', ['live', 'batch', 'priority', 'ultrafast']);
  assertRoutes('openrouter-openai-gpt-6.2-astra', ['live', 'batch', 'priority', 'ultrafast']);
  assertRoutes('openrouter-deepseek-v4.1-flash-1214', ['live', 'priority', 'batch', 'ultrafast']);
  assertRoutes('deepseek-flash', ['live']);
  assertRoutes('openrouter-glm-5.4', ['live']);
  assertRoutes('anthropic-fable-5.2', ['live', 'batch', 'priority']);
  assertRoutes('anthropic-opus-5.6', ['live', 'batch', 'priority']);
  assertRoutes('openrouter-anthropic-opus-5.6', ['live', 'batch']);
  const opus = profileById('anthropic-opus-5.6');
  const opusPriority = tierById(opus, 'priority');
  priceClose(priceFor(opus, 'priority'), { input: 8, cacheRead: 0.4, cacheWrite: 10, output: 40 });
  assert.match(opusPriority.endpoint, /Google Cloud Anthropic-managed/);
  assert.match(opusPriority.note ?? '', /differs from Live\/Batch/);
});

test('Ultrafast is scoped to verified models, pinned at promo rates, and never extrapolated', () => {
  const sol = profileById('openai-gpt-6.2-sol');
  priceClose(priceFor(sol, 'ultrafast'), { input: 6, cacheRead: 0.3, cacheWrite: 7.5, output: 30 });
  priceClose(priceFor(sol, 'ultrafast', 272_001), { input: 12, cacheRead: 0.6, cacheWrite: 15, output: 45 });
  const astra = profileById('openai-gpt-6.2-astra');
  priceClose(priceFor(astra, 'ultrafast'), { input: 24, cacheRead: 1.2, cacheWrite: 30, output: 120 });
  priceClose(priceFor(astra, 'ultrafast', 272_001), { input: 48, cacheRead: 2.4, cacheWrite: 60, output: 180 });
  for (const profile of [sol, astra]) {
    const tier = tierById(profile, 'ultrafast');
    assert.equal(tier.label, 'Ultrafast');
    assert.match(tier.endpoint, /service_tier="ultrafast"/);
    assert.match(tier.note ?? '', /Rates pinned 2026-12-23/);
    assert.match(tier.note ?? '', /2027-02-28 PT/);
    assert.match(tier.note ?? '', /6x Standard from 2027-03-01/);
    assert.match(tier.note ?? '', /cache-only price-date control does not reprice Ultrafast/);
  }
  for (const id of ['openai-gpt-6-luna', 'openai-gpt-6.1-terra',
    'openrouter-openai-gpt-6-luna', 'openrouter-openai-gpt-6.1-terra']) {
    assert.throws(() => tierById(profileById(id), 'ultrafast'), /not priced/, id);
  }
  const orSol = profileById('openrouter-openai-gpt-6.2-sol');
  priceClose(priceFor(orSol, 'ultrafast'), { input: 6, cacheRead: 0.3, cacheWrite: 7.5, output: 30 });
  priceClose(priceFor(orSol, 'ultrafast', 272_001), { input: 12, cacheRead: 0.6, cacheWrite: 15, output: 45 });
  const orAstra = profileById('openrouter-openai-gpt-6.2-astra');
  priceClose(priceFor(orAstra, 'ultrafast'), { input: 24, cacheRead: 1.2, cacheWrite: 30, output: 120 });
  priceClose(priceFor(orAstra, 'ultrafast', 272_001), { input: 48, cacheRead: 2.4, cacheWrite: 60, output: 180 });
  for (const profile of [orSol, orAstra]) {
    const tier = tierById(profile, 'ultrafast');
    assert.equal(tier.label, 'Ultrafast');
    assert.match(tier.endpoint, /openai\/ultrafast/);
    assert.match(tier.endpoint, /service_tier="ultrafast"/);
    assert.match(tier.note ?? '', /2027-02-28 PT/);
    assert.match(tier.note ?? '', /No future OpenRouter rate is extrapolated/);
  }
  const flash = profileById('openrouter-deepseek-v4.1-flash-1214');
  priceClose(priceFor(flash, 'ultrafast'), { input: 0.375, cacheRead: 0.0075, cacheWrite: 0.375, output: 1.5 });
  const flashTier = tierById(flash, 'ultrafast');
  assert.equal(flashTier.label, 'Ultrafast');
  assert.match(flashTier.endpoint, /fireworks\/ultrafast/);
  assert.match(flashTier.endpoint, /service_tier="ultrafast"/);
  assert.doesNotMatch(flashTier.note ?? '', /2027-02-28/);
  assert.throws(() => tierById(profileById('deepseek-flash'), 'ultrafast'), /not priced/);
});

test('target, hard expiry, and expired billing remain distinct', () => {
  const gemini = tierById(profileById('gemini-helium'), 'batch');
  assert.equal(gemini.targetSeconds, 86_400);
  assert.equal(gemini.expirySeconds, 172_800);
  assert.equal(gemini.expiredBilling, 'unknown');
  const vertex = tierById(profileById('openrouter-gemini-helium'), 'batch');
  assert.equal(vertex.targetSeconds, null);
  assert.equal(vertex.expirySeconds, 345_600);
  assert.match(vertex.endpoint, /google-vertex\/global/);
  const background = tierById(profileById('openai-gpt-6-luna'), 'background8h');
  assert.equal(background.targetSeconds, 28_800);
  assert.equal(background.expirySeconds, null);
  assert.equal(tierById(profileById('openrouter-deepseek-v4.1-flash-1214'), 'batch').expirySeconds, null);
  assert.equal(tierById(profileById('anthropic-sonnet-5.6'), 'batch').expiredBilling, 'unbilled');
});

test('cache TTL options use multipliers on the current band input', () => {
  const sonnet = profileById('anthropic-sonnet-5.6');
  const sonnetLive = tierById(sonnet, 'live');
  assert.equal(sonnetLive.cache.minTokens, 512);
  assert.deepEqual(sonnetLive.cache.writes.map((write) => [write.id, write.multiplier]), [['5m', 1.25], ['1h', 2]]);
  close(2 * priceFor(sonnet, 'live').input, 4);
  close(2 * priceFor(sonnet, 'batch').input, 2);
  const sol = profileById('openai-gpt-6.2-sol');
  const solLive = tierById(sol, 'live');
  assert.deepEqual(solLive.cache.writes.map((write) => [write.id, write.multiplier]), [['30m', 1.25], ['12h', 2.5]]);
  close(2.5 * priceFor(sol, 'live', 272_001).input, 10);
  assert.equal(solLive.cache.minTokens, 1_024);
});

test('Gemini implicit cache is not given an unsupported explicit storage product', () => {
  for (const id of ['gemini-carbon', 'gemini-neon', 'gemini-helium']) {
    const profile = profileById(id);
    const live = tierById(profile, 'live');
    assert.equal(live.cache.minTokens, 4_096);
    assert.equal(live.cache.recomputeTokens, 2_050);
    assert.equal(live.cache.retentionSeconds, null);
    assert.deepEqual(live.cache.writes.map((write) => write.id), ['implicit']);
    assert.equal(live.cache.storageUsdPerMillionTokenHour, undefined);
    assert.deepEqual(live.cache.futureWrite, { effectiveDate: '2027-01-12', multiplier: 1.25, ttlSeconds: 300 });
    assert.match(live.cache.note, /explicit cachedContent\/storage is unsupported/);
    assert.match(tierById(profile, 'batch').endpoint, new RegExp(`${profile.modelId}:batchGenerateContent`));
    assert.equal(tierById(profile, 'batch').cache.futureWrite, undefined);
  }
  assert.equal(tierById(profileById('openrouter-gemini-helium'), 'live').cache.futureWrite, undefined);
});

test('Anthropic cache minimum is per-model, not a uniform 512', () => {
  const expected: readonly (readonly [string, number])[] = [
    ['claude-fable-5-2', 512], ['anthropic/claude-mythos-5.1', 512],
    ['claude-opus-5', 512], ['anthropic/claude-opus-5.5', 512], ['claude-opus-5-6', 512],
    ['claude-sonnet-5-5', 512], ['anthropic/claude-sonnet-5.6', 512], ['claude-haiku-5-5', 512],
    ['claude-opus-4-8', 1_024], ['anthropic/claude-opus-4.1', 1_024],
    ['claude-sonnet-5', 1_024], ['anthropic/claude-sonnet-4.6', 1_024],
    ['claude-opus-4-7', 2_048],
    ['claude-opus-4-6', 4_096], ['anthropic/claude-opus-4.5', 4_096], ['claude-haiku-4-5', 4_096],
  ];
  for (const [modelId, minTokens] of expected) {
    assert.equal(anthropicMinTokens(modelId), minTokens, modelId);
    assert.equal(anthropicCacheForModel(modelId).minTokens, minTokens, modelId);
  }
  // Every Anthropic model currently in the catalog is a 5.x model at the 512 minimum.
  for (const profile of PROVIDER_PROFILES.filter((p) => p.modelId.includes('claude-'))) {
    for (const tier of profile.tiers) assert.equal(tier.cache.minTokens, 512, `${profile.id}/${tier.id}`);
  }
});

test('OpenAI cache era: legacy implicit pre-5.6, 30m/12h writes from 5.6', () => {
  for (const modelId of ['openai/gpt-5.5', 'openai/gpt-5.4', 'gpt-4.1', 'gpt-4o']) {
    assert.equal(openaiCacheForModel(modelId), OPENAI_LEGACY_CACHE, modelId);
  }
  assert.equal(OPENAI_LEGACY_CACHE.minTokens, 1_024);
  assert.equal(OPENAI_LEGACY_CACHE.retentionSeconds, 86_400);
  assert.deepEqual(OPENAI_LEGACY_CACHE.writes.map((w) => [w.id, w.ttlSeconds, w.multiplier]), [['implicit', 86_400, 1]]);
  assert.match(OPENAI_LEGACY_CACHE.note, /24h or in_memory/);
  for (const modelId of ['openai/gpt-5.6-sol', 'openai/gpt-6-luna', 'openai/gpt-6.2-sol']) {
    assert.equal(openaiCacheForModel(modelId), OPENAI_CACHE, modelId);
  }
  // No pre-5.6 OpenAI model is in the catalog, so no catalog tier uses the legacy cache or its prices.
  for (const profile of PROVIDER_PROFILES.filter((p) => p.provider === 'OpenAI' || p.id.includes('openai'))) {
    for (const tier of profile.tiers) assert.deepEqual(tier.cache.writes.map((w) => w.id), ['30m', '12h'], `${profile.id}/${tier.id}`);
  }
});

test('DeepSeek direct peak/cache clock and off-peak spend share are pinned', () => {
  const profile = profileById('deepseek-flash');
  priceClose(priceFor(profile, 'live'), { input: 0.3, cacheRead: 0.006, cacheWrite: 0.3, output: 1.2 });
  assert.equal(profile.clock?.offPeakMultiplier, 0.5);
  assert.equal(offPeakShareAt(profile, Date.UTC(2026, 5, 3, 2)), 0);
  assert.equal(offPeakShareAt(profile, Date.UTC(2026, 5, 3, 5)), 1);
  assert.equal(tierById(profile, 'live').cache.retentionSeconds, null);
  close(DEEPSEEK_OFF_PEAK_SHARE, 133 / 203);
});

test('OpenRouter Gemini keeps AI Studio modes separate from Vertex Batch rates', () => {
  const profile = profileById('openrouter-gemini-helium');
  priceClose(priceFor(profile, 'priority'), { input: 2.7, cacheRead: 0.135, cacheWrite: 2.7, output: 13.5 });
  priceClose(priceFor(profile, 'batch'), { input: 0.75, cacheRead: 0.0375, cacheWrite: 0.75, output: 3.75 });
  assert.match(tierById(profile, 'live').endpoint, /google-ai-studio/);
  assert.match(tierById(profile, 'priority').endpoint, /google-ai-studio\/priority/);
  assert.match(tierById(profile, 'batch').endpoint, /google-vertex\/global/);
});

test('OpenRouter DeepSeek uses actual independent standard/priority/batch tag rates', () => {
  const profile = profileById('openrouter-deepseek-v4.1-flash-1214');
  priceClose(priceFor(profile, 'live'), { input: 0.075, cacheRead: 0.004, cacheWrite: 0.075, output: 0.27 });
  priceClose(priceFor(profile, 'priority'), { input: 0.585, cacheRead: 0.045, cacheWrite: 0.585, output: 2.365 });
  priceClose(priceFor(profile, 'batch'), { input: 0.038, cacheRead: 0.002, cacheWrite: 0.038, output: 0.135 });
  assert.match(tierById(profile, 'priority').endpoint, /morph\/fast/);
  assert.ok(tierById(profile, 'batch').sources.some((source) => source.includes(':batch/endpoints')));
  assert.equal(profile.clock, undefined);
});

test('OpenRouter closed-model tiers pin tags and do not invent Background', () => {
  const luna = profileById('openrouter-openai-gpt-6-luna');
  priceClose(priceFor(luna, 'priority'), { input: 0.2, cacheRead: 0.02, cacheWrite: 0.25, output: 1 });
  assert.match(tierById(luna, 'priority').endpoint, /openai\/fast/);
  assert.ok(!routes(luna.id).includes('background2h'));
  const fable = profileById('openrouter-anthropic-fable-5.2');
  priceClose(priceFor(fable, 'priority'), { input: 16, cacheRead: 0.4, cacheWrite: 20, output: 80 });
  assert.match(tierById(fable, 'priority').endpoint, /anthropic\/fast/);
});

test('OpenRouter GLM uses the verified Z.AI live tag and records missing Batch', () => {
  const profile = profileById('openrouter-glm-5.4');
  priceClose(priceFor(profile, 'live'), { input: 1.4, cacheRead: 0.26, cacheWrite: 1.4, output: 4.4 });
  assert.match(tierById(profile, 'live').endpoint, /z-ai\/fp8/);
  assert.ok(tierById(profile, 'live').sources.some((source) => source.includes('glm-5.4:batch/endpoints')));
  assert.throws(() => tierById(profile, 'batch'), /not priced/);
});

test('OpenRouter fees remain separate from token prices', () => {
  assert.deepEqual(OPENROUTER_FEES, {
    cardRate: 0.055, cardMinimum: 0.8, cryptoRate: 0.05, businessRate: 0.08,
    byokRate: 0.05, byokFreeMonthly: 25_000, source: 'https://openrouter.ai/pricing.md',
  });
  assert.ok(PROVIDER_PROFILES.filter((p) => p.provider === 'OpenRouter').every((p) =>
    p.tiers.every((tier) => tier.note?.includes('fees are separate')
      && tier.sources.includes(OPENROUTER_FEES.source)
      && tier.sources.includes('https://openrouter.ai/docs/faq.md#pricing-and-fees'))));
});
