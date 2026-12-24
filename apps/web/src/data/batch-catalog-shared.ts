export type Route = 'live' | 'batch' | 'background2h' | 'background8h' | 'priority' | 'ultrafast';
/** USD per million tokens. cacheWrite is the actual default; options multiply current band input. */
export type Price = { input: number; cacheRead: number; cacheWrite: number; output: number };
export type CacheWrite = { id: string; label: string; ttlSeconds: number; multiplier: number };
export type Cache = {
  minTokens: number;
  recomputeTokens: number;
  retentionSeconds: number | null;
  writes: readonly CacheWrite[];
  storageUsdPerMillionTokenHour?: number;
  futureWrite?: { effectiveDate: string; multiplier: number };
  note: string;
};
export type Tier = {
  id: Route;
  label: string;
  endpoint: string;
  sources: readonly string[];
  /** Inclusive rate thresholds; null is open-ended, never an input cap. */
  bands: readonly { maxInputTokens: number | null; price: Price }[];
  cache: Cache;
  /** Planning seed, not a vendor guarantee. */
  typicalWaitSeconds: number;
  /** Vendor completion target, not a hard expiry. */
  targetSeconds: number | null;
  /** Hard expiry only; null means unknown or none. */
  expirySeconds: number | null;
  freezeWhileWaiting: boolean;
  /** Billing for unfinished expired work; completed work can still be billed. */
  expiredBilling: 'unbilled' | 'unknown';
  note?: string;
};
export type ProviderProfile = {
  id: string;
  provider: string;
  model: string;
  modelId: string;
  tiers: readonly Tier[];
  clock?: { offPeakMultiplier: number };
};

export type TierOptions = Partial<Omit<Tier, 'id' | 'endpoint' | 'sources' | 'bands' | 'cache'>>;

export const CATALOG_DATE = '2026-12-23';
// Uniform non-holiday arrivals: 133/168 tokens are off-peak at half price.
// This is their share of token spend, not their share of token count (79.1667%).
export const DEEPSEEK_OFF_PEAK_SHARE = (133 * 0.5) / (35 + 133 * 0.5);
const OPENROUTER_PRICING_URL = 'https://openrouter.ai/pricing.md';
// Rates are fractions; minimum/allowance are USD. Purchase fees buy credits, not tokens.
// BYOK's 5% applies only above the monthly list-price inference allowance.
export const OPENROUTER_FEES = {
  cardRate: 0.055,
  cardMinimum: 0.8,
  cryptoRate: 0.05,
  businessRate: 0.08,
  byokRate: 0.05,
  byokFreeMonthly: 25_000,
  source: OPENROUTER_PRICING_URL,
} as const;

export const CATALOG_SOURCES = {
  anthropicModels: 'https://platform.claude.com/docs/en/models/overview.md',
  anthropicPricing: 'https://platform.claude.com/docs/en/about-claude/pricing.md',
  anthropicCaching: 'https://platform.claude.com/docs/en/build-with-claude/prompt-caching.md',
  anthropicBatch: 'https://platform.claude.com/docs/en/build-with-claude/batch-processing.md',
  anthropicFast: 'https://platform.claude.com/docs/en/build-with-claude/fast-mode.md',
  openaiPricing: 'https://developers.openai.com/api/docs/pricing.md',
  openaiCaching: 'https://developers.openai.com/api/docs/guides/prompt-caching.md',
  openaiBatch: 'https://developers.openai.com/api/docs/guides/batch.md',
  openaiBackground: 'https://developers.openai.com/api/docs/guides/background.md',
  openaiFast: 'https://developers.openai.com/api/docs/guides/fast-mode.md',
  openaiUltrafast: 'https://developers.openai.com/api/docs/guides/ultrafast-mode.md',
  geminiPricing: 'https://ai.google.dev/gemini-api/docs/pricing.md',
  geminiCaching: 'https://ai.google.dev/gemini-api/docs/caching.md',
  geminiBatch: 'https://ai.google.dev/gemini-api/docs/batch-api.md',
  geminiPriority: 'https://ai.google.dev/gemini-api/docs/priority-inference.md',
  deepseekPricing: 'https://api-docs.deepseek.com/quick_start/pricing/#model-details',
  deepseekCaching: 'https://api-docs.deepseek.com/guides/kv_cache/',
  openrouterPricing: OPENROUTER_PRICING_URL,
  openrouterBatch: 'https://openrouter.ai/docs/guides/features/batch-api.md#pricing',
  openrouterBatchQuickstart: 'https://openrouter.ai/docs/batch-quickstart.md#submit-the-batch',
  openrouterCaching: 'https://openrouter.ai/docs/guides/best-practices/prompt-caching.md',
  openrouterServiceTiers: 'https://openrouter.ai/docs/guides/features/service-tiers.md',
  openrouterProviderSelection: 'https://openrouter.ai/docs/guides/routing/provider-selection.md#targeting-specific-provider-endpoints',
  openrouterFaq: 'https://openrouter.ai/docs/faq.md#pricing-and-fees',
  zaiPricing: 'https://docs.z.ai/guides/overview/pricing.md',
  zaiCaching: 'https://docs.z.ai/guides/capabilities/cache.md',
} as const;

