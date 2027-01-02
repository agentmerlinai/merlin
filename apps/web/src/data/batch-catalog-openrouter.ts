import {
  CATALOG_SOURCES as S, GEMINI_CACHE, OPENAI_ULTRAFAST_PROMO_MULTIPLIER, OPENAI_ULTRAFAST_PROMO_NOTE, anthropicCacheForModel, automaticCache, openaiCacheForModel,
  makeProfile, makeTier, meteredPrice, rateBands, scaleBands, usdPrice, withCacheNote,
  type Cache, type ProviderProfile, type Route, type Tier, type TierOptions,
} from './batch-catalog-shared.ts';

const orEndpointSource = (modelId: string, route: Route): string =>
  `https://openrouter.ai/api/v1/models/${modelId}${route === 'batch' ? ':batch' : ''}/endpoints`;
const orEndpoint = (modelId: string, route: Route, tag: string, api: string): string => {
  const serviceTier = route === 'live' ? 'default' : route === 'batch' ? null : route;
  const selector = `model=${modelId} · provider.only=["${tag}"]`;
  if (route === 'batch') {
    return `POST https://openrouter.ai/api/v1/batches · ${selector} · endpoint=${api} · rate variant=${modelId}:batch`;
  }
  return `POST https://openrouter.ai/api/v1${api} · ${selector} · service_tier="${serviceTier}"`;
};
const orSources = (modelId: string, route: Route, extra: readonly string[]): readonly string[] => [
  orEndpointSource(modelId, route), S.openrouterCaching, S.openrouterServiceTiers,
  S.openrouterProviderSelection, S.openrouterPricing, S.openrouterFaq, S.openrouterBatchQuickstart,
  ...(route === 'batch' ? [S.openrouterBatch] : []),
  ...extra,
];
const orNote = (tag: string, bands: Tier['bands'], detail: string): string => {
  const long = bands.length > 1
    ? ' Long band uses the pinned upstream list price; the OpenRouter endpoint API exposes the base rate and warns that upfront estimates exclude threshold increases.'
    : '';
  return `Pinned ${tag}; OpenRouter purchase/BYOK fees are separate and no vendor blended rate is priced.${long} ${detail}`;
};
const orTier = (
  route: Route, modelId: string, tag: string, api: string, bands: Tier['bands'], cache: Cache,
  sources: readonly string[], options: TierOptions = {},
): Tier => makeTier(
  route, orEndpoint(modelId, route, tag, api), orSources(modelId, route, sources), bands, cache,
  { ...options, note: orNote(tag, bands, options.note ?? '') },
);

const orAnthropicBatch = (modelId: string, bands: Tier['bands'], cache: Cache): Tier => orTier(
  'batch', modelId, 'anthropic', '/v1/messages', scaleBands(bands, 0.5), cache,
  [S.anthropicPricing, S.anthropicBatch, S.anthropicCaching],
  {
    typicalWaitSeconds: 1_920, expirySeconds: 86_400, freezeWhileWaiting: true,
    note: 'The pinned Anthropic :batch tag has a 24h hard expiry. OpenRouter generic expired-request billing is not established; 1,920s is a planning seed, not a target.',
  },
);
const orAnthropicPriority = (modelId: string, bands: Tier['bands'], cache: Cache): Tier => orTier(
  'priority', modelId, 'anthropic/fast', '/v1/messages', scaleBands(bands, 2), cache,
  [S.anthropicPricing, S.anthropicFast, S.anthropicCaching],
  { note: 'The actual endpoint tag is anthropic/fast with service_tier=priority; it is not a standard-tag price.' },
);
const orAnthropicTiers = (modelId: string, bands: Tier['bands'], fast = false): readonly Tier[] => {
  const cache = anthropicCacheForModel(modelId);
  return [
    orTier('live', modelId, 'anthropic', '/v1/messages', bands, cache,
      [S.anthropicPricing, S.anthropicCaching], { note: 'Standard tag pinned with service_tier=default.' }),
    orAnthropicBatch(modelId, bands, cache),
    ...(fast ? [orAnthropicPriority(modelId, bands, cache)] : []),
  ];
};

