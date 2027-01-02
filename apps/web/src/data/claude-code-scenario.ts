/* Modelled Claude Code factory-default versus declared-policy session.
   Deterministic catalog-priced replay: identical turn counts and token sizes
   under each policy, with cache pools isolated per lineage and per model/tier.
   Pure vendor token bills only (no host snapshot or payment fee), so numbers
   compare model, tier, and TTL choices rather than local VM assumptions. */

import { CATALOG_DATE, profileById, tierById, type ProviderProfile } from './batch-catalog.ts';
import {
  ESTIMATION_DEFAULTS, createCacheState, priceStatefulTurn,
  type CacheState, type CacheTurnFacts, type CacheTurnOutcome, type CostBreakdown, type EstimationInputs,
} from './batch-estimation.ts';
import { validateRoutingPolicy, type PolicyTarget, type RoutingPolicy } from './routing-policy.ts';
import type { Step } from './batch-workloads.ts';
import { ANTHROPIC_COST_INTELLIGENCE_URL, CC_COSTS_URL, CC_TTL_DEFAULTS_URL } from './claude-code-sources.ts';

const OPUS_ID = 'anthropic-opus-5.6';
const HAIKU_ID = 'anthropic-haiku-5.5';
const SONNET_ID = 'anthropic-sonnet-5.6';
const REVIEW_STATIC_KEY = 'review-rubric';

export type RoleKey = 'main' | 'explore' | 'general' | 'batch';
export type RoleTargets = Readonly<Record<RoleKey, PolicyTarget>>;
export const ROLE_KEYS: readonly RoleKey[] = ['main', 'explore', 'general', 'batch'];
export const ROLE_LABELS: Record<RoleKey, string> = {
  main: 'Main conversation',
  explore: 'Explore subagents',
  general: 'General-purpose subagents',
  batch: 'Deferred review/test fanout',
};

/* Workload shape: TraceLab medians (857 append + 252 output) rounded growth,
   declared 60k main start, 12 prompts with 11 human pauses inside 1h, parallel
   Explore and general-purpose fanout, and 4 review waves spaced 40 min apart. */
export const MAIN_SHAPE = { prompts: 12, stepsPerPrompt: 8, startPrompt: 60_000, appendTokens: 857, outputTokens: 252, stepSeconds: 40 } as const;
export const MAIN_GROWTH_TOKENS = MAIN_SHAPE.appendTokens + MAIN_SHAPE.outputTokens;
export const HUMAN_GAPS_SEC: readonly number[] = [120, 120, 900, 120, 120, 600, 120, 120, 1200, 120, 120];
export const TIGHT_PAUSE_SEC = 120;
export const TIGHT_GAPS_SEC: readonly number[] = Array.from({ length: MAIN_SHAPE.prompts - 1 }, () => TIGHT_PAUSE_SEC);
export const EXPLORE_SHAPE = { instances: 24, turns: 8, startPrompt: 16_000, appendTokens: 1_200, outputTokens: 250, stepSeconds: 30 } as const;
export const GENERAL_SHAPE = { instances: 12, turns: 12, startPrompt: 24_000, appendTokens: 1_000, outputTokens: 600, stepSeconds: 45 } as const;
export const REVIEW_SHAPE = { waves: 4, jobsPerWave: 12, waveGapSeconds: 2_400, jobGapSeconds: 45, staticPrefixTokens: 40_000, taskTokens: 8_000, outputTokens: 1_500 } as const;

const haikuLive = tierById(profileById(HAIKU_ID), 'live');
const haikuBandMax = haikuLive.bands[0].maxInputTokens;
if (haikuBandMax === null) throw new Error('Haiku 5.5 must declare its first input band');
export const HAIKU_INPUT_BAND_MAX: number = haikuBandMax;

/* Subscription within plan: main gets 1h, everything else 5m (server-controlled
   helpers on 1h are out of model scope). API key / usage credits: 5m everywhere. */
export const SUBSCRIPTION_TARGETS: RoleTargets = {
  main: { profile: OPUS_ID, tier: 'live', cache_write: '1h' },
  explore: { profile: OPUS_ID, tier: 'live', cache_write: '5m' },
  general: { profile: OPUS_ID, tier: 'live', cache_write: '5m' },
  batch: { profile: OPUS_ID, tier: 'live', cache_write: '5m' },
};
export const API_KEY_TARGETS: RoleTargets = {
  ...SUBSCRIPTION_TARGETS,
  main: { profile: OPUS_ID, tier: 'live', cache_write: '5m' },
};
export const TUNED_TARGETS: RoleTargets = {
  main: { profile: OPUS_ID, tier: 'live', cache_write: '1h' },
  explore: { profile: HAIKU_ID, tier: 'live', cache_write: '5m' },
  general: { profile: SONNET_ID, tier: 'live', cache_write: '5m' },
  batch: { profile: SONNET_ID, tier: 'batch', cache_write: '1h' },
};
export const SONNET_EXPLORE_TARGETS: RoleTargets = {
  ...TUNED_TARGETS,
  explore: { profile: SONNET_ID, tier: 'live', cache_write: '5m' },
};

