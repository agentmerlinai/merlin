import {
  CATALOG_SOURCES as S, GEMINI_CACHE, OPENAI_CACHE, OPENAI_ULTRAFAST_PROMO_MULTIPLIER, OPENAI_ULTRAFAST_PROMO_NOTE, anthropicCacheForModel, automaticCache,
  deepseekOffPeakShareAt, makeProfile, makeTier, meteredPrice, rateBands, scaleBands, usdPrice,
  withCacheNote, withFutureWrite,
  type Cache, type ProviderProfile, type Tier, type TierOptions,
} from './batch-catalog-shared.ts';

type TierFact = { endpoint: string; sources: readonly string[]; options: TierOptions };

const anthropicLive = (bands: Tier['bands'], cache: Cache): Tier => makeTier(
  'live', 'https://api.anthropic.com/v1/messages · speed omitted (standard)',
  [S.anthropicModels, S.anthropicPricing, S.anthropicCaching], bands, cache,
);
const anthropicBatch = (bands: Tier['bands'], cache: Cache): Tier => makeTier(
  'batch', 'https://api.anthropic.com/v1/messages/batches',
  [S.anthropicPricing, S.anthropicBatch, S.anthropicCaching], scaleBands(bands, 0.5), cache,
  {
    typicalWaitSeconds: 3_600, expirySeconds: 86_400, freezeWhileWaiting: true, expiredBilling: 'unbilled',
    note: 'Most batches finish in under 1h; 24h is a hard expiry, not a target. Expired/unrun requests are unbilled; completed requests are billed. Use 1h writes for cross-batch reuse.',
  },
);
const anthropicPriority = (bands: Tier['bands'], cache: Cache): Tier => makeTier(
  'priority', 'https://api.anthropic.com/v1/messages · speed="fast"',
  [S.anthropicPricing, S.anthropicFast, S.anthropicCaching], scaleBands(bands, 2), cache,
  { note: 'First-party Fast mode is mapped to the shared priority route; cache multipliers stack on the 2x input/output rates.' },
);
const anthropicGooglePriority = (bands: Tier['bands'], cache: Cache): Tier => makeTier(
  'priority', 'Google Cloud Anthropic-managed Messages API · model="claude-opus-5-6" · speed="fast"',
  [S.anthropicModels, S.anthropicPricing, S.anthropicFast, S.anthropicCaching], scaleBands(bands, 2), cache,
  { note: 'Opus 5.6 Fast is verified at 2x only on Anthropic-managed Google Cloud, not first-party or Google-managed pricing. This supplier differs from Live/Batch.' },
);
const anthropicProfile = (
  id: string, model: string, modelId: string, bands: Tier['bands'],
  fast: 'first-party' | 'google-cloud' | null = null,
): ProviderProfile => {
  const cache = anthropicCacheForModel(modelId);
  return makeProfile(id, 'Anthropic', model, modelId, [
    anthropicLive(bands, cache), anthropicBatch(bands, cache),
    ...(fast ? [fast === 'first-party' ? anthropicPriority(bands, cache) : anthropicGooglePriority(bands, cache)] : []),
  ]);
};

