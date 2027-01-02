/* Shared derived levers for the PR-review routing workbench. Both the routing
   surface and the interactive island read this module so prose, tables, bridge
   bars, and live lever totals can never drift apart. Every value derives from
   the scenario model or the pinned catalog. */

import { priceFor, profileById, tierById, type ProviderProfile, type Route } from './batch-catalog.ts';
import { switchCostUsd } from './batch-estimation.ts';
import {
  CLAUDE_CODE_SCENARIO, EXPLORE_SHAPE, GENERAL_SHAPE, HAIKU_INPUT_BAND_MAX, HUMAN_GAPS_SEC,
  MAIN_SHAPE, REVIEW_SHAPE, SONNET_EXPLORE_TARGETS, SUBSCRIPTION_TARGETS, API_KEY_TARGETS,
  TUNED_TARGETS, runPolicy, reviewStaticReadShare, validateTargets,
  type RoleBill, type RoleKey, type RoleTargets, type ScenarioTotals,
} from './claude-code-scenario.ts';
import { policyYamlForTarget } from './routing-policy.ts';
import {
  ALL_FIVE_MIN_TTL_STATE, ALL_ONE_HOUR_TTL_STATE, TUNED_TTL_STATE, ttlRun, ttlTargets,
  type TtlChoice, type TtlRoleState,
} from './ttl-roles.ts';

export type BaselineKey = 'subscription' | 'apiKey';
export type LeverId = 'models' | 'ttl' | 'api-class' | 'providers';
/* Canonical application order. Any subset composes; the order is fixed so a
   bridge waterfall's running total is single-valued. */
export const LEVER_ORDER: readonly LeverId[] = ['models', 'ttl', 'api-class', 'providers'];
export const LEVER_LABELS: Record<LeverId, string> = {
  models: 'Model fit', ttl: 'Cache TTL', 'api-class': 'Batch review', providers: 'Provider what-if',
};
export type LeverState = Readonly<Record<LeverId, boolean>>;
export const FACTORY_LEVERS: LeverState = { models: false, ttl: false, 'api-class': false, providers: false };
export const TUNED_LEVERS: LeverState = { models: true, ttl: true, 'api-class': true, providers: false };
export const WHAT_IF_LEVERS: LeverState = { ...TUNED_LEVERS, providers: true };

const OPUS = profileById('anthropic-opus-5.6');
const SONNET = profileById('anthropic-sonnet-5.6');
const HAIKU = profileById('anthropic-haiku-5.5');
const TERRA = profileById('openai-gpt-6.1-terra');
const SOL = profileById('openai-gpt-6.2-sol');

const BASELINE_TARGETS: Record<BaselineKey, RoleTargets> = {
  subscription: SUBSCRIPTION_TARGETS, apiKey: API_KEY_TARGETS,
};

/* Each lever rewrites only the fields it names. That is what lets an operator
   flip knobs in any order and still get one policy per lever set. */
const LEVER_APPLY: Record<LeverId, (targets: RoleTargets) => RoleTargets> = {
  models: targets => ({
    ...targets,
    explore: { profile: HAIKU.id, tier: 'live', cache_write: '5m' },
    general: { profile: SONNET.id, tier: 'live', cache_write: '5m' },
    batch: { profile: SONNET.id, tier: 'live', cache_write: '5m' },
  }),
  ttl: targets => ({ ...targets, main: { ...targets.main, cache_write: '1h' } }),
  'api-class': targets => ({ ...targets, batch: { ...targets.batch, tier: 'batch', cache_write: '1h' } }),
  providers: targets => ({ ...targets, batch: { profile: TERRA.id, tier: 'batch', cache_write: '30m' } }),
};

export const leverTargets = (baseline: BaselineKey, levers: LeverState): RoleTargets =>
  LEVER_ORDER.reduce((targets, id) => (levers[id] ? LEVER_APPLY[id](targets) : targets), BASELINE_TARGETS[baseline]);