export type TokenUsdParts = { ordinary: number; cacheRead: number; cacheWrite: number; output: number };
export type RoleBill = {
  usd: number;
  tokenBillUsd: number;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  maxInputTokens: number;
  ordinaryTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cacheReadShare: number;
  usdParts: TokenUsdParts;
};
export type ScenarioTotals = { roles: Record<RoleKey, RoleBill>; total: number; tokenBillUsd: number };

type Ledger = {
  usd: number; turns: number; inputTokens: number; outputTokens: number; maxInputTokens: number;
  ordinaryTokens: number; cacheReadTokens: number; cacheWriteTokens: number; parts: TokenUsdParts;
};
type TurnRunner = { target: PolicyTarget; profile: ProviderProfile; inputs: EstimationInputs };
type TurnRequest = { subSec: number; inputTokens: number; outputTokens: number; prefixTokens: number; prefixKey: string; staticPrefixTokens?: number };
type SequentialSpec = { turns: number; startPrompt: number; growthTokens: number; outputTokens: number; stepSeconds: number; prefixKey: string };
type FanoutShape = { instances: number; turns: number; startPrompt: number; appendTokens: number; outputTokens: number; stepSeconds: number };

const singleTargetPolicy = (target: PolicyTarget): RoutingPolicy => ({
  version: 1, primary: target, fallbacks: [], on: ['rate_limit'],
  timeout_seconds: 60, max_frozen_wait_seconds: 7_200, task_boundary_only: true,
});

export const validateTargets = (targets: RoleTargets): void => {
  for (const key of ROLE_KEYS) validateRoutingPolicy(singleTargetPolicy(targets[key]));
};

for (const set of [SUBSCRIPTION_TARGETS, API_KEY_TARGETS, TUNED_TARGETS, SONNET_EXPLORE_TARGETS]) validateTargets(set);

const writeIdOf = (target: PolicyTarget): string => {
  const write = tierById(profileById(target.profile), target.tier).cache.writes.find(item => item.id === target.cache_write);
  if (!write) throw new Error(`Missing cache write on ${target.profile}/${target.tier}`);
  return write.id;
};

export function describeTarget(target: PolicyTarget): string {
  const profile = profileById(target.profile);
  const tier = tierById(profile, target.tier);
  return `${profile.model} · ${tier.label} · ${writeIdOf(target)} write`;
}

const inputsFor = (target: PolicyTarget): EstimationInputs => ({
  ...ESTIMATION_DEFAULTS, profileId: target.profile, mode: target.tier, cacheMode: 'measured',
  pricingDate: CATALOG_DATE, cacheWriteIds: target.cache_write ? { [target.tier]: target.cache_write } : {},
  retryCount: 0, expiryRate: 0, offPeakShare: 0,
});

const makeRunner = (target: PolicyTarget): TurnRunner =>
  ({ target, profile: profileById(target.profile), inputs: inputsFor(target) });