export const usdPrice = (input: number, cacheRead: number, cacheWrite: number, output: number): Price =>
  ({ input, cacheRead, cacheWrite, output });

export const meteredPrice = (
  input: number,
  output: number,
  readMultiplier: number,
  writeMultiplier = 1,
): Price => usdPrice(input, input * readMultiplier, input * writeMultiplier, output);

export const scalePrice = (price: Price, multiplier: number): Price => ({
  input: price.input * multiplier,
  cacheRead: price.cacheRead * multiplier,
  cacheWrite: price.cacheWrite * multiplier,
  output: price.output * multiplier,
});

export const rateBand = (maxInputTokens: number | null, price: Price) => ({ maxInputTokens, price });
export const rateBands = (short: Price, long?: Price, maxInputTokens = 272_000) =>
  long ? [rateBand(maxInputTokens, short), rateBand(null, long)] : [rateBand(null, short)];
export const scaleBands = (bands: Tier['bands'], multiplier: number): Tier['bands'] =>
  bands.map((band) => rateBand(band.maxInputTokens, scalePrice(band.price, multiplier)));

export const cacheWrite = (id: string, label: string, ttlSeconds: number, multiplier: number): CacheWrite =>
  ({ id, label, ttlSeconds, multiplier });

export const makeCache = (
  minTokens: number,
  recomputeTokens: number,
  retentionSeconds: number | null,
  writes: readonly CacheWrite[],
  note: string,
  options: Pick<Cache, 'storageUsdPerMillionTokenHour' | 'futureWrite'> = {},
): Cache => ({ minTokens, recomputeTokens, retentionSeconds, writes, note, ...options });

export const withCacheNote = (cache: Cache, note: string): Cache => ({ ...cache, note });
export const withFutureWrite = (cache: Cache, effectiveDate: string, multiplier: number): Cache =>
  ({ ...cache, futureWrite: { effectiveDate, multiplier } });

export const ANTHROPIC_CACHE = makeCache(512, 0, 300, [
  cacheWrite('5m', '5-minute write (default)', 300, 1.25),
  cacheWrite('1h', '1-hour write', 3_600, 2),
], '512-token minimum. Reads refresh the TTL; batch cache hits are best-effort because requests run concurrently.');

export const OPENAI_CACHE = makeCache(1_024, 0, 1_800, [
  cacheWrite('30m', '30-minute minimum (default)', 1_800, 1.25),
  cacheWrite('12h', '12-hour minimum', 43_200, 2.5),
], '1,024 visible-token minimum. Lifetimes are minimums; a 30m read does not restart a 12h entry.');

export const GEMINI_CACHE = makeCache(4_096, 2_050, null, [
  cacheWrite('implicit', 'Implicit (default)', 86_400, 1),
], 'Implicit RAM is best-effort up to 24h and SSD up to 12h, without guaranteed retention or storage fees. The trailing 2,050 tokens are recomputed; current writes have no surcharge. No explicit storage/write rate is pinned.');

export const automaticCache = (note: string): Cache => makeCache(0, 0, null, [
  cacheWrite('implicit', 'Automatic (default)', 86_400, 1),
], `${note} No fixed TTL or minimum is published; 86,400s is a planning seed, not a vendor guarantee.`);

// OpenAI Ultrafast promo ends 2027-02-28 PT, then 6x Standard; rates here stay pinned and are not repriced by the cache-only price-date control.
export const OPENAI_ULTRAFAST_PROMO_NOTE = 'Rates pinned 2026-12-23 (USD/M). Promotional Ultrafast pricing ends 2027-02-28 PT, then 6x Standard from 2027-03-01; the future rate is not substituted here and the cache-only price-date control does not reprice Ultrafast.';

const ROUTE_LABELS: Record<Route, string> = {
  live: 'Live', batch: 'Batch', background2h: 'Background 2h',
  background8h: 'Background 8h', priority: 'Priority', ultrafast: 'Ultrafast',
};

export const makeTier = (
  id: Route,
  endpoint: string,
  sources: readonly string[],
  bands: Tier['bands'],
  cache: Cache,
  options: TierOptions = {},
): Tier => ({
  id,
  label: ROUTE_LABELS[id],
  endpoint,
  sources,
  bands,
  cache,
  typicalWaitSeconds: 0,
  targetSeconds: null,
  expirySeconds: null,
  freezeWhileWaiting: false,
  expiredBilling: 'unknown',
  ...options,
});

export const makeProfile = (
  id: string,
  provider: string,
  model: string,
  modelId: string,
  tiers: readonly Tier[],
  clock?: { offPeakMultiplier: number },
): ProviderProfile => ({ id, provider, model, modelId, tiers, ...(clock ? { clock } : {}) });