const OPENAI_TIER_FACTS = {
  live: {
    endpoint: 'https://api.openai.com/v1/responses · service_tier="default"',
    sources: [S.openaiPricing, S.openaiCaching], options: { note: 'Standard processing.' },
  },
  background2h: {
    endpoint: 'https://api.openai.com/v1/responses · background=true · background_options.completion_window="2h" · service_tier="default"',
    sources: [S.openaiPricing, S.openaiBackground, S.openaiCaching],
    options: {
      typicalWaitSeconds: 7_200, targetSeconds: 7_200, freezeWhileWaiting: true, cachePool: 'openai-background',
      note: 'The 2h target is not a hard expiry; typical wait is set to the target for planning. Background cache entries are isolated from Standard.',
    },
  },
  background8h: {
    endpoint: 'https://api.openai.com/v1/responses · background=true · background_options.completion_window="8h" · service_tier="default"',
    sources: [S.openaiPricing, S.openaiBackground, S.openaiCaching],
    options: {
      typicalWaitSeconds: 28_800, targetSeconds: 28_800, freezeWhileWaiting: true, cachePool: 'openai-background',
      note: 'The 8h target is not a hard expiry; typical wait is set to the target for planning. Background cache entries are isolated from Standard.',
    },
  },
  batch: {
    endpoint: 'https://api.openai.com/v1/batches · endpoint="/v1/responses" · completion_window="24h"',
    sources: [S.openaiPricing, S.openaiBatch, S.openaiCaching],
    options: {
      typicalWaitSeconds: 1_920, expirySeconds: 86_400, freezeWhileWaiting: true, expiredBilling: 'unbilled', cachePool: 'openai-batch',
      note: '1,920s is a planning seed. The 24h window is a hard expiry; completed requests are billed and unfinished expired requests are unbilled.',
    },
  },
  priority: {
    endpoint: 'https://api.openai.com/v1/responses · service_tier="fast"',
    sources: [S.openaiPricing, S.openaiFast, S.openaiCaching],
    options: { note: 'Fast mode and priority are equivalent request spellings; Fast costs 2x Standard. No completion target or hard expiry.' },
  },
  ultrafast: {
    endpoint: 'https://api.openai.com/v1/responses · service_tier="ultrafast"',
    sources: [S.openaiPricing, S.openaiUltrafast, S.openaiCaching],
    options: { note: OPENAI_ULTRAFAST_PROMO_NOTE },
  },
} satisfies Record<string, TierFact>;
type OpenAIRoute = keyof typeof OPENAI_TIER_FACTS;

const openaiTier = (route: OpenAIRoute, bands: Tier['bands']): Tier => {
  const fact = OPENAI_TIER_FACTS[route];
  return makeTier(route, fact.endpoint, fact.sources, bands, OPENAI_CACHE, fact.options);
};
const openaiProfile = (
  id: string, model: string, modelId: string, bands: Tier['bands'], ultrafast = false,
): ProviderProfile => makeProfile(id, 'OpenAI', model, modelId, [
  openaiTier('live', bands),
  openaiTier('background2h', scaleBands(bands, 0.7)),
  openaiTier('background8h', scaleBands(bands, 0.6)),
  openaiTier('batch', scaleBands(bands, 0.5)),
  openaiTier('priority', scaleBands(bands, 2)),
  ...(ultrafast ? [openaiTier('ultrafast', scaleBands(bands, OPENAI_ULTRAFAST_PROMO_MULTIPLIER))] : []),
]);
const openaiBands = (
  input: number, output: number, readMultiplier: number, longInput: number, longOutput: number,
): Tier['bands'] => rateBands(
  meteredPrice(input, output, readMultiplier, 1.25),
  meteredPrice(longInput, longOutput, readMultiplier, 1.25),
);

const GEMINI_TIER_FACTS = {
  live: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/interactions · service_tier="standard"',
    sources: [S.geminiPricing, S.geminiCaching], options: { note: 'Standard Gemini Developer API processing.' },
  },
  flex: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/interactions · service_tier="flex"',
    sources: [S.geminiPricing, S.geminiFlex, S.geminiCaching],
    options: {
      typicalWaitSeconds: 180, targetSeconds: 900, freezeWhileWaiting: true,
      note: 'Flex is synchronous with variable latency and a 1-15 min target; 180s is a planning seed. 50% off Standard, best-effort and sheddable under load.',
    },
  },
  batch: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/{modelId}:batchGenerateContent',
    sources: [S.geminiPricing, S.geminiBatch, S.geminiCaching],
    options: {
      typicalWaitSeconds: 1_920, targetSeconds: 86_400, expirySeconds: 172_800, freezeWhileWaiting: true,
      note: '24h is the target and 48h is the distinct hard expiry; expired-job billing is not established. 1,920s is a planning seed. Batch is exempt from the 2027-01-12 cache-write change for now.',
    },
  },
  priority: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/interactions · service_tier="priority"',
    sources: [S.geminiPricing, S.geminiPriority, S.geminiCaching],
    options: { note: 'These models cost 1.8x Standard. Priority can gracefully downgrade to Standard; monitor the response service_tier.' },
  },
} satisfies Record<string, TierFact>;
type GeminiRoute = keyof typeof GEMINI_TIER_FACTS;