export const MODEL_ONLY_TARGETS: RoleTargets = leverTargets('subscription', { ...FACTORY_LEVERS, models: true });
export const MODEL_ONLY_API_TARGETS: RoleTargets = leverTargets('apiKey', { ...FACTORY_LEVERS, models: true });
export const EXPLORE_ONE_HOUR_TARGETS: RoleTargets = {
  ...TUNED_TARGETS, explore: { ...TUNED_TARGETS.explore, cache_write: '1h' },
};
export const GENERAL_ONE_HOUR_TARGETS: RoleTargets = {
  ...TUNED_TARGETS, general: { ...TUNED_TARGETS.general, cache_write: '1h' },
};
export const BATCH_FIVE_MIN_REVIEW_TARGETS: RoleTargets = {
  ...TUNED_TARGETS, batch: { ...TUNED_TARGETS.batch, cache_write: '5m' },
};
export const ALL_FIVE_MIN_TARGETS: RoleTargets = ttlTargets(ALL_FIVE_MIN_TTL_STATE);
export const ALL_ONE_HOUR_TARGETS: RoleTargets = ttlTargets(ALL_ONE_HOUR_TTL_STATE);
export const CROSS_PROVIDER_REVIEW_TARGETS: RoleTargets = leverTargets('subscription', WHAT_IF_LEVERS);

export const LEVER_TARGET_SETS: readonly RoleTargets[] = [
  SUBSCRIPTION_TARGETS, API_KEY_TARGETS, TUNED_TARGETS, SONNET_EXPLORE_TARGETS,
  MODEL_ONLY_TARGETS, MODEL_ONLY_API_TARGETS, EXPLORE_ONE_HOUR_TARGETS, GENERAL_ONE_HOUR_TARGETS,
  BATCH_FIVE_MIN_REVIEW_TARGETS, ALL_FIVE_MIN_TARGETS, ALL_ONE_HOUR_TARGETS,
  CROSS_PROVIDER_REVIEW_TARGETS,
];
for (const targets of LEVER_TARGET_SETS) validateTargets(targets);

const ttlStateFor = (role: RoleKey, choice: TtlChoice): TtlRoleState => ({
  ...TUNED_TTL_STATE, [role]: choice,
});
const ttlRunFor = (role: RoleKey, choice: TtlChoice): ScenarioTotals => ttlRun(ttlStateFor(role, choice));

export const PAUSED_MAIN_FIVE_MIN: RoleBill = ttlRunFor('main', '5m').roles.main;
export const PAUSED_MAIN_ONE_HOUR: RoleBill = ttlRunFor('main', '1h').roles.main;
export const PR_REVIEW_RUNS = {
  subBaseline: CLAUDE_CODE_SCENARIO.subscriptionBaseline,
  apiBaseline: CLAUDE_CODE_SCENARIO.apiKeyBaseline,
  tuned: CLAUDE_CODE_SCENARIO.tuned,
  modelOnlySub: runPolicy(MODEL_ONLY_TARGETS),
  modelOnlyApi: runPolicy(MODEL_ONLY_API_TARGETS),
  exploreOneHour: ttlRunFor('explore', '1h'),
  generalOneHour: ttlRunFor('general', '1h'),
  batchFiveMinReview: ttlRunFor('batch', '5m'),
  crossProviderReview: runPolicy(CROSS_PROVIDER_REVIEW_TARGETS),
} as const;

export type TtlCase = {
  fiveMinUsd: number;
  oneHourUsd: number;
  /* Signed 1h minus 5m bill and its share of the 5m bill: negative means 1h
     is cheaper, positive is the 1h write premium. */
  oneHourDeltaUsd: number;
  oneHourDeltaShare: number;
  chosen: TtlChoice;
};
export type TtlRoleCase = TtlCase & { role: RoleKey; chosenBillUsd: number };

