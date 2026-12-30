/* Extended replay catalog: vendor prices accessed 2026-12-29 for models absent from the public roster, plus the merged ALL map and model->profile resolution shared by every replay driver. Facts only; all pricing/cache arithmetic lives in batch-estimation.ts. */
import { PROVIDER_PROFILES } from '../../apps/web/src/data/batch-catalog.ts';
import {
  CATALOG_SOURCES as S, GEMINI_CACHE, OPENAI_CACHE, OPENAI_LEGACY_CACHE, anthropicCacheForModel, automaticCache, cacheWrite,
  deepseekOffPeakShareAt, makeCache, makeProfile, makeTier, meteredPrice, rateBands, scaleBands, usdPrice,
  type Cache, type Price, type ProviderProfile, type Route, type Tier,
} from '../../apps/web/src/data/batch-catalog-shared.ts';


const kimiCache = makeCache(0, 0, 300, [cacheWrite('5m', '5-minute write', 300, 1), cacheWrite('1h', '1-hour write', 3600, 2)], 'Kimi automatic cache; hits renew under locked TTL.');
type TOpts = { wait?: number; freeze?: boolean; expiry?: number | null; billing?: Tier['expiredBilling'] };
const T = (id: Route, bands: Tier['bands'], cache: Cache, src: readonly string[], o: TOpts = {}): Tier => makeTier(
  id, 'vendor-pinned-2026-12-29', src, bands, cache,
  { typicalWaitSeconds: o.wait ?? 0, expirySeconds: o.expiry ?? null, freezeWhileWaiting: o.freeze ?? false, expiredBilling: o.billing ?? 'unknown' },
);
const P = (id: string, provider: string, model: string, modelId: string, tiers: readonly Tier[], clock?: { offPeakMultiplier: number; offPeakShareAt?: (ts: number) => number }): ProviderProfile =>
  makeProfile(id, provider, model, modelId, tiers, clock);
const openAi = (id: string, modelId: string, bands: Tier['bands'], cache: Cache, fast: number | null, ultrafast: number | null): ProviderProfile =>
  P(id, 'OpenAI', modelId, modelId, [
    T('live', bands, cache, [S.openaiPricing, S.openaiCaching]),
    T('batch', scaleBands(bands, 0.5), cache, [S.openaiPricing, S.openaiBatch], { wait: 1920, freeze: true, expiry: 86400, billing: 'unbilled' }),
    ...(fast ? [T('priority', scaleBands(bands, fast), cache, [S.openaiPricing, S.openaiFast])] : []),
    ...(ultrafast ? [T('ultrafast', scaleBands(bands, ultrafast), cache, [S.openaiPricing, S.openaiUltrafast])] : []),
  ]);
const anthropic = (id: string, modelId: string, bands: Tier['bands']): ProviderProfile =>
  P(id, 'Anthropic', modelId, modelId, [
    T('live', bands, anthropicCacheForModel(modelId), [S.anthropicPricing, S.anthropicCaching]),
    T('batch', scaleBands(bands, 0.5), anthropicCacheForModel(modelId), [S.anthropicPricing, S.anthropicBatch], { wait: 3600, freeze: true, expiry: 86400, billing: 'unbilled' }),
  ]);
const liveOnly = (id: string, provider: string, modelId: string, price: Price, cache: Cache, src: readonly string[] = [S.openaiPricing]): ProviderProfile =>
  P(id, provider, modelId, modelId, [T('live', rateBands(price), cache, src)]);
