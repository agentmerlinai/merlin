/* Opt-in pi-style cache warming policy for the wire-gap router.
   Separate from the pure-$ wire-gap default: every warm ping is priced and
   committed through real priceStatefulTurn cache-read refreshes (never free
   warmerTouchesMs), serialised on the lineage before the next real arrival.
   No node:* imports (browser- and unit-test safe). */
import {
  cloneCacheState, longestSessionEntry, priceStatefulTurn,
  type CacheEntryState, type CacheState, type CacheTurnFacts,
} from './batch-estimation.ts';
import { priceFor } from './batch-catalog.ts';
import type { ProviderProfile, Route } from './batch-catalog-shared.ts';
import type { Step } from './batch-workloads.ts';
import { inputForSettings, tierOf, type WireEvalSettings } from './wire-eval.ts';

export type WarmMode = 'pi15' | 'model';

export type WarmingConfig = {
  readonly mode: WarmMode;
  /* Pi's flat idle continuation baseline (per-session estimates failed to beat it). */
  readonly idleContinueProb: number;
  /* Pi's minimum expected net dollar benefit per warm ping. */
  readonly minExpectedSavingsUsd: number;
  readonly maxIdleWarmAgeSec: number;
  readonly maxStreamWarmAgeSec: number;
  /* max_tokens: 0 preferred; false forces max_tokens: 1 fallback. */
  readonly maxTokensZeroSupported: boolean;
  /* Assumed wall seconds of a warm request for overlap/deadline checks. */
  readonly warmExecSec: number;
};

export const DEFAULT_WARMING_CONFIG: WarmingConfig = {
  mode: 'pi15',
  idleContinueProb: 0.15,
  minExpectedSavingsUsd: 0.05,
  maxIdleWarmAgeSec: 1_800,
  maxStreamWarmAgeSec: 3_600,
  maxTokensZeroSupported: true,
  warmExecSec: 2,
};

/* Request-shape guards from Anthropic prompt-caching rules and pi cache-warming:
   max_tokens: 0 rejected with stream, forced tool_choice or structured outputs
   (falls back to max_tokens: 1); fixed thinking budget_tokens participates in
   the cache key so warming cannot refresh the entry reliably (pi skips it). */
export type WarmRequestGuards = {
  readonly route: Route;
  readonly stream: boolean;
  readonly inMessageBatches: boolean;
  readonly thinkingBudgetTokens?: number;
  readonly hasForcedToolChoice?: boolean;
  readonly hasStructuredOutput?: boolean;
};

const guardReason = (g: WarmRequestGuards, profile: ProviderProfile): string | null => {
  const tier = tierOf(profile, g.route);
  if (g.route !== 'live' || !tier) return 'non-live-route';
  if (tier.freezeWhileWaiting || g.inMessageBatches) return 'message-batches-or-frozen';
  if (!tier.cache.writes.some((w) => w.id !== 'implicit')) return 'implicit-cache-tier';
  if (g.thinkingBudgetTokens !== undefined && g.thinkingBudgetTokens > 0) return 'fixed-thinking-budget-key';
  return null;
};

const warmMaxTokensFor = (g: WarmRequestGuards, cfg: WarmingConfig): 0 | 1 =>
  cfg.maxTokensZeroSupported && !g.stream && !g.hasForcedToolChoice && !g.hasStructuredOutput ? 0 : 1;

export type WarmEntryRef = {
  readonly prefixKey: string;
  readonly staticPrefixKey?: string;
  readonly prefixTokens: number;
  readonly ttlSeconds: number;
  readonly expiryMs: number;
  readonly execStartMs: number;
};

export type NextWarmInput = {
  readonly state: CacheState;
  readonly profile: ProviderProfile;
  readonly settings: WireEvalSettings;
  readonly entry: WarmEntryRef;
  readonly nextArrivalMs: number;
  readonly realActivityAnchorMs: number;
  readonly prevReadyMs: number;
  readonly isStreamingSession: boolean;
  /* Required when config.mode === 'model' (session continuation probability). */
  readonly modelPContinue?: number;
  readonly guards: WarmRequestGuards;
  readonly config?: Partial<WarmingConfig>;
};

export type WarmFire = {
  readonly scheduledAtMs: number;
  readonly maxTokens: 0 | 1;
  readonly expectedWarmCostUsd: number;
  readonly expectedSavingsUsd: number;
  readonly pContinue: number;
};

export type WarmPlanResult = { readonly fire: WarmFire | null; readonly reason: string };
const stop = (reason: string): WarmPlanResult => ({ fire: null, reason });

const warmFactsAndStep = (
  entry: WarmEntryRef, fireAtMs: number, maxTokens: number,
): { facts: CacheTurnFacts; step: Step } => {
  const facts: CacheTurnFacts = {
    submittedStartMs: fireAtMs, inputTokens: entry.prefixTokens, prefixTokens: entry.prefixTokens,
    prefixKey: entry.prefixKey, staticPrefixKey: entry.staticPrefixKey, staticPrefixTokens: 0,
    compaction: false, writeEnabled: false,
  };
  const step: Step = {
    id: 'cache-warm', workload: 'triage', label: 'cache-warm', inputTokens: entry.prefixTokens, outputTokens: maxTokens,
    liveCache: 0, batchCache: 0, newTokenShare: 0, toolSeconds: 0,
  };
  return { facts, step };
};

