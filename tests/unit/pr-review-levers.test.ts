/* Invariants for the derived PR-review levers shared by prose and walkthrough.
   Prices and bridge bars are checked against runPolicy and priceFor directly. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { priceFor, profileById, tierById } from '../../apps/web/src/data/batch-catalog.ts';
import {
  CLAUDE_CODE_SCENARIO, REVIEW_SHAPE, ROLE_KEYS, TUNED_TARGETS, validateTargets, type RoleTargets,
} from '../../apps/web/src/data/claude-code-scenario.ts';
import {
  ALL_FIVE_MIN_TARGETS, ALL_LEVER_STATES, ALL_ONE_HOUR_TARGETS, BATCH_FIVE_MIN_REVIEW_TARGETS,
  BRIDGE_VALUES, CROSS_PROVIDER_REVIEW_TARGETS, EXPLORE_ONE_HOUR_TARGETS, FACTORY_LEVERS,
  GENERAL_ONE_HOUR_TARGETS, LEVER_RATIOS, LEVER_TARGET_SETS, MODEL_ONLY_TARGETS, PAUSED_MAIN_FIVE_MIN,
  PAUSED_MAIN_ONE_HOUR, PR_REVIEW_RUNS, TTL_CASES, TUNED_LEVERS, WHAT_IF_LEVERS, bridgeBars,
  leverDelta, leverTargets, policyRun,
  type BaselineKey, type BridgeBar,
} from '../../apps/web/src/data/pr-review-levers.ts';
import {
  ALL_FIVE_MIN_TTL_STATE, ALL_ONE_HOUR_TTL_STATE, ALL_TTL_STATES, TUNED_TTL_STATE,
  roleTtlSeconds, ttlRun, ttlTargets,
} from '../../apps/web/src/data/ttl-roles.ts';
import {
  RoutingPolicyError, policyYamlForTarget, validateRoutingPolicy,
  type PolicyTarget, type RoutingPolicy,
} from '../../apps/web/src/data/routing-policy.ts';
import { LANE_SERIES, ROLE_YAML } from '../../apps/web/src/data/pr-review-levers.ts';
import { CHART_ROLE_SERIES } from '../../packages/ui/src/graphics/chart-series.ts';

const policyFor = (target: PolicyTarget): RoutingPolicy => ({
  version: 1,
  primary: target,
  fallbacks: [],
  on: ['rate_limit'],
  timeout_seconds: 60,
  max_frozen_wait_seconds: 7_200,
  task_boundary_only: true,
});

const closeTo = (actual: number, expected: number): void => {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${String(actual)} to equal ${String(expected)}`);
};

const writeMultiplier = (target: PolicyTarget): number => {
  const profile = profileById(target.profile);
  const write = tierById(profile, target.tier).cache.writes.find(item => item.id === target.cache_write);
  assert.ok(write, `catalog write ${String(target.cache_write)} must exist`);
  return write.multiplier;
};

/* Wave-isolated review lineage: 1 cold static write per wave, remaining jobs
   in each wave read the static rubric; task input and output bill on all jobs. */
const manualReviewRoleUsd = (target: PolicyTarget): number => {
  const price = priceFor(profileById(target.profile), target.tier, REVIEW_SHAPE.staticPrefixTokens + REVIEW_SHAPE.taskTokens);
  const writeRate = price.input * writeMultiplier(target);
  const waveStarts = REVIEW_SHAPE.waves;
  const warmJobs = REVIEW_SHAPE.waves * REVIEW_SHAPE.jobsPerWave - waveStarts;
  const total = waveStarts * REVIEW_SHAPE.staticPrefixTokens * writeRate
    + warmJobs * REVIEW_SHAPE.staticPrefixTokens * price.cacheRead
    + REVIEW_SHAPE.waves * REVIEW_SHAPE.jobsPerWave * (REVIEW_SHAPE.taskTokens * price.input + REVIEW_SHAPE.outputTokens * price.output);
  return total / 1_000_000;
};

/* Meaning is chart-local on the walkthrough: lanes and bridge roles may
   share slots, but slots stay unique within each chart. */