const orOpenAIBatch = (modelId: string, bands: Tier['bands'], cache: Cache): Tier => orTier(
  'batch', modelId, 'openai', '/v1/responses', scaleBands(bands, 0.5), cache,
  [S.openaiPricing, S.openaiBatch, S.openaiCaching],
  {
    typicalWaitSeconds: 1_920, expirySeconds: 86_400, freezeWhileWaiting: true,
    note: 'The pinned OpenAI :batch tag has a 24h hard expiry. OpenRouter generic expired-request billing is not established; 1,920s is a planning seed, not a target.',
  },
);
const orOpenAIPriority = (modelId: string, bands: Tier['bands'], cache: Cache): Tier => orTier(
  'priority', modelId, 'openai/fast', '/v1/responses', scaleBands(bands, 2), cache,
  [S.openaiPricing, S.openaiFast, S.openaiCaching],
  { note: 'The actual tag is openai/fast with service_tier=priority. Ultrafast is a distinct verified tier on Sol/Astra and is not folded into this route.' },
);
const orOpenAIUltrafast = (modelId: string, bands: Tier['bands'], cache: Cache): Tier => orTier(
  'ultrafast', modelId, 'openai/ultrafast', '/v1/responses', scaleBands(bands, OPENAI_ULTRAFAST_PROMO_MULTIPLIER), cache,
  [S.openaiPricing, S.openaiUltrafast, S.openaiCaching],
  { note: `Endpoint rates match OpenAI promotional Ultrafast pricing. ${OPENAI_ULTRAFAST_PROMO_NOTE} No future OpenRouter rate is extrapolated.` },
);
const orOpenAITiers = (modelId: string, bands: Tier['bands'], ultrafast = false): readonly Tier[] => {
  const cache = openaiCacheForModel(modelId);
  return [
    orTier('live', modelId, 'openai', '/v1/responses', bands, cache,
      [S.openaiPricing, S.openaiCaching], { note: 'Standard tag pinned with service_tier=default; no Background tag is inferred for OpenRouter.' }),
    orOpenAIBatch(modelId, bands, cache),
    orOpenAIPriority(modelId, bands, cache),
    ...(ultrafast ? [orOpenAIUltrafast(modelId, bands, cache)] : []),
  ];
};

const OR_GEMINI_TIER_FACTS = {
  live: {
    tag: 'google-ai-studio',
    sources: [S.geminiPricing, S.geminiCaching],
    options: { note: 'Live uses Google AI Studio; the Batch tier below independently uses Google Vertex. Standard tag is pinned with service_tier=default.' },
  },
  batch: {
    tag: 'google-vertex/global',
    sources: [S.geminiPricing, S.geminiBatch, S.geminiCaching],
    options: {
      typicalWaitSeconds: 1_920, expirySeconds: 345_600, freezeWhileWaiting: true,
      note: 'The :batch endpoint is Vertex-only, unlike live/Priority on AI Studio. Vertex has a 96h hard expiry (72h queue + 24h processing), no separate target, and unknown expired-request billing. 1,920s is a planning seed.',
    },
  },
  priority: {
    tag: 'google-ai-studio/priority',
    sources: [S.geminiPricing, S.geminiPriority, S.geminiCaching],
    options: { note: 'Priority uses AI Studio at the actual 1.8x tag rates and can downgrade to Standard; Batch independently uses Vertex.' },
  },
} satisfies Record<string, { tag: string; sources: readonly string[]; options: TierOptions }>;
type OrGeminiRoute = keyof typeof OR_GEMINI_TIER_FACTS;