const emptyLedger = (): Ledger => ({
  usd: 0, turns: 0, inputTokens: 0, outputTokens: 0, maxInputTokens: 0,
  ordinaryTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0,
  parts: { ordinary: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
});

const addTurn = (l: Ledger, o: CacheTurnOutcome, face: CostBreakdown, outputTokens: number): void => {
  const inputTokens = o.ordinaryTokens + o.readTokens + o.writeTokens;
  l.turns += 1;
  l.inputTokens += inputTokens;
  l.outputTokens += outputTokens;
  l.maxInputTokens = Math.max(l.maxInputTokens, inputTokens);
  l.ordinaryTokens += o.ordinaryTokens;
  l.cacheReadTokens += o.readTokens;
  l.cacheWriteTokens += o.writeTokens;
  l.parts.ordinary += face.ordinary; l.parts.cacheRead += face.cacheRead;
  l.parts.cacheWrite += face.cacheWrite; l.parts.output += face.output;
  l.usd += face.ordinary + face.cacheRead + face.cacheWrite + face.output;
};

const sealBill = (l: Ledger): RoleBill => ({
  usd: l.usd, tokenBillUsd: l.usd, turns: l.turns, inputTokens: l.inputTokens, outputTokens: l.outputTokens,
  maxInputTokens: l.maxInputTokens, ordinaryTokens: l.ordinaryTokens, cacheReadTokens: l.cacheReadTokens,
  cacheWriteTokens: l.cacheWriteTokens, cacheReadShare: l.inputTokens > 0 ? l.cacheReadTokens / l.inputTokens : 0,
  usdParts: { ...l.parts },
});

const factsFor = (req: TurnRequest, target: PolicyTarget): CacheTurnFacts => {
  const stat = req.staticPrefixTokens !== undefined
    ? { staticPrefixTokens: req.staticPrefixTokens, staticPrefixKey: REVIEW_STATIC_KEY, staticWriteId: target.cache_write,
      rawStaticPrefixTokens: req.staticPrefixTokens, writeTargetTokens: req.staticPrefixTokens }
    : {};
  return {
    submittedStartMs: req.subSec * 1000, inputTokens: req.inputTokens, prefixTokens: req.prefixTokens,
    prefixKey: req.prefixKey, rawPrefixTokens: req.prefixTokens, rawInputTokens: req.inputTokens,
    writeId: target.cache_write, ...stat,
  };
};

const runOneTurn = (state: CacheState, runner: TurnRunner, req: TurnRequest) => {
  const baseStep: Step = {
    id: req.prefixKey, workload: 'triage', label: req.prefixKey, inputTokens: req.inputTokens,
    outputTokens: req.outputTokens, liveCache: 0, batchCache: 0, newTokenShare: 0, toolSeconds: 0,
  };
  return priceStatefulTurn(state, runner.profile, runner.target.tier, baseStep, factsFor(req, runner.target), runner.inputs);
};

/* One shared sequential runner: main passes a prompt-boundary pause callback;
   subagent instances pass a no-pause callback with fresh prefixKey per instance. */
const runSequential = (state: CacheState, runner: TurnRunner, spec: SequentialSpec, pauseAfter: (i: number) => number, startSec: number, l: Ledger): number => {
  let nowSec = startSec;
  for (let i = 0; i < spec.turns; i++) {
    const inputTokens = spec.startPrompt + i * spec.growthTokens;
    const req: TurnRequest = {
      subSec: nowSec, inputTokens, outputTokens: spec.outputTokens,
      prefixTokens: i === 0 ? 0 : inputTokens - spec.growthTokens, prefixKey: spec.prefixKey,
    };
    const { outcome, priced } = runOneTurn(state, runner, req);
    addTurn(l, outcome, priced.face, req.outputTokens);
    nowSec += spec.stepSeconds + pauseAfter(i);
  }
  return nowSec;
};

export function runMainLoop(target: PolicyTarget, humanGaps: readonly number[] = HUMAN_GAPS_SEC): RoleBill {
  validateRoutingPolicy(singleTargetPolicy(target));
  const spec: SequentialSpec = {
    turns: MAIN_SHAPE.prompts * MAIN_SHAPE.stepsPerPrompt, startPrompt: MAIN_SHAPE.startPrompt,
    growthTokens: MAIN_GROWTH_TOKENS, outputTokens: MAIN_SHAPE.outputTokens,
    stepSeconds: MAIN_SHAPE.stepSeconds, prefixKey: 'main',
  };
  const lastStep = MAIN_SHAPE.stepsPerPrompt - 1;
  const pauseAfter = (i: number): number =>
    i % MAIN_SHAPE.stepsPerPrompt === lastStep ? humanGaps.at(Math.floor(i / MAIN_SHAPE.stepsPerPrompt)) ?? 0 : 0;
  const l = emptyLedger();
  runSequential(createCacheState(), makeRunner(target), spec, pauseAfter, 0, l);
  return sealBill(l);
}

const runSubagentFanout = (target: PolicyTarget, shape: FanoutShape, tag: string): RoleBill => {
  const state = createCacheState();
  const runner = makeRunner(target);
  const l = emptyLedger();
  let nowSec = 0;
  for (let inst = 0; inst < shape.instances; inst++) {
    const spec: SequentialSpec = {
      turns: shape.turns, startPrompt: shape.startPrompt, growthTokens: shape.appendTokens + shape.outputTokens,
      outputTokens: shape.outputTokens, stepSeconds: shape.stepSeconds, prefixKey: `${tag}-${inst}`,
    };
    nowSec = runSequential(state, runner, spec, () => 0, nowSec, l);
  }
  return sealBill(l);
};

const runReviewWave = (state: CacheState, runner: TurnRunner, wave: number, l: Ledger): void => {
  const waveStartSec = wave * REVIEW_SHAPE.waveGapSeconds;
  const inputTokens = REVIEW_SHAPE.staticPrefixTokens + REVIEW_SHAPE.taskTokens;
  for (let i = 0; i < REVIEW_SHAPE.jobsPerWave; i++) {
    const req: TurnRequest = {
      subSec: waveStartSec + i * REVIEW_SHAPE.jobGapSeconds, inputTokens, outputTokens: REVIEW_SHAPE.outputTokens,
      prefixTokens: REVIEW_SHAPE.staticPrefixTokens, prefixKey: `review-wave-${wave}`, staticPrefixTokens: REVIEW_SHAPE.staticPrefixTokens,
    };
    const { outcome, priced } = runOneTurn(state, runner, req);
    addTurn(l, outcome, priced.face, req.outputTokens);
  }
};

const runBatchWaves = (target: PolicyTarget): RoleBill => {
  const state = createCacheState();
  const runner = makeRunner(target);
  const l = emptyLedger();
  for (let wave = 0; wave < REVIEW_SHAPE.waves; wave++) runReviewWave(state, runner, wave, l);
  return sealBill(l);
};

export const reviewStaticReadShare = (bill: RoleBill): number =>
  bill.turns > 0 ? bill.cacheReadTokens / (bill.turns * REVIEW_SHAPE.staticPrefixTokens) : 0;

export const runPolicy = (targets: RoleTargets): ScenarioTotals => {
  const roles: Record<RoleKey, RoleBill> = {
    main: runMainLoop(targets.main, HUMAN_GAPS_SEC),
    explore: runSubagentFanout(targets.explore, EXPLORE_SHAPE, 'explore'),
    general: runSubagentFanout(targets.general, GENERAL_SHAPE, 'general'),
    batch: runBatchWaves(targets.batch),
  };
  const total = ROLE_KEYS.reduce((sum, key) => sum + roles[key].usd, 0);
  return { roles, total, tokenBillUsd: total };
};

const savingPercent = (baselineUsd: number, policyUsd: number): string =>
  (1 - policyUsd / baselineUsd).toLocaleString('en-US', { style: 'percent', maximumFractionDigits: 1 });

const subscriptionBaseline = runPolicy(SUBSCRIPTION_TARGETS);
const apiKeyBaseline = runPolicy(API_KEY_TARGETS);
const tuned = runPolicy(TUNED_TARGETS);
const sonnetExploreRun = runPolicy(SONNET_EXPLORE_TARGETS);
const tightMain5m = runMainLoop({ ...TUNED_TARGETS.main, cache_write: '5m' }, TIGHT_GAPS_SEC);
const tightMain1h = runMainLoop(TUNED_TARGETS.main, TIGHT_GAPS_SEC);

export const CLAUDE_CODE_SCENARIO = Object.freeze({
  subscriptionBaseline, apiKeyBaseline, tuned,
  subscriptionChangeRatio: tuned.total / subscriptionBaseline.total - 1,
  apiKeyChangeRatio: tuned.total / apiKeyBaseline.total - 1,
  sonnetExplore: {
    targets: SONNET_EXPLORE_TARGETS, run: sonnetExploreRun,
    changeVsSubscription: sonnetExploreRun.total / subscriptionBaseline.total - 1,
    changeVsApiKey: sonnetExploreRun.total / apiKeyBaseline.total - 1,
  },
  tightMain: {
    fiveMinuteUsd: tightMain5m.usd, oneHourUsd: tightMain1h.usd,
    fiveVsOneHourRatio: tightMain5m.usd / tightMain1h.usd - 1,
    fiveCheaperShare: 1 - tightMain5m.usd / tightMain1h.usd,
  },
  sources: { ttlDefaults: CC_TTL_DEFAULTS_URL, benchmarks: ANTHROPIC_COST_INTELLIGENCE_URL, costs: CC_COSTS_URL },
});

export const COST_CUT_INPUT = {
  baselineLabel: 'Claude Code defaults',
  policyLabel: 'Tuned policy',
  baselineUsd: subscriptionBaseline.total,
  policyUsd: tuned.total,
  note: `Each bar prices the same modelled Claude Code session at standard API rates — identical turns and tokens under two policies. The tuned bar cuts spend by fitting model, execution tier, and cache lifetime to each role. On an API-key plan, the saving is ${savingPercent(apiKeyBaseline.total, tuned.total)}.`,
};