test('walkthrough charts allocate unique series slots within each chart', () => {
  const laneSlots = ROLE_KEYS.map(role => LANE_SERIES[role]);
  const roleSlots = Object.values(CHART_ROLE_SERIES);
  assert.equal(new Set(laneSlots).size, laneSlots.length, 'trace lane series slots repeat');
  assert.equal(new Set(roleSlots).size, roleSlots.length, 'bridge role series slots repeat');
});

test('lever target sets pass catalog policy validation per role', () => {
  const sets: readonly RoleTargets[] = [
    ...LEVER_TARGET_SETS,
    ...(['subscription', 'apiKey'] as const).flatMap(baseline => ALL_LEVER_STATES.map(levers => leverTargets(baseline, levers))),
  ];
  for (const set of sets) {
    validateTargets(set);
    for (const role of ROLE_KEYS) validateRoutingPolicy(policyFor(set[role]));
  }
});

test('lever composition reproduces the shared target sets and tuned totals', () => {
  assert.deepEqual(leverTargets('subscription', { ...FACTORY_LEVERS, models: true }), MODEL_ONLY_TARGETS);
  assert.deepEqual(leverTargets('subscription', TUNED_LEVERS), TUNED_TARGETS);
  assert.deepEqual(leverTargets('subscription', WHAT_IF_LEVERS), CROSS_PROVIDER_REVIEW_TARGETS);
  closeTo(policyRun('subscription', FACTORY_LEVERS).total, PR_REVIEW_RUNS.subBaseline.total);
  closeTo(policyRun('apiKey', FACTORY_LEVERS).total, PR_REVIEW_RUNS.apiBaseline.total);
  closeTo(policyRun('subscription', TUNED_LEVERS).total, PR_REVIEW_RUNS.tuned.total);
  closeTo(policyRun('subscription', { ...FACTORY_LEVERS, models: true }).total, PR_REVIEW_RUNS.modelOnlySub.total);
  closeTo(policyRun('apiKey', { ...FACTORY_LEVERS, models: true }).total, PR_REVIEW_RUNS.modelOnlyApi.total);
  closeTo(policyRun('subscription', WHAT_IF_LEVERS).total, PR_REVIEW_RUNS.crossProviderReview.total);
});

const closeBridge = (bars: readonly BridgeBar[]): void => {
  const first = bars[0];
  const last = bars.at(-1);
  assert.ok(first && last);
  assert.equal(first.kind, 'total');
  assert.equal(last.kind, 'total');
  assert.equal(first.deltaUsd, 0);
  const deltas = bars.filter(bar => bar.kind === 'delta');
  const sum = first.totalUsd + deltas.reduce((acc, bar) => acc + bar.deltaUsd, 0);
  closeTo(sum, last.totalUsd);
};

test('bridges sum exactly from the baseline total to the current policy total', () => {
  for (const baseline of ['subscription', 'apiKey'] as const) {
    for (const levers of ALL_LEVER_STATES) {
      const bars = bridgeBars(baseline, levers);
      closeBridge(bars);
      closeTo(bars[0]?.totalUsd ?? NaN, policyRun(baseline, FACTORY_LEVERS).total);
      closeTo(bars.at(-1)?.totalUsd ?? NaN, policyRun(baseline, levers).total);
    }
  }
  for (const levers of ALL_LEVER_STATES) assert.deepEqual(bridgeBars('subscription', levers).map(bar => bar.id), [
    'defaults', 'models', 'ttl', 'api-class', 'providers', 'policy',
  ]);
  const subDeltas = bridgeBars('subscription', TUNED_LEVERS).filter(bar => bar.kind === 'delta');
  assert.deepEqual(subDeltas.map(bar => bar.applied), [true, true, true, false]);
  closeTo(subDeltas[0]?.deltaUsd ?? NaN, PR_REVIEW_RUNS.modelOnlySub.total - PR_REVIEW_RUNS.subBaseline.total);
  closeTo(subDeltas[1]?.deltaUsd ?? NaN, 0);
  closeTo(subDeltas[2]?.deltaUsd ?? NaN, PR_REVIEW_RUNS.tuned.total - PR_REVIEW_RUNS.modelOnlySub.total);
  const apiDeltas = bridgeBars('apiKey', TUNED_LEVERS).filter(bar => bar.kind === 'delta').map(bar => bar.deltaUsd.toFixed(4));
  assert.deepEqual(apiDeltas, ['-9.2435', '-1.1185', '-0.9120', '0.0000']);
  assert.equal(PR_REVIEW_RUNS.subBaseline.total.toFixed(4), '17.9156');
  assert.equal(PR_REVIEW_RUNS.apiBaseline.total.toFixed(4), '19.0341');
  assert.equal(PR_REVIEW_RUNS.tuned.total.toFixed(4), '7.7601');
});