const ttlCaseOf = (fiveMinUsd: number, oneHourUsd: number, chosen: TtlChoice): TtlCase => ({
  fiveMinUsd, oneHourUsd,
  oneHourDeltaUsd: oneHourUsd - fiveMinUsd,
  oneHourDeltaShare: fiveMinUsd > 0 ? (oneHourUsd - fiveMinUsd) / fiveMinUsd : 0,
  chosen,
});

const roleTtlCase = (role: RoleKey, chosen: TtlChoice): TtlRoleCase => {
  const five = ttlRunFor(role, '5m').roles[role].usd;
  const one = ttlRunFor(role, '1h').roles[role].usd;
  const base = ttlCaseOf(five, one, chosen);
  return { ...base, role, chosenBillUsd: chosen === '1h' ? one : five };
};

const TTL_ROLE_CASES = {
  main: roleTtlCase('main', '1h'),
  explore: roleTtlCase('explore', '5m'),
  general: roleTtlCase('general', '5m'),
  batch: roleTtlCase('batch', '1h'),
} as const satisfies Record<RoleKey, TtlRoleCase>;

const allTtlTotalCase = (run: ScenarioTotals) => {
  const tunedTotal = PR_REVIEW_RUNS.tuned.total;
  return {
    total: run.total,
    deltaVsTuned: run.total - tunedTotal,
    changeVsTuned: run.total / tunedTotal - 1,
  };
};

export const TTL_CASES = {
  roles: TTL_ROLE_CASES,
  mainPauses: {
    human: ttlCaseOf(TTL_ROLE_CASES.main.fiveMinUsd, TTL_ROLE_CASES.main.oneHourUsd, '1h'),
    tight: ttlCaseOf(CLAUDE_CODE_SCENARIO.tightMain.fiveMinuteUsd, CLAUDE_CODE_SCENARIO.tightMain.oneHourUsd, '5m'),
  },
  reviewInsurance: {
    premiumUsd: TTL_ROLE_CASES.batch.oneHourDeltaUsd,
    roleShare: TTL_ROLE_CASES.batch.oneHourDeltaShare,
    sessionShare: TTL_ROLE_CASES.batch.oneHourDeltaUsd / PR_REVIEW_RUNS.tuned.total,
  },
  allFiveMin: allTtlTotalCase(ttlRun(ALL_FIVE_MIN_TTL_STATE)),
  allOneHour: allTtlTotalCase(ttlRun(ALL_ONE_HOUR_TTL_STATE)),
} as const;

const writeRatePerMillion = (profile: ProviderProfile, route: Route, writeId: string): number => {
  const write = tierById(profile, route).cache.writes.find(item => item.id === writeId);
  if (!write) throw new Error(`Missing cache write ${writeId} on ${profile.id}/${route}`);
  return priceFor(profile, route).input * write.multiplier;
};

const REVIEW_INPUT_TOKENS = REVIEW_SHAPE.staticPrefixTokens + REVIEW_SHAPE.taskTokens;
const opusWrite5m = writeRatePerMillion(OPUS, 'live', '5m');
const haikuWrite5m = writeRatePerMillion(HAIKU, 'live', '5m');
const sonnetLivePrice = priceFor(SONNET, 'live', REVIEW_INPUT_TOKENS);
const sonnetBatchPrice = priceFor(SONNET, 'batch', REVIEW_INPUT_TOKENS);