const geminiCache = (route: GeminiRoute): Cache => {
  const change = route === 'batch'
    ? 'Batch remains exempt from the dated write premium for now.'
    : 'On 2027-01-12, non-Batch writes become 1.25x and the default minimum TTL becomes 5m.';
  const support = 'Gemini Developer API Gemini 4 supports implicit caching only; explicit cachedContent/storage is unsupported.';
  const cache = withCacheNote(GEMINI_CACHE, `${support} ${GEMINI_CACHE.note} ${change}`);
  return route === 'batch' ? cache : withFutureWrite(cache, '2027-01-12', 1.25, 300);
};
const geminiTier = (route: GeminiRoute, modelId: string, bands: Tier['bands']): Tier => {
  const fact = GEMINI_TIER_FACTS[route];
  const endpoint = fact.endpoint.replace('{modelId}', modelId);
  return makeTier(route, endpoint, fact.sources, bands, geminiCache(route), fact.options);
};
const geminiProfile = (id: string, model: string, modelId: string, input: number, output: number): ProviderProfile => {
  const bands = rateBands(meteredPrice(input, output, 0.05));
  return makeProfile(id, 'Gemini', model, modelId, [
    geminiTier('live', modelId, bands), geminiTier('flex', modelId, scaleBands(bands, 0.5)),
    geminiTier('batch', modelId, scaleBands(bands, 0.5)), geminiTier('priority', modelId, scaleBands(bands, 1.8)),
  ]);
};

const deepseekCache = automaticCache(
  'Direct implicit disk cache is best-effort and usually clears within hours to days. Peak rates are pinned; the 0.5 off-peak clock multiplier applies to every bucket. No direct Batch API is documented.',
);
const deepseekLive = makeTier(
  'live', 'https://api.deepseek.com/chat/completions · model="deepseek-flash"',
  [S.deepseekPricing, S.deepseekCaching],
  rateBands(usdPrice(0.30, 0.006, 0.30, 1.20)), deepseekCache,
  { note: 'Only the direct synchronous route is priced; no direct Batch, Background, or Priority tier is inferred.' },
);

export const DIRECT_PROFILES: readonly ProviderProfile[] = [
  anthropicProfile('anthropic-haiku-5.5', 'Claude Haiku 5.5', 'claude-haiku-5-5', rateBands(
    meteredPrice(0.10, 0.50, 0.10, 1.25), meteredPrice(0.50, 2.50, 0.10, 1.25), 100_000,
  )),
  anthropicProfile('anthropic-sonnet-5.6', 'Claude Sonnet 5.6', 'claude-sonnet-5-6', rateBands(meteredPrice(2, 10, 0.05, 1.25))),
  anthropicProfile('anthropic-opus-5.6', 'Claude Opus 5.6', 'claude-opus-5-6', rateBands(meteredPrice(4, 20, 0.05, 1.25)), 'google-cloud'),
  anthropicProfile('anthropic-fable-5.2', 'Claude Fable 5.2', 'claude-fable-5-2', rateBands(meteredPrice(8, 40, 0.025, 1.25)), 'first-party'),
  openaiProfile('openai-gpt-6-luna', 'GPT-6 Luna', 'gpt-6-luna', openaiBands(0.10, 0.50, 0.10, 0.20, 0.75)),
  openaiProfile('openai-gpt-6.1-terra', 'GPT-6.1 Terra', 'gpt-6.1-terra', openaiBands(1, 5, 0.05, 2, 7.50)),
  openaiProfile('openai-gpt-6.2-sol', 'GPT-6.2 Sol', 'gpt-6.2-sol', openaiBands(2, 10, 0.05, 4, 15), true),
  openaiProfile('openai-gpt-6.2-astra', 'GPT-6.2 Astra', 'gpt-6.2-astra', openaiBands(8, 40, 0.05, 16, 60), true),
  openaiProfile('openai-gpt-6.3-astra', 'GPT-6.3 Astra', 'gpt-6.3-astra', openaiBands(8, 40, 0.05, 16, 60), false),
  geminiProfile('gemini-carbon', 'Gemini Carbon', 'gemini-4-carbon', 4, 20),
  geminiProfile('gemini-neon', 'Gemini Neon', 'gemini-4-neon', 3, 15),
  geminiProfile('gemini-helium', 'Gemini Helium', 'gemini-helium', 1.50, 7.50),
  makeProfile('deepseek-flash', 'DeepSeek', 'V4.1 Flash 1214', 'deepseek-flash', [deepseekLive], { offPeakMultiplier: 0.5, offPeakShareAt: deepseekOffPeakShareAt }),
];