test('the same lever composes differently per baseline and neighbour', () => {
  closeTo(leverDelta('subscription', FACTORY_LEVERS, 'ttl'), 0);
  assert.equal(leverDelta('apiKey', FACTORY_LEVERS, 'ttl').toFixed(4), '-1.1185');
  const providersOnly = policyRun('subscription', { ...FACTORY_LEVERS, providers: true });
  closeTo(leverDelta('subscription', FACTORY_LEVERS, 'providers'), providersOnly.total - PR_REVIEW_RUNS.subBaseline.total);
  closeTo(leverDelta('subscription', TUNED_LEVERS, 'providers'), PR_REVIEW_RUNS.crossProviderReview.total - PR_REVIEW_RUNS.tuned.total);
  assert.notEqual(
    (providersOnly.total - PR_REVIEW_RUNS.subBaseline.total).toFixed(2),
    (PR_REVIEW_RUNS.crossProviderReview.total - PR_REVIEW_RUNS.tuned.total).toFixed(2),
  );
  assert.equal(new Set(ALL_LEVER_STATES.map(levers => JSON.stringify(levers))).size, 16);
  assert.ok(BRIDGE_VALUES.length > 0);
});

test('an enabled lever chip always equals its bridge bar', () => {
  for (const baseline of ['subscription', 'apiKey'] as const) {
    for (const levers of ALL_LEVER_STATES) {
      const deltas = new Map(bridgeBars(baseline, levers)
        .filter(bar => bar.kind === 'delta')
        .map(bar => [bar.leverId, bar.deltaUsd]));
      for (const bar of bridgeBars(baseline, levers)) {
        if (bar.kind !== 'delta' || bar.leverId === undefined || !bar.applied) continue;
        closeTo(leverDelta(baseline, levers, bar.leverId), deltas.get(bar.leverId) ?? NaN);
      }
    }
  }
});

test('manual priceFor sum matches model-only Live review and Terra Batch review roles', () => {
  closeTo(PR_REVIEW_RUNS.modelOnlySub.roles.batch.usd, manualReviewRoleUsd(MODEL_ONLY_TARGETS.batch));
  assert.equal(PR_REVIEW_RUNS.modelOnlySub.roles.batch.usd.toFixed(4), '2.0640');
  closeTo(PR_REVIEW_RUNS.crossProviderReview.roles.batch.usd, manualReviewRoleUsd(CROSS_PROVIDER_REVIEW_TARGETS.batch));
  assert.equal(PR_REVIEW_RUNS.crossProviderReview.roles.batch.usd.toFixed(4), '0.5160');
  assert.equal(PR_REVIEW_RUNS.batchFiveMinReview.roles.batch.usd.toFixed(4), '1.0320');
});

test('TTL and cross-provider variants move totals in their stated directions with equal work', () => {
  assert.ok(PAUSED_MAIN_ONE_HOUR.usd < PAUSED_MAIN_FIVE_MIN.usd);
  assert.ok(CLAUDE_CODE_SCENARIO.tightMain.fiveMinuteUsd < CLAUDE_CODE_SCENARIO.tightMain.oneHourUsd);
  assert.ok(PR_REVIEW_RUNS.exploreOneHour.roles.explore.usd > PR_REVIEW_RUNS.tuned.roles.explore.usd);
  assert.ok(PR_REVIEW_RUNS.generalOneHour.roles.general.usd > PR_REVIEW_RUNS.tuned.roles.general.usd);
  assert.ok(PR_REVIEW_RUNS.batchFiveMinReview.roles.batch.usd < PR_REVIEW_RUNS.tuned.roles.batch.usd);
  assert.ok(PR_REVIEW_RUNS.crossProviderReview.total < PR_REVIEW_RUNS.tuned.total);
  for (const role of ROLE_KEYS) {
    const base = PR_REVIEW_RUNS.tuned.roles[role];
    const variant = PR_REVIEW_RUNS.crossProviderReview.roles[role];
    assert.deepEqual(
      [variant.turns, variant.inputTokens, variant.outputTokens],
      [base.turns, base.inputTokens, base.outputTokens],
    );
  }
});