const resolvePContinue = (input: NextWarmInput, cfg: WarmingConfig): number => {
  if (cfg.mode !== 'model') return input.isStreamingSession ? 1 : cfg.idleContinueProb;
  if (input.modelPContinue === undefined || !Number.isFinite(input.modelPContinue)) {
    throw new Error('model warming mode requires finite modelPContinue');
  }
  return Math.min(1, Math.max(0, input.modelPContinue));
};

/* Pi's missCost: extra price of next real request if entry is lost, i.e.
   full cache-write rate minus cache-read rate on the prompt (never just the
   0.25x write multiplier delta). */
const warmMissCostUsd = (profile: ProviderProfile, prefixTokens: number): number => {
  const pr = priceFor(profile, 'live', prefixTokens);
  const writeRate = pr.cacheWrite > 0 ? pr.cacheWrite : pr.input;
  return Math.max(0, (writeRate - pr.cacheRead) * prefixTokens) / 1_000_000;
};

const pricePlannedWarm = (
  input: NextWarmInput, cfg: WarmingConfig, fireAtMs: number, maxTokens: 0 | 1,
): WarmPlanResult => {
  const { facts, step } = warmFactsAndStep(input.entry, fireAtMs, maxTokens);
  const pricedRes = priceStatefulTurn(cloneCacheState(input.state), input.profile, 'live', step, facts, inputForSettings(input.profile.id, input.settings));
  const { outcome, priced } = pricedRes;
  if (!outcome.hit || outcome.readTokens <= 0) return stop('cache-cold-at-warm');
  const pContinue = resolvePContinue(input, cfg);
  const missCostUsd = warmMissCostUsd(input.profile, input.entry.prefixTokens);
  const expectedSavingsUsd = pContinue * missCostUsd - priced.expectedCost;
  if (expectedSavingsUsd < cfg.minExpectedSavingsUsd) return stop('below-break-even');
  return { fire: { scheduledAtMs: fireAtMs, maxTokens, expectedWarmCostUsd: priced.expectedCost, expectedSavingsUsd, pContinue }, reason: 'ok' };
};

/* Schedules at min(0.9*TTL, TTL-10s) from last request START (Anthropic TTL
   clock starts at request start), capped by max warm age and arrival deadline. */
export const planNextWarm = (input: NextWarmInput): WarmPlanResult => {
  const cfg: WarmingConfig = { ...DEFAULT_WARMING_CONFIG, ...input.config };
  const gReason = guardReason(input.guards, input.profile);
  if (gReason) return stop(gReason);
  if (input.entry.ttlSeconds <= 10) return stop('ttl-too-short');
  const maxTokens = warmMaxTokensFor(input.guards, cfg);
  const delayMs = Math.min(0.9 * input.entry.ttlSeconds, input.entry.ttlSeconds - 10) * 1000;
  const fireAtMs = Math.max(input.entry.execStartMs + delayMs, input.prevReadyMs);
  const maxAgeMs = (input.isStreamingSession ? cfg.maxStreamWarmAgeSec : cfg.maxIdleWarmAgeSec) * 1_000;
  if (fireAtMs > input.realActivityAnchorMs + maxAgeMs + 1e-6) return stop('max-age-cap');
  if (fireAtMs >= input.nextArrivalMs) return stop('arrival-before-warm');
  if (fireAtMs + cfg.warmExecSec * 1_000 >= input.nextArrivalMs) return stop('warm-would-overlap-arrival');
  if (fireAtMs >= input.entry.expiryMs) return stop('deadline-missed');
  return pricePlannedWarm(input, cfg, fireAtMs, maxTokens);
};

export type ExecutedWarm = {
  readonly execEndMs: number;
  readonly costUsd: number;
  readonly readTokens: number;
  readonly writeTokens: number;
  readonly entry: CacheEntryState | undefined;
};

/* Commits the planned warm on `state` (mutates `state` like evalWireTurn):
   cache read refreshes TTL with zero write tokens on a hit. */
export const executeWarmPing = (input: NextWarmInput, fire: WarmFire): ExecutedWarm => {
  const cfg: WarmingConfig = { ...DEFAULT_WARMING_CONFIG, ...input.config };
  const { facts, step } = warmFactsAndStep(input.entry, fire.scheduledAtMs, fire.maxTokens);
  const { outcome, priced } = priceStatefulTurn(input.state, input.profile, 'live', step, facts, inputForSettings(input.profile.id, input.settings));
  const tier = tierOf(input.profile, 'live')!;
  const pool = tier.cachePool ?? 'shared';
  const entry = longestSessionEntry(input.state, input.profile.id, pool, input.entry, tier.cache.minTokens, fire.scheduledAtMs);
  return {
    execEndMs: outcome.execStartMs + cfg.warmExecSec * 1_000, costUsd: priced.expectedCost,
    readTokens: outcome.readTokens, writeTokens: outcome.writeTokens, entry,
  };
};