const orGeminiCache = (route: OrGeminiRoute): Cache => withCacheNote(
  GEMINI_CACHE,
  `${GEMINI_CACHE.note} The pinned OpenRouter endpoint publishes no explicit storage/write rate, so no explicit option is priced. OpenRouter's response to the upstream 2027-01-12 write change is not established, so no future premium is extrapolated.${route === 'batch' ? ' Vertex Batch retains free implicit writes for now.' : ''}`,
);
const orGeminiTier = (route: OrGeminiRoute, modelId: string, bands: Tier['bands']): Tier => {
  const fact = OR_GEMINI_TIER_FACTS[route];
  return orTier(route, modelId, fact.tag, '/v1/chat/completions', bands, orGeminiCache(route), fact.sources, fact.options);
};
const orGeminiTiers = (modelId: string, input: number, output: number): readonly Tier[] => {
  const bands = rateBands(meteredPrice(input, output, 0.05));
  return [
    orGeminiTier('live', modelId, bands),
    orGeminiTier('batch', modelId, scaleBands(bands, 0.5)),
    orGeminiTier('priority', modelId, scaleBands(bands, 1.8)),
  ];
};

const orDeepseekCache = automaticCache(
  'Pinned third-party OpenRouter endpoints have independent cache-read rates and no separate cache-write SKU; ordinary input is used for writes. Direct DeepSeek peak/off-peak pricing is not applied. OpenRouter sticky routing (60m) is not cache TTL.',
);
const orDeepseekProfile = makeProfile(
  'openrouter-deepseek-v4.1-flash-1214', 'OpenRouter', 'V4.1 Flash 1214',
  'deepseek/deepseek-v4.1-flash-1214',
  [
    orTier('live', 'deepseek/deepseek-v4.1-flash-1214', 'morph/fp8', '/v1/chat/completions',
      rateBands(usdPrice(0.075, 0.004, 0.075, 0.27)), orDeepseekCache, [S.deepseekPricing, S.deepseekCaching],
      { note: 'Morph standard is pinned, not DeepSeek direct or a blended rate. Batch uses the same supplier tag with independent :batch rates.' }),
    orTier('priority', 'deepseek/deepseek-v4.1-flash-1214', 'morph/fast', '/v1/chat/completions',
      rateBands(usdPrice(0.585, 0.045, 0.585, 2.365)), orDeepseekCache, [S.openrouterServiceTiers],
      { note: 'Morph/fast is the actual priority tag. Fireworks ultrafast is the separate ultrafast tier below, not this route.' }),
    orTier('ultrafast', 'deepseek/deepseek-v4.1-flash-1214', 'fireworks/ultrafast', '/v1/chat/completions',
      rateBands(usdPrice(0.375, 0.0075, 0.375, 1.5)), orDeepseekCache, [S.openrouterServiceTiers],
      { note: 'Fireworks ultrafast is pinned (2026-12-23, USD/M); no cache-write SKU is published, so ordinary input is the write rate. Distinct supplier from Morph live/Batch.' }),
    orTier('batch', 'deepseek/deepseek-v4.1-flash-1214', 'morph/fp8', '/v1/chat/completions',
      rateBands(usdPrice(0.038, 0.002, 0.038, 0.135)), orDeepseekCache, [S.deepseekPricing, S.deepseekCaching],
      {
        typicalWaitSeconds: 1_920, freezeWhileWaiting: true,
        note: 'Only Morph :batch is pinned; Sail Research publishes different rates. Live is Morph standard. Morph/Sail hard expiry and expired-request billing are not established, so both remain null/unknown. 1,920s is a planning seed.',
      }),
  ],
);

const glmCache = automaticCache(
  'Z.AI cached-input storage is limited-time free and ordinary input is the write rate. PrimeIntellect and Bedrock endpoint prices are not blended into this direct Z.AI tag. OpenRouter sticky routing (60m) is not cache TTL.',
);
const orGlmProfile = makeProfile(
  'openrouter-glm-5.4', 'OpenRouter', 'GLM 5.4', 'z-ai/glm-5.4',
  [
    orTier('live', 'z-ai/glm-5.4', 'z-ai/fp8', '/v1/chat/completions',
      rateBands(usdPrice(1.40, 0.26, 1.40, 4.40)), glmCache,
      [S.zaiPricing, S.zaiCaching, 'https://openrouter.ai/api/v1/models/z-ai/glm-5.4:batch/endpoints'],
      { note: 'Live only: the public Z.AI standard tag is pinned. The :batch endpoint returns 404, and no Background or Priority tag is verified.' }),
  ],
);