test('policy YAML for tuned roles serializes validated catalog targets', () => {
  const yaml = ROLE_YAML.batch;
  for (const line of ['profile: anthropic-sonnet-5.6', 'tier: batch', 'cache_write: 1h', 'max_frozen_wait_seconds: 7200', 'task_boundary_only: true']) {
    assert.ok(yaml.includes(line), `review YAML contains ${line}`);
  }
  for (const target of [MODEL_ONLY_TARGETS.main, EXPLORE_ONE_HOUR_TARGETS.explore, GENERAL_ONE_HOUR_TARGETS.general, BATCH_FIVE_MIN_REVIEW_TARGETS.batch]) {
    const validated = validateRoutingPolicy(policyFor(target));
    assert.equal(policyYamlForTarget(validated.primary).includes(`profile: ${target.profile}`), true);
  }
  assert.throws(() => policyYamlForTarget({ profile: 'missing-profile', tier: 'batch' }), RoutingPolicyError);
});


test('TTL cases reconcile role bills, signed deltas, chosen writes, and mixed totals', () => {
  const tuned = PR_REVIEW_RUNS.tuned;
  for (const role of ROLE_KEYS) {
    const roleCase = TTL_CASES.roles[role];
    const five = ttlRun({ ...TUNED_TTL_STATE, [role]: '5m' }).roles[role].usd;
    const one = ttlRun({ ...TUNED_TTL_STATE, [role]: '1h' }).roles[role].usd;
    closeTo(roleCase.fiveMinUsd, five);
    closeTo(roleCase.oneHourUsd, one);
    closeTo(roleCase.oneHourDeltaUsd, one - five);
    closeTo(roleCase.oneHourDeltaShare, (one - five) / five);
    assert.equal(roleCase.chosen, TUNED_TARGETS[role].cache_write);
    closeTo(roleCase.chosenBillUsd, tuned.roles[role].usd);
    assert.equal(roleCase.chosenBillUsd, roleCase.chosen === '1h' ? roleCase.oneHourUsd : roleCase.fiveMinUsd);
  }
  assert.equal(TTL_CASES.roles.main.oneHourDeltaUsd.toFixed(4), '-1.1185');
  assert.equal(TTL_CASES.roles.explore.oneHourDeltaUsd.toFixed(4), '0.0471');
  assert.equal(TTL_CASES.roles.general.oneHourDeltaUsd.toFixed(4), '0.7488');
  assert.equal(TTL_CASES.roles.batch.oneHourDeltaUsd.toFixed(4), '0.1200');
  closeTo(TTL_CASES.roles.main.oneHourDeltaShare, -(LEVER_RATIOS.pausedMainSavingShare));
  closeTo(LEVER_RATIOS.pausedMainSavingUsd, -TTL_CASES.roles.main.oneHourDeltaUsd);
  closeTo(LEVER_RATIOS.apiTtlBridgeDeltaUsd, TTL_CASES.roles.main.oneHourDeltaUsd);
  closeTo(PR_REVIEW_RUNS.modelOnlySub.total - PR_REVIEW_RUNS.modelOnlyApi.total, TTL_CASES.roles.main.oneHourDeltaUsd);
  closeTo(PAUSED_MAIN_FIVE_MIN.usd, TTL_CASES.roles.main.fiveMinUsd);
  closeTo(PAUSED_MAIN_ONE_HOUR.usd, TTL_CASES.roles.main.oneHourUsd);
});

