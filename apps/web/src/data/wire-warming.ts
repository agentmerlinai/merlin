/* A timer knows the previous real response and the silence since it, never
   the next arrival. Only Anthropic Live has the request contract modeled here. */
import {
  cloneCacheState, longestSessionEntry, priceStatefulTurn,
  type CacheEntryState, type CacheState, type CacheTurnFacts,
} from './batch-estimation.ts';
import type { ProviderProfile, Route } from './batch-catalog-shared.ts';
import type { Step } from './batch-workloads.ts';
import {
  DEFAULT_WIRE_EVAL_SETTINGS, inputForSettings, tierOf,
  type WireDecisionResult, type WireEvalSettings, type WireTurnEval,
} from './wire-eval.ts';

export type WarmRequestGuards = {
  readonly route: Route;
  readonly stream: boolean;
  readonly inMessageBatches: boolean;
  readonly thinkingBudgetTokens?: number;
  readonly hasForcedToolChoice?: boolean;
  readonly hasStructuredOutput?: boolean;
};

export type WarmingConfig = {
  readonly minExpectedSavingsUsd: number;
  readonly maxIdleWarmAgeSec: number;
  readonly maxStreamWarmAgeSec: number;
  readonly maxTokensZeroSupported: boolean;
  readonly warmExecSec: number;
  readonly streaming: boolean;
  readonly guards?: Partial<Omit<WarmRequestGuards, 'route' | 'stream'>>;
};

export const DEFAULT_WARMING_CONFIG: WarmingConfig = {
  minExpectedSavingsUsd: 0.05,
  maxIdleWarmAgeSec: 1_800, maxStreamWarmAgeSec: 3_600,
  maxTokensZeroSupported: true, warmExecSec: 2, streaming: false,
};

export const warmingConfig = (options: Partial<WarmingConfig>): WarmingConfig => {
  const config = { ...DEFAULT_WARMING_CONFIG, ...options };
  const values = [config.minExpectedSavingsUsd, config.maxIdleWarmAgeSec, config.maxStreamWarmAgeSec,
    config.warmExecSec];
  if (values.some(n => !Number.isFinite(n) || n < 0)) throw new Error('Invalid warming config');
  return config;
};

/* Fixed thinking changes the key. Streaming, forced tools and structured
   outputs disallow max_tokens:0 but can use a billed one-token response. */
const guardReason = (g: WarmRequestGuards, profile: ProviderProfile): string | null => {
  const tier = tierOf(profile, g.route);
  if (g.route !== 'live' || !tier) return 'non-live-route';
  if (tier.freezeWhileWaiting || g.inMessageBatches) return 'message-batches-or-frozen';
  if (!tier.cache.writes.some(w => w.id !== 'implicit')) return 'implicit-cache-tier';
  if (profile.provider !== 'Anthropic') return 'unsupported-provider';
  if ((g.thinkingBudgetTokens ?? 0) > 0) return 'fixed-thinking-budget-key';
  return null;
};

export type WarmEntryRef = Pick<CacheEntryState, 'prefixKey' | 'staticPrefixKey' | 'prefixTokens' | 'ttlSeconds' | 'expiryMs'> & {
  readonly staticPrefixTokens?: number;
  readonly execStartMs: number;
};
type Prediction = Pick<WireDecisionResult, 'terminalProb' | 'missProbAtLife'>;
export type NextWarmInput = Prediction & {
  readonly state: CacheState;
  readonly profile: ProviderProfile;
  readonly settings: WireEvalSettings;
  readonly entry: WarmEntryRef;
  readonly realReadyMs: number;
  readonly prevReadyMs: number;
  readonly guards: WarmRequestGuards;
  readonly config: WarmingConfig;
};

/* Require full coverage. A longer-lived static head alone cannot refresh a
   missing tail. Preserve both keys and the static boundary on every ping. */
const fullEntry = (state: CacheState, profile: ProviderProfile, keys: WarmEntryRef | CacheTurnFacts, tokens: number, ms: number) => {
  const tier = tierOf(profile, 'live');
  if (!tier) throw new Error('Warming requires Live');
  const { prefixKey, staticPrefixKey, staticPrefixTokens } = keys;
  return longestSessionEntry(state, profile.id, tier.cachePool ?? 'shared',
    { prefixKey, staticPrefixKey, staticPrefixTokens, prefixTokens: tokens }, Math.max(tokens, tier.cache.minTokens), ms);
};

export const warmAfterTurn = (
  profile: ProviderProfile, turn: WireTurnEval, prediction: Prediction, config: WarmingConfig, settings = DEFAULT_WIRE_EVAL_SETTINGS,
): NextWarmInput | undefined => {
  const { state, facts, inputTokens, execEndMs, priced, outcome } = turn;
  if (priced.tier.id !== 'live' || profile.provider !== 'Anthropic') return;
  const hit = fullEntry(state, profile, facts, inputTokens, execEndMs);
  if (!hit) return;
  const entry = { ...hit, staticPrefixKey: facts.staticPrefixKey, staticPrefixTokens: facts.staticPrefixTokens, execStartMs: outcome.execStartMs };
  const guards = { inMessageBatches: false, ...config.guards, route: priced.tier.id, stream: config.streaming };
  return { state, profile, settings, entry, realReadyMs: execEndMs, prevReadyMs: execEndMs, guards, config,
    terminalProb: prediction.terminalProb, missProbAtLife: prediction.missProbAtLife };
};

/* TTL starts at execution, whereas the gap distribution and idle cap start
   at the last real response. A ping cannot reset either silence clock. */