export const LEVER_RATIOS = {
  modelOnlyVsSub: PR_REVIEW_RUNS.modelOnlySub.total / PR_REVIEW_RUNS.subBaseline.total - 1,
  modelOnlyVsApi: PR_REVIEW_RUNS.modelOnlySub.total / PR_REVIEW_RUNS.apiBaseline.total - 1,
  modelOnlyApiVsApi: PR_REVIEW_RUNS.modelOnlyApi.total / PR_REVIEW_RUNS.apiBaseline.total - 1,
  pausedMainSavingUsd: -TTL_CASES.roles.main.oneHourDeltaUsd,
  pausedMainSavingShare: -TTL_CASES.roles.main.oneHourDeltaShare,
  apiTtlBridgeDeltaUsd: TTL_CASES.roles.main.oneHourDeltaUsd,
  haikuWriteCheaperRatio: opusWrite5m / haikuWrite5m,
  opusWrite5mPerM: opusWrite5m,
  haikuWrite5mPerM: haikuWrite5m,
  haikuReadCheaperRatio: priceFor(OPUS, 'live').cacheRead / priceFor(HAIKU, 'live').cacheRead,
  haikuCliffRatio: priceFor(HAIKU, 'live', HAIKU_INPUT_BAND_MAX + 1).input / priceFor(HAIKU, 'live', HAIKU_INPUT_BAND_MAX).input,
  sonnetBatchDiscountShare: 1 - sonnetBatchPrice.input / sonnetLivePrice.input,
  sonnetBatchReviewSavingUsd: PR_REVIEW_RUNS.modelOnlySub.roles.batch.usd - PR_REVIEW_RUNS.tuned.roles.batch.usd,
  opusPriorityRateRatio: priceFor(OPUS, 'priority', REVIEW_INPUT_TOKENS).input / priceFor(OPUS, 'live', REVIEW_INPUT_TOKENS).input,
  reviewStaticReadShareValue: reviewStaticReadShare(PR_REVIEW_RUNS.tuned.roles.batch),
  crossProviderBatchChangeRatio: PR_REVIEW_RUNS.crossProviderReview.roles.batch.usd / PR_REVIEW_RUNS.tuned.roles.batch.usd - 1,
  crossProviderTotalChangeVsSub: PR_REVIEW_RUNS.crossProviderReview.total / PR_REVIEW_RUNS.subBaseline.total - 1,
  crossProviderBatchWaitSeconds: tierById(TERRA, 'batch').typicalWaitSeconds,
} as const;

export const SWITCH_COSTS = {
  sonnetToTerra40k: switchCostUsd(SONNET, TERRA, 40_000),
  sonnetToTerra100k: switchCostUsd(SONNET, TERRA, 100_000),
  sonnetToSol40k: switchCostUsd(SONNET, SOL, 40_000),
  sonnetToSol100k: switchCostUsd(SONNET, SOL, 100_000),
} as const;

const runCache = new Map<string, ScenarioTotals>();
const maskOf = (levers: LeverState): string => LEVER_ORDER.map(id => (levers[id] ? '1' : '0')).join('');

/* 32 lever/baseline runs total; memoised so every view reads one bill per
   state and prose totals stay identical by construction. */
export const policyRun = (baseline: BaselineKey, levers: LeverState): ScenarioTotals => {
  const key = `${baseline}:${maskOf(levers)}`;
  const cached = runCache.get(key);
  if (cached) return cached;
  const run = runPolicy(leverTargets(baseline, levers));
  runCache.set(key, run);
  return run;
};

/* What turning this knob on does at its slot in canonical order: the earlier
   levers as the operator set them, this lever on versus off. An on lever's chip
   equals its bridge bar, so the two views never disagree. */
export const leverDelta = (baseline: BaselineKey, levers: LeverState, id: LeverId): number => {
  const before: Record<LeverId, boolean> = { ...FACTORY_LEVERS };
  for (const lever of LEVER_ORDER) {
    if (lever === id) break;
    before[lever] = levers[lever];
  }
  return policyRun(baseline, { ...before, [id]: true }).total - policyRun(baseline, before).total;
};

export type BridgeBar = {
  id: string;
  label: string;
  kind: 'total' | 'delta';
  /* Signed column value: totals stand on totalUsd, deltas show deltaUsd
     (negative below the zero axis). totalUsd is the running policy bill. */
  deltaUsd: number;
  totalUsd: number;
  leverId?: LeverId;
  /* Lever bars always render in canonical order; an off knob sits at zero. */
  applied?: boolean;
};

const totalBar = (id: string, label: string, totalUsd: number): BridgeBar => ({
  id, label, kind: 'total', deltaUsd: 0, totalUsd,
});