test('TTL pause regimes, review insurance, and all-5m/all-1h totals keep their signs', () => {
  assert.ok(TTL_CASES.mainPauses.human.oneHourDeltaUsd < 0);
  assert.ok(TTL_CASES.mainPauses.tight.oneHourDeltaUsd > 0);
  assert.equal(TTL_CASES.mainPauses.human.chosen, '1h');
  assert.equal(TTL_CASES.mainPauses.tight.chosen, '5m');
  closeTo(TTL_CASES.mainPauses.human.fiveMinUsd, TTL_CASES.roles.main.fiveMinUsd);
  closeTo(TTL_CASES.mainPauses.human.oneHourUsd, TTL_CASES.roles.main.oneHourUsd);
  closeTo(TTL_CASES.mainPauses.tight.fiveMinUsd, CLAUDE_CODE_SCENARIO.tightMain.fiveMinuteUsd);
  closeTo(TTL_CASES.mainPauses.tight.oneHourUsd, CLAUDE_CODE_SCENARIO.tightMain.oneHourUsd);
  assert.ok(TTL_CASES.reviewInsurance.premiumUsd > 0);
  closeTo(TTL_CASES.reviewInsurance.premiumUsd, TTL_CASES.roles.batch.oneHourDeltaUsd);
  closeTo(TTL_CASES.reviewInsurance.roleShare, TTL_CASES.roles.batch.oneHourDeltaShare);
  closeTo(TTL_CASES.reviewInsurance.sessionShare, TTL_CASES.reviewInsurance.premiumUsd / PR_REVIEW_RUNS.tuned.total);
  assert.ok(TTL_CASES.allFiveMin.total > PR_REVIEW_RUNS.tuned.total);
  assert.ok(TTL_CASES.allOneHour.total > PR_REVIEW_RUNS.tuned.total);
  closeTo(TTL_CASES.allFiveMin.total, ttlRun(ALL_FIVE_MIN_TTL_STATE).total);
  closeTo(TTL_CASES.allOneHour.total, ttlRun(ALL_ONE_HOUR_TTL_STATE).total);
  closeTo(TTL_CASES.allFiveMin.deltaVsTuned, TTL_CASES.allFiveMin.total - PR_REVIEW_RUNS.tuned.total);
  closeTo(TTL_CASES.allOneHour.deltaVsTuned, TTL_CASES.allOneHour.total - PR_REVIEW_RUNS.tuned.total);
  assert.equal(TTL_CASES.allFiveMin.changeVsTuned.toFixed(4), '0.1287');
  assert.equal(TTL_CASES.allOneHour.changeVsTuned.toFixed(4), '0.1026');
  const sumFive = ROLE_KEYS.reduce((acc, role) => acc + TTL_CASES.roles[role].fiveMinUsd, 0);
  const sumOne = ROLE_KEYS.reduce((acc, role) => acc + TTL_CASES.roles[role].oneHourUsd, 0);
  closeTo(sumFive, TTL_CASES.allFiveMin.total);
  closeTo(sumOne, TTL_CASES.allOneHour.total);
});

test('every role TTL state bills independently, validates, and matches the shared target sets', () => {
  assert.equal(ALL_TTL_STATES.length, 16);
  assert.equal(new Set(ALL_TTL_STATES.map(state => JSON.stringify(state))).size, 16);
  for (const state of ALL_TTL_STATES) {
    const targets = ttlTargets(state);
    validateTargets(targets);
    const run = ttlRun(state);
    for (const role of ROLE_KEYS) {
      assert.equal(targets[role].cache_write, state[role]);
      const expected = state[role] === '1h' ? TTL_CASES.roles[role].oneHourUsd : TTL_CASES.roles[role].fiveMinUsd;
      closeTo(run.roles[role].usd, expected);
    }
    closeTo(run.total, ROLE_KEYS.reduce((acc, role) => acc + run.roles[role].usd, 0));
  }
  assert.equal(roleTtlSeconds('main', '5m'), 300);
  assert.equal(roleTtlSeconds('main', '1h'), 3600);
  closeTo(ttlRun({ ...TUNED_TTL_STATE, explore: '1h' }).total, PR_REVIEW_RUNS.exploreOneHour.total);
  closeTo(ttlRun({ ...TUNED_TTL_STATE, general: '1h' }).total, PR_REVIEW_RUNS.generalOneHour.total);
  closeTo(ttlRun({ ...TUNED_TTL_STATE, batch: '5m' }).total, PR_REVIEW_RUNS.batchFiveMinReview.total);
  assert.deepEqual(ALL_FIVE_MIN_TARGETS, ttlTargets(ALL_FIVE_MIN_TTL_STATE));
  assert.deepEqual(ALL_ONE_HOUR_TARGETS, ttlTargets(ALL_ONE_HOUR_TTL_STATE));
});