const B2 = (s: Price, l: Price, at = 272000): Tier['bands'] => rateBands(s, l, at);
export const EXTENDED: readonly ProviderProfile[] = [
  openAi('openai-gpt-5.4', 'gpt-5.4', B2(usdPrice(2.5, 0.25, 0, 15), usdPrice(5, 0.5, 0, 22.5)), OPENAI_LEGACY_CACHE, 2, null),
  openAi('openai-gpt-5.5', 'gpt-5.5', B2(usdPrice(5, 0.5, 0, 30), usdPrice(10, 1, 0, 45)), OPENAI_LEGACY_CACHE, 2.5, null),
  openAi('openai-gpt-5.6-sol', 'gpt-5.6-sol', B2(meteredPrice(5, 30, 0.1, 1.25), meteredPrice(10, 45, 0.1, 1.25)), OPENAI_CACHE, 2, null),
  openAi('openai-gpt-5.6-terra', 'gpt-5.6-terra', B2(meteredPrice(2, 12, 0.1, 1.25), meteredPrice(4, 18, 0.1, 1.25)), OPENAI_CACHE, 2, null),
  openAi('openai-gpt-5.6-luna', 'gpt-5.6-luna', B2(meteredPrice(0.2, 1.2, 0.1, 1.25), meteredPrice(0.4, 1.8, 0.1, 1.25)), OPENAI_CACHE, 2, null),
  openAi('openai-gpt-6-sol', 'gpt-6-sol', B2(meteredPrice(2, 10, 0.1, 1.25), meteredPrice(4, 15, 0.1, 1.25)), OPENAI_CACHE, 2, null),
  openAi('openai-gpt-6-astra', 'gpt-6-astra', B2(meteredPrice(10, 50, 0.1, 1.25), meteredPrice(20, 75, 0.1, 1.25)), OPENAI_CACHE, 2, 6),
  openAi('openai-gpt-6.1-sol', 'gpt-6.1-sol', B2(meteredPrice(2, 10, 0.05, 1.25), meteredPrice(4, 15, 0.05, 1.25)), OPENAI_CACHE, 2, 6),
  anthropic('anthropic-sonnet-4.6', 'claude-sonnet-4-6', rateBands(meteredPrice(3, 15, 0.1, 1.25))),
  anthropic('anthropic-opus-4.7', 'claude-opus-4-7', rateBands(meteredPrice(5, 25, 0.1, 1.25))),
  P('deepseek-v4-pro', 'DeepSeek', 'V4 Pro', 'deepseek-v4-pro', [T('live', rateBands(usdPrice(1.32, 0.044, 1.32, 3.96)), automaticCache('DeepSeek automatic disk cache.'), [S.deepseekPricing, S.deepseekCaching])], { offPeakMultiplier: 0.5, offPeakShareAt: deepseekOffPeakShareAt }),
  P('kimi-k3', 'Kimi', 'K3', 'kimi-k3', [
    T('live', rateBands(usdPrice(3, 0.3, 3, 15)), kimiCache, [S.openaiPricing]),
    T('batch', scaleBands(rateBands(usdPrice(3, 0.3, 3, 15)), 0.6), kimiCache, [S.openaiPricing], { wait: 1920, freeze: true }),
  ]),
  liveOnly('zai-glm-5.3', 'Z.AI', 'glm-5.3', usdPrice(1.4, 0.26, 1.4, 4.4), automaticCache('Z.AI cached-input storage limited-time free.'), [S.zaiPricing, S.zaiCaching]),
  liveOnly('zai-glm-5.3-flash', 'Z.AI', 'glm-5.3-flash', usdPrice(0.15, 0.03, 0.15, 0.5), automaticCache('Z.AI cached-input storage limited-time free.'), [S.zaiPricing, S.zaiCaching]),
  liveOnly('zai-glm-5.1', 'Z.AI', 'glm-5.1', usdPrice(1.4, 0.26, 1.4, 4.4), automaticCache('Z.AI cached-input storage limited-time free.'), [S.zaiPricing, S.zaiCaching]),
  P('minimax-m3', 'MiniMax', 'M3', 'MiniMax-M3', [
    T('live', B2(usdPrice(0.3, 0.06, 0.3, 1.2), usdPrice(0.6, 0.12, 0.6, 2.4), 512000), automaticCache('MiniMax prompt-cache read SKU.'), [S.openaiPricing]),
    T('priority', scaleBands(B2(usdPrice(0.3, 0.06, 0.3, 1.2), usdPrice(0.6, 0.12, 0.6, 2.4), 512000), 1.5), automaticCache('MiniMax prompt-cache read SKU.'), [S.openaiPricing]),
  ]),
  liveOnly('minimax-m2.7', 'MiniMax', 'MiniMax-M2.7', usdPrice(0.6, 0, 0.6, 1.8), automaticCache('Gateway listing; read rate not published.')),
  P('xai-grok-4.5', 'xAI', 'Grok 4.5', 'grok-4.5', [
    T('live', B2(usdPrice(2, 0.3, 2, 6), usdPrice(4, 0.6, 4, 12), 200000), automaticCache('xAI cached-input SKU; write = input rate.'), [S.openaiPricing]),
    T('batch', scaleBands(B2(usdPrice(2, 0.3, 2, 6), usdPrice(4, 0.6, 4, 12), 200000), 0.8), automaticCache('xAI cached-input SKU.'), [S.openaiPricing], { wait: 1920, freeze: true }),
    T('priority', scaleBands(B2(usdPrice(2, 0.3, 2, 6), usdPrice(4, 0.6, 4, 12), 200000), 2), automaticCache('xAI cached-input SKU.'), [S.openaiPricing]),
  ]),
  liveOnly('xai-grok-build-0.1', 'xAI', 'grok-build-0.1', usdPrice(1, 0.2, 1, 2), automaticCache('Not on vendor pricing page; gateway listing.')),
  P('gemini-3.8-flash', 'Gemini', 'Gemini 3.8 Flash', 'gemini-3.8-flash', [
    T('live', rateBands(usdPrice(0.75, 0.075, 0, 3.75)), GEMINI_CACHE, [S.geminiPricing, S.geminiCaching]),
    T('batch', scaleBands(rateBands(usdPrice(0.75, 0.075, 0, 3.75)), 0.5), GEMINI_CACHE, [S.geminiBatch], { wait: 1920, freeze: true, expiry: 172800 }),
    T('priority', scaleBands(rateBands(usdPrice(0.75, 0.075, 0, 3.75)), 1.8), GEMINI_CACHE, [S.geminiPriority]),
  ]),
  P('openrouter-kimi-k3', 'OpenRouter', 'Kimi K3 (OR)', 'moonshotai/kimi-k3', [
    T('live', rateBands(usdPrice(3, 0.3, 3, 15)), kimiCache, [S.openrouterPricing]),
    T('batch', rateBands(usdPrice(2.28, 0.228, 2.28, 11.4)), kimiCache, [S.openrouterBatch], { wait: 1920, freeze: true }),
  ]),
  P('openrouter-glm-5.3-flash', 'OpenRouter', 'GLM 5.3 Flash (OR)', 'z-ai/glm-5.3-flash', [
    T('live', rateBands(usdPrice(0.042, 0.041, 0.042, 0.184)), automaticCache('OR wafer/us tag.'), [S.openrouterPricing]),
    T('batch', rateBands(usdPrice(0.023, 0.009, 0.023, 0.068)), automaticCache('OR together batch tag.'), [S.openrouterBatch], { wait: 1920, freeze: true }),
  ]),
  liveOnly('openrouter-muse-ember-1.1', 'OpenRouter', 'meta/muse-ember-1.1', usdPrice(0.07, 0.002, 0.07, 0.35), automaticCache('OR batch endpoint returns 404.'), [S.openrouterPricing]),
  liveOnly('openrouter-qwen3.8-flash', 'OpenRouter', 'qwen/qwen3.8-flash', usdPrice(0.15, 0.016, 0.2, 0.47), automaticCache('OR batch endpoint returns 404.'), [S.openrouterPricing]),
  P('openrouter-qwen3.7-plus', 'OpenRouter', 'Qwen3.7 Plus (OR)', 'qwen/qwen3.7-plus', [
    T('live', B2(usdPrice(0.32, 0.064, 0.4, 1.28), usdPrice(0.96, 0.192, 1.2, 3.84), 256000), automaticCache('OR alibaba tag; >256k = 3x.'), [S.openrouterPricing]),
  ]),
  liveOnly('vercel-qwen3.7-plus', 'Vercel AI Gateway', 'qwen3.7-plus', usdPrice(0.4, 0.08, 0.5, 1.6), automaticCache('Vercel gateway variant.'), [S.openrouterPricing]),
  liveOnly('vercel-glm-5.3-flash', 'Vercel AI Gateway', 'glm-5.3-flash', usdPrice(0.15, 0.14, 0.15, 0.5), automaticCache('Vercel gateway read rate.'), [S.openrouterPricing]),
  liveOnly('stepfun-step-3.7-flash', 'StepFun', 'step-3.7-flash', usdPrice(0.2, 0.04, 0.2, 1.15), automaticCache('Gateway listings agree; direct page unavailable.')),
  liveOnly('muse-spark', 'Meta', 'meta/muse-spark', usdPrice(1.25, 0.15, 1.25, 4.25), automaticCache('Gateway listings; write = input assumed.')),
  liveOnly('opencode-kimi-k2.7-code', 'OpenCode Go', 'kimi-k2.7-code', usdPrice(0.6, 0.12, 0.6, 3), automaticCache('OR listing only; batch unknown.'), [S.openrouterPricing]),
];
export const ALL = new Map([...PROVIDER_PROFILES, ...EXTENDED].map((p) => [p.id, p]));
// Recorded $0 across every turn (subscription-unmetered in Pi's catalog at run time): repricing
// them at PAYG list invents a baseline. Carried at recorded cost like the price-unknown models.
const UNPRICEABLE = new Set(['inception/mercury-3', 'poolside/laguna-s-2.1', 'k3-256k', 'glm-5.1', 'gpt-5.3-codex-spark']);
const bare = (m: string): string => (m.split('/').pop() ?? m).toLowerCase();
export function profileFor(provider: string, api: string, model: string): ProviderProfile | null {
  const b = bare(model);
  const or = provider === 'openrouter';
  if (UNPRICEABLE.has(model) || b.startsWith('mimo-v2.5') || b.includes('contributor')) return null;
  if (b === 'tencent/hy4-preview' && or) return null;
  const pick = (...ids: string[]): ProviderProfile | null => ids.map((i) => ALL.get(i)).find(Boolean) ?? null;
  if (b === 'gpt-5.4') return pick('openai-gpt-5.4');
  if (b === 'gpt-5.5') return pick('openai-gpt-5.5');
  if (b === 'gpt-5.6-sol' || b === 'gpt-5.6-terra' || b === 'gpt-5.6-luna') return pick(`openai-${b}`);
  if (b === 'gpt-6-sol' || b === 'gpt-6-astra' || b === 'gpt-6.1-sol') return pick(`openai-${b}`);
  if (b === 'gpt-6.1-terra' || b === 'gpt-6.2-sol' || b === 'gpt-6.2-astra' || b === 'gpt-6-luna' || b === 'gpt-6.1-terra')
    return pick(or ? `openrouter-openai-${b}` : `openai-${b}`);
  if (b.startsWith('gpt-6') || b.startsWith('gpt-5')) return pick(or ? `openrouter-openai-${b}` : `openai-${b}`, 'openai-gpt-6.1-terra');
  if (b === 'claude-sonnet-4-6') return pick('anthropic-sonnet-4.6');
  if (b === 'claude-opus-4-7') return pick('anthropic-opus-4.7');
  if (b.includes('sonnet-5') || b.includes('sonnet5')) return pick(or ? 'openrouter-anthropic-sonnet-5.6' : 'anthropic-sonnet-5.6');
  if (b.includes('opus-5')) return pick(or ? 'openrouter-anthropic-opus-5.6' : 'anthropic-opus-5.6');
  if (b.includes('haiku')) return pick(or ? 'openrouter-anthropic-haiku-5.5' : 'anthropic-haiku-5.5');
  if (b.includes('fable')) return pick(or ? 'openrouter-anthropic-fable-5.2' : 'anthropic-fable-5.2');
  if (b === 'deepseek-v4-pro') return pick('deepseek-v4-pro');
  if (b.includes('deepseek') && b.includes('1214')) return pick('openrouter-deepseek-v4.1-flash-1214');
  if (b.includes('deepseek')) return pick('deepseek-flash');
  if (b.startsWith('kimi-k3') || b === 'k3' || b === 'k3-256k') return pick(or ? 'openrouter-kimi-k3' : 'kimi-k3');
  if (b.startsWith('kimi-k2')) return pick('opencode-kimi-k2.7-code');
  if (b === 'glm-5.3-flash') return pick(or ? 'openrouter-glm-5.3-flash' : provider === 'vercel-ai-gateway' ? 'vercel-glm-5.3-flash' : 'zai-glm-5.3-flash');
  if (b === 'glm-5.3') return pick('zai-glm-5.3');
  if (b === 'glm-5.1') return pick('zai-glm-5.1');
  if (b === 'glm-5.4') return pick(or ? 'openrouter-glm-5.4' : 'zai-glm-5.3');
  if (b === 'qwen3.8-flash') return pick('openrouter-qwen3.8-flash');
  if (b === 'qwen3.7-plus') return pick(provider === 'vercel-ai-gateway' ? 'vercel-qwen3.7-plus' : 'openrouter-qwen3.7-plus');
  if (b === 'qwen3.7-max') return pick('openrouter-qwen3.7-plus');
  if (b.includes('minimax-m3') || b === 'minimax-m3') return pick('minimax-m3');
  if (b.includes('minimax')) return pick('minimax-m2.7');
  if (b === 'grok-4.5') return pick('xai-grok-4.5');
  if (b.startsWith('grok')) return pick(or ? 'openrouter-xai-grok' : 'xai-grok-build-0.1');
  if (b === 'gemini-3.8-flash') return pick('gemini-3.8-flash');
  if (b.includes('gemini-4') || b.includes('carbon') || b.includes('neon') || b.includes('helium')) {
    const tail = b.includes('helium') ? 'helium' : b.includes('neon') ? 'neon' : 'carbon';
    return pick(or ? `openrouter-gemini-${tail}` : `gemini-${tail}`);
  }
  if (b.includes('step-3.7') || b.includes('stepfun')) return pick('stepfun-step-3.7-flash');
  if (b.includes('muse-ember')) return pick('openrouter-muse-ember-1.1');
  if (b.includes('muse-spark')) return pick('muse-spark');
  if (b.includes('mimo')) return null;
  void api;
  return null;
}
export const dayOf = (ts: number): string => new Date(ts).toISOString().slice(0, 10);