/* Waterfall for one lever set: factory total, four lever bars in canonical
   order (an off knob sits at zero), current total. A constant bar count keeps
   the chart geometry fixed while knobs flip; totals derive from policyRun. */
export const bridgeBars = (baseline: BaselineKey, levers: LeverState): readonly BridgeBar[] => {
  let running = policyRun(baseline, FACTORY_LEVERS).total;
  const bars: BridgeBar[] = [totalBar('defaults', 'Factory defaults', running)];
  const applied: Record<LeverId, boolean> = { ...FACTORY_LEVERS };
  for (const id of LEVER_ORDER) {
    if (levers[id]) applied[id] = true;
    const next = policyRun(baseline, applied).total;
    bars.push({
      id, label: LEVER_LABELS[id], kind: 'delta', deltaUsd: next - running, totalUsd: next,
      leverId: id, applied: levers[id],
    });
    running = next;
  }
  bars.push(totalBar('policy', 'Current policy', running));
  return bars;
};

export const ALL_LEVER_STATES: readonly LeverState[] = LEVER_ORDER.reduce<LeverState[]>(
  (states, id) => states.flatMap(state => [state, { ...state, [id]: true }]),
  [FACTORY_LEVERS],
);

/* One fixed bridge domain across every state so columns stay comparable while
   an operator flips knobs. */
export const BRIDGE_VALUES: readonly number[] = (['subscription', 'apiKey'] as const).flatMap(baseline =>
  ALL_LEVER_STATES.flatMap(levers => bridgeBars(baseline, levers).flatMap(bar =>
    [bar.kind === 'total' ? bar.totalUsd : bar.deltaUsd])));

export const LANE_LABELS: Record<RoleKey, string> = {
  main: 'Main loop',
  explore: 'Explore',
  general: 'General-purpose',
  batch: 'Review waves',
};

/* Lane identity and bridge roles share the leading categorical slots.
   Meaning is chart-local: each chart legend and labels name their roles. */
export const LANE_SERIES: Record<RoleKey, number> = {
  main: 1, explore: 2, general: 3, batch: 4,
};

const durationLabel = (seconds: number): string => {
  if (seconds % 3600 === 0) return `${String(seconds / 3600)}h`;
  return seconds % 60 === 0 ? `${String(seconds / 60)}m` : `${String(seconds)}s`;
};

const mainCadence = (): string => {
  const shortPauses = HUMAN_GAPS_SEC.filter(seconds => seconds < 300).length;
  const longPauses = HUMAN_GAPS_SEC.filter(seconds => seconds >= 300).map(durationLabel).join(', ');
  return `${String(MAIN_SHAPE.prompts * MAIN_SHAPE.stepsPerPrompt)} turns · ${String(shortPauses)} short pauses · long pauses ${longPauses}`;
};

export const LANE_CADENCE: Record<RoleKey, string> = {
  main: mainCadence(),
  explore: `${String(EXPLORE_SHAPE.instances)} instances × ${String(EXPLORE_SHAPE.turns)} turns · ${durationLabel(EXPLORE_SHAPE.stepSeconds)} cadence`,
  general: `${String(GENERAL_SHAPE.instances)} instances × ${String(GENERAL_SHAPE.turns)} turns · ${durationLabel(GENERAL_SHAPE.stepSeconds)} cadence`,
  batch: `${String(REVIEW_SHAPE.waves)} waves × ${String(REVIEW_SHAPE.jobsPerWave)} jobs · ${durationLabel(REVIEW_SHAPE.waveGapSeconds)} wave gaps`,
};

export const ROLE_YAML: Record<RoleKey, string> = {
  main: policyYamlForTarget(TUNED_TARGETS.main),
  explore: policyYamlForTarget(TUNED_TARGETS.explore),
  general: policyYamlForTarget(TUNED_TARGETS.general),
  batch: policyYamlForTarget(TUNED_TARGETS.batch),
};