export const OPENROUTER_PROFILES: readonly ProviderProfile[] = [
  makeProfile('openrouter-anthropic-haiku-5.5', 'OpenRouter', 'Claude Haiku 5.5', 'anthropic/claude-haiku-5.5',
    orAnthropicTiers('anthropic/claude-haiku-5.5', rateBands(
      usdPrice(0.10, 0.01, 0.125, 0.50), usdPrice(0.50, 0.05, 0.625, 2.50), 100_000,
    ))),
  makeProfile('openrouter-anthropic-sonnet-5.6', 'OpenRouter', 'Claude Sonnet 5.6', 'anthropic/claude-sonnet-5.6',
    orAnthropicTiers('anthropic/claude-sonnet-5.6', rateBands(usdPrice(2, 0.10, 2.50, 10)))),
  makeProfile('openrouter-anthropic-opus-5.6', 'OpenRouter', 'Claude Opus 5.6', 'anthropic/claude-opus-5.6',
    orAnthropicTiers('anthropic/claude-opus-5.6', rateBands(usdPrice(4, 0.20, 5, 20)))),
  makeProfile('openrouter-anthropic-fable-5.2', 'OpenRouter', 'Claude Fable 5.2', 'anthropic/claude-fable-5.2',
    orAnthropicTiers('anthropic/claude-fable-5.2', rateBands(usdPrice(8, 0.20, 10, 40)), true)),
  makeProfile('openrouter-openai-gpt-6-luna', 'OpenRouter', 'GPT-6 Luna', 'openai/gpt-6-luna',
    orOpenAITiers('openai/gpt-6-luna', rateBands(
      usdPrice(0.10, 0.01, 0.125, 0.50), usdPrice(0.20, 0.02, 0.25, 0.75),
    ))),
  makeProfile('openrouter-openai-gpt-6.1-terra', 'OpenRouter', 'GPT-6.1 Terra', 'openai/gpt-6.1-terra',
    orOpenAITiers('openai/gpt-6.1-terra', rateBands(
      usdPrice(1, 0.05, 1.25, 5), usdPrice(2, 0.10, 2.50, 7.50),
    ))),
  makeProfile('openrouter-openai-gpt-6.2-sol', 'OpenRouter', 'GPT-6.2 Sol', 'openai/gpt-6.2-sol',
    orOpenAITiers('openai/gpt-6.2-sol', rateBands(
      usdPrice(2, 0.10, 2.50, 10), usdPrice(4, 0.20, 5, 15),
    ), true)),
  makeProfile('openrouter-openai-gpt-6.2-astra', 'OpenRouter', 'GPT-6.2 Astra', 'openai/gpt-6.2-astra',
    orOpenAITiers('openai/gpt-6.2-astra', rateBands(
      usdPrice(8, 0.40, 10, 40), usdPrice(16, 0.80, 20, 60),
    ), true)),
  makeProfile('openrouter-gemini-carbon', 'OpenRouter', 'Gemini Carbon', 'google/gemini-4-carbon',
    orGeminiTiers('google/gemini-4-carbon', 4, 20)),
  makeProfile('openrouter-gemini-neon', 'OpenRouter', 'Gemini Neon', 'google/gemini-4-neon',
    orGeminiTiers('google/gemini-4-neon', 3, 15)),
  makeProfile('openrouter-gemini-helium', 'OpenRouter', 'Gemini Helium', 'google/gemini-helium',
    orGeminiTiers('google/gemini-helium', 1.50, 7.50)),
  orDeepseekProfile,
  orGlmProfile,
];