export const warmTimerMs = ({ entry, prevReadyMs }: NextWarmInput): number =>
  Math.max(entry.execStartMs + Math.min(0.9 * entry.ttlSeconds, entry.ttlSeconds - 10) * 1000, prevReadyMs);

const warmPrice = (input: NextWarmInput, state: CacheState, atMs: number, outputTokens: number, writeEnabled: boolean) => {
  const { profile, settings, entry } = input;
  const { prefixKey, staticPrefixKey, staticPrefixTokens, prefixTokens } = entry;
  const facts = { submittedStartMs: atMs, inputTokens: prefixTokens, prefixTokens, prefixKey, staticPrefixKey, staticPrefixTokens, writeEnabled };
  const step: Step = {
    id: 'cache-warm', workload: 'triage', label: 'cache-warm', inputTokens: prefixTokens, outputTokens,
    liveCache: 0, batchCache: 0, newTokenShare: 0, toolSeconds: 0,
  };
  return priceStatefulTurn(state, profile, 'live', step, facts, inputForSettings(profile.id, settings));
};

/* P(old <= G < renewed | still silent) includes terminal sessions in the
   denominator. Real arrivals win timer ties, so exclude mass at elapsed. */
const reuseProbability = (input: NextWarmInput, fireMs: number, expiryMs: number): number => {
  const { realReadyMs, terminalProb, missProbAtLife: survival } = input;
  const p = 1 - terminalProb;
  if (!(p >= 0 && p <= 1)) throw new Error('Invalid warming continuation probability');
  const gap = (ms: number) => (ms - realReadyMs) / 1000;
  const elapsed = gap(fireMs);
  const silent = 1 - p + p * survival(elapsed + Math.max(Number.MIN_VALUE, elapsed * Number.EPSILON));
  const window = survival(gap(input.entry.expiryMs)) - survival(gap(expiryMs));
  return silent > 0 ? p * window / silent : 0;
};

export type WarmFire = {
  readonly scheduledAtMs: number;
  readonly maxTokens: 0 | 1;
  readonly expectedWarmCostUsd: number;
  readonly expectedSavingsUsd: number;
  readonly reuseProbability: number;
};
export type WarmPlanResult = { readonly fire: WarmFire | null; readonly reason: string };
const stop = (reason: string): WarmPlanResult => ({ fire: null, reason });

/* Proxy the next use with a Live default write of the same prompt at old
   expiry. Paired quotes exclude savings on a still-readable static head. */
const pricePlannedWarm = (input: NextWarmInput, scheduledAtMs: number): WarmPlanResult => {
  const { state, entry, config, guards: g } = input;
  const maxTokens = config.maxTokensZeroSupported && !g.stream && !g.hasForcedToolChoice && !g.hasStructuredOutput ? 0 : 1;
  const refreshed = cloneCacheState(state);
  const { outcome, priced } = warmPrice(input, refreshed, scheduledAtMs, maxTokens, false);
  if (outcome.readTokens !== entry.prefixTokens || !outcome.hit) return stop('cache-cold-at-warm');
  const hit = fullEntry(refreshed, input.profile, entry, entry.prefixTokens, scheduledAtMs);
  if (!hit || hit.expiryMs <= entry.expiryMs) return stop('no-extension');
  const probability = reuseProbability(input, scheduledAtMs, hit.expiryMs);
  const expectedWarmCostUsd = priced.expectedCost;
  const nextCost = (s: CacheState) => warmPrice(input, s, entry.expiryMs, 0, true).priced.expectedCost;
  const expectedSavingsUsd = probability * (nextCost(cloneCacheState(state)) - nextCost(refreshed)) - expectedWarmCostUsd;
  if (expectedSavingsUsd < config.minExpectedSavingsUsd) return stop('below-break-even');
  return { fire: { scheduledAtMs, maxTokens, expectedWarmCostUsd, expectedSavingsUsd, reuseProbability: probability }, reason: 'ok' };
};

export const planNextWarm = (input: NextWarmInput): WarmPlanResult => {
  const { entry, guards, profile, config } = input;
  const reason = guardReason(guards, profile);
  if (reason) return stop(reason);
  if (entry.ttlSeconds <= 10) return stop('ttl-too-short');
  const atMs = warmTimerMs(input);
  const maxAge = config.streaming ? config.maxStreamWarmAgeSec : config.maxIdleWarmAgeSec;
  if (atMs > input.realReadyMs + maxAge * 1000) return stop('max-age-cap');
  if (atMs >= entry.expiryMs || atMs + config.warmExecSec * 1000 > entry.expiryMs) return stop('deadline-missed');
  return pricePlannedWarm(input, atMs);
};

export const executeWarmPing = (input: NextWarmInput, fire: WarmFire) => {
  const { state, profile, config, entry } = input;
  const { outcome, priced } = warmPrice(input, state, fire.scheduledAtMs, fire.maxTokens, false);
  const hit = fullEntry(state, profile, entry, entry.prefixTokens, fire.scheduledAtMs);
  if (!hit || hit.expiryMs <= entry.expiryMs || priced.expectedCost !== fire.expectedWarmCostUsd) {
    throw new Error('Warm execution differs from quote');
  }
  const execEndMs = outcome.execStartMs + config.warmExecSec * 1000;
  return { execEndMs, costUsd: priced.expectedCost, readTokens: outcome.readTokens, writeTokens: outcome.writeTokens,
    entry: { ...entry, expiryMs: hit.expiryMs, execStartMs: outcome.execStartMs } };
};
