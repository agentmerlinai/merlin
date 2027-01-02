import test from 'node:test';
import assert from 'node:assert/strict';
import { priceFor, profileById, tierById } from '../../apps/web/src/data/batch-catalog.ts';
import { validateRoutingPolicy, type PolicyTarget, type RoutingPolicy } from '../../apps/web/src/data/routing-policy.ts';
import {
  API_KEY_TARGETS, CLAUDE_CODE_SCENARIO, COST_CUT_INPUT, EXPLORE_SHAPE, GENERAL_SHAPE,
  HAIKU_INPUT_BAND_MAX, HUMAN_GAPS_SEC, MAIN_GROWTH_TOKENS, MAIN_SHAPE, REVIEW_SHAPE,
  ROLE_KEYS, SONNET_EXPLORE_TARGETS, SUBSCRIPTION_TARGETS, TIGHT_GAPS_SEC, TUNED_TARGETS,
  reviewStaticReadShare, runMainLoop,
} from '../../apps/web/src/data/claude-code-scenario.ts';
import { CC_NO_FABLE_DEFAULT_URL, CC_TTL_DEFAULTS_URL } from '../../apps/web/src/data/claude-code-sources.ts';

const closeTo = (actual: number, expected: number, tolerance: number, label: string): void => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected}, got ${actual} (tol ${tolerance})`);
};

const writeMultiplier = (target: PolicyTarget): number => {
  const write = tierById(profileById(target.profile), target.tier).cache.writes.find(w => w.id === target.cache_write);
  assert.ok(write, `missing catalog write ${target.cache_write} for ${target.profile}`);
  return write.multiplier;
};

const signedPercent = (ratio: number): string =>
  ratio.toLocaleString('en-US', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1 });

const TARGET_SETS = { SUBSCRIPTION_TARGETS, API_KEY_TARGETS, TUNED_TARGETS, SONNET_EXPLORE_TARGETS };

test('claude-code scenario: every declared PolicyTarget passes RoutingPolicy validation', () => {
  for (const [setName, set] of Object.entries(TARGET_SETS)) {
    for (const key of ROLE_KEYS) {
      const policy: RoutingPolicy = {
        version: 1, primary: set[key], fallbacks: [], on: ['rate_limit'],
        timeout_seconds: 60, max_frozen_wait_seconds: 7_200, task_boundary_only: true,
      };
      assert.doesNotThrow(() => validateRoutingPolicy(policy), `${setName}.${key} must validate`);
    }
  }
});

test('claude-code scenario: subscription and API-key factory baselines differ only on main TTL', () => {
  assert.equal(SUBSCRIPTION_TARGETS.main.cache_write, '1h');
  assert.equal(API_KEY_TARGETS.main.cache_write, '5m');
  for (const key of ['explore', 'general', 'batch'] as const) {
    assert.equal(SUBSCRIPTION_TARGETS[key].cache_write, '5m');
    assert.deepEqual(SUBSCRIPTION_TARGETS[key], API_KEY_TARGETS[key]);
  }
  assert.equal(CC_TTL_DEFAULTS_URL, 'https://code.claude.com/docs/en/prompt-caching#which-ttl-each-request-gets');
  assert.ok(CC_NO_FABLE_DEFAULT_URL.startsWith('https://'));
});

test('claude-code scenario: totals reconcile with unrounded role parts and pin verified totals', () => {
  const s = CLAUDE_CODE_SCENARIO;
  for (const run of [s.subscriptionBaseline, s.apiKeyBaseline, s.tuned, s.sonnetExplore.run]) {
    const sum = ROLE_KEYS.reduce((acc, key) => acc + run.roles[key].usd, 0);
    assert.ok(Math.abs(sum - run.total) < 1e-9, `sum of role bills equals total: ${sum} vs ${run.total}`);
    closeTo(run.tokenBillUsd, run.total, 1e-9, 'tokenBillUsd');
    for (const key of ROLE_KEYS) {
      const b = run.roles[key];
      const parts = b.usdParts.ordinary + b.usdParts.cacheRead + b.usdParts.cacheWrite + b.usdParts.output;
      closeTo(b.usd, parts, 1e-9, `${key} token bill parts`);
      closeTo(b.tokenBillUsd, b.usd, 1e-9, `${key} tokenBillUsd`);
    }
  }
  closeTo(s.subscriptionBaseline.total, 17.9156, 1e-4, 'subscription total');
  closeTo(s.apiKeyBaseline.total, 19.0341, 1e-4, 'API-key total');
  closeTo(s.tuned.total, 7.7601, 1e-4, 'tuned total');
  closeTo(s.subscriptionBaseline.roles.main.usd, 3.937, 1e-4, 'subscription main');
  closeTo(s.subscriptionBaseline.roles.explore.usd, 4.7818, 1e-4, 'subscription explore');
  closeTo(s.subscriptionBaseline.roles.general.usd, 5.0688, 1e-4, 'subscription general');
  closeTo(s.subscriptionBaseline.roles.batch.usd, 4.128, 1e-4, 'subscription deferred');
  closeTo(s.apiKeyBaseline.roles.main.usd, 5.0555, 1e-4, 'API-key main');
  closeTo(s.tuned.roles.explore.usd, 0.1366, 1e-4, 'tuned explore');
  closeTo(s.tuned.roles.general.usd, 2.5344, 1e-4, 'tuned general');
  closeTo(s.tuned.roles.batch.usd, 1.152, 1e-4, 'tuned deferred');
});

test('claude-code scenario: simulated turn and token counts match the declared workload shape', () => {
  const expectedTurns = {
    main: MAIN_SHAPE.prompts * MAIN_SHAPE.stepsPerPrompt,
    explore: EXPLORE_SHAPE.instances * EXPLORE_SHAPE.turns,
    general: GENERAL_SHAPE.instances * GENERAL_SHAPE.turns,
    batch: REVIEW_SHAPE.waves * REVIEW_SHAPE.jobsPerWave,
  };
  for (const key of ROLE_KEYS) {
    assert.equal(CLAUDE_CODE_SCENARIO.tuned.roles[key].turns, expectedTurns[key], `${key} turns`);
    assert.equal(CLAUDE_CODE_SCENARIO.tuned.roles[key].inputTokens, CLAUDE_CODE_SCENARIO.subscriptionBaseline.roles[key].inputTokens);
    assert.equal(CLAUDE_CODE_SCENARIO.tuned.roles[key].outputTokens, CLAUDE_CODE_SCENARIO.subscriptionBaseline.roles[key].outputTokens);
  }
});

test('claude-code scenario: batch wave bill matches manual priceFor bucket arithmetic', () => {
  const target = TUNED_TARGETS.batch;
  const profile = profileById(target.profile);
  const price = priceFor(profile, target.tier, REVIEW_SHAPE.staticPrefixTokens + REVIEW_SHAPE.taskTokens);
  const writeRate = price.input * writeMultiplier(target);
  const coldJobs = REVIEW_SHAPE.waves;
  const warmJobs = REVIEW_SHAPE.waves * (REVIEW_SHAPE.jobsPerWave - 1);
  const expected = (
    coldJobs * REVIEW_SHAPE.staticPrefixTokens * writeRate
    + warmJobs * REVIEW_SHAPE.staticPrefixTokens * price.cacheRead
    + REVIEW_SHAPE.waves * REVIEW_SHAPE.jobsPerWave * (REVIEW_SHAPE.taskTokens * price.input + REVIEW_SHAPE.outputTokens * price.output)
  ) / 1e6;
  const actual = CLAUDE_CODE_SCENARIO.tuned.roles.batch;
  closeTo(actual.usd, expected, 1e-9, 'batch wave manual bill');
  closeTo(actual.tokenBillUsd, expected, 1e-9, 'batch tokenBillUsd');
  closeTo(reviewStaticReadShare(actual), (REVIEW_SHAPE.jobsPerWave - 1) / REVIEW_SHAPE.jobsPerWave, 1e-12, 'static read share');
  const livePrice = priceFor(profile, 'live', 48_000);
  closeTo(price.input, livePrice.input * 0.5, 1e-12, 'Batch 50% input discount');
  closeTo(price.cacheRead, livePrice.cacheRead * 0.5, 1e-12, 'Batch 50% cache read discount');
});

test('claude-code scenario: tuned main bill matches manual warm/cold priceFor bucket sum', () => {
  const target = TUNED_TARGETS.main;
  const profile = profileById(target.profile);
  const mult = writeMultiplier(target);
  let expected = 0;
  for (let i = 0; i < MAIN_SHAPE.prompts * MAIN_SHAPE.stepsPerPrompt; i++) {
    const inputTokens = MAIN_SHAPE.startPrompt + i * MAIN_GROWTH_TOKENS;
    const prefix = i === 0 ? 0 : inputTokens - MAIN_GROWTH_TOKENS;
    const p = priceFor(profile, target.tier, inputTokens);
    expected += (prefix * p.cacheRead + (inputTokens - prefix) * p.input * mult + MAIN_SHAPE.outputTokens * p.output) / 1e6;
  }
  closeTo(CLAUDE_CODE_SCENARIO.tuned.roles.main.usd, expected, 1e-9, 'main 1h warm/cold sum');
});

test('claude-code scenario: subagent peaks stay under the Haiku 100k 5x price cliff', () => {
  const haiku = profileById('anthropic-haiku-5.5');
  const bandMax = tierById(haiku, 'live').bands[0].maxInputTokens;
  assert.equal(HAIKU_INPUT_BAND_MAX, bandMax);
  assert.ok(bandMax !== null);
  assert.ok(CLAUDE_CODE_SCENARIO.tuned.roles.explore.maxInputTokens < bandMax);
  assert.ok(CLAUDE_CODE_SCENARIO.tuned.roles.general.maxInputTokens < bandMax);
  const shortInput = priceFor(haiku, 'live', bandMax).input;
  const longInput = priceFor(haiku, 'live', bandMax + 1).input;
  closeTo(longInput / shortInput, 5, 1e-12, 'Haiku long-input band jump');
});

test('claude-code scenario: savings exceed 50% and API-key savings exceed subscription savings', () => {
  const s = CLAUDE_CODE_SCENARIO;
  const subSaving = 1 - s.tuned.total / s.subscriptionBaseline.total;
  const apiSaving = 1 - s.tuned.total / s.apiKeyBaseline.total;
  assert.ok(subSaving > 0.5 && subSaving < 0.65, `subscription saving ${subSaving}`);
  assert.ok(apiSaving > subSaving && apiSaving > 0.5, `api saving ${apiSaving}`);
  assert.equal(signedPercent(s.subscriptionChangeRatio), '-56.7%');
  assert.equal(signedPercent(s.apiKeyChangeRatio), '-59.2%');
});

test('claude-code scenario: TTL optimum flips between paused and tight main loops', () => {
  const main1h = { ...TUNED_TARGETS.main, cache_write: '1h' };
  const main5m = { ...TUNED_TARGETS.main, cache_write: '5m' };
  const paused1h = runMainLoop(main1h, HUMAN_GAPS_SEC);
  const paused5m = runMainLoop(main5m, HUMAN_GAPS_SEC);
  assert.ok(paused1h.usd < paused5m.usd, `paused 1h (${paused1h.usd}) < 5m (${paused5m.usd})`);
  closeTo(paused1h.usd, CLAUDE_CODE_SCENARIO.tuned.roles.main.usd, 1e-12, 'paused 1h matches scenario main');

  const tight5m = runMainLoop(main5m, TIGHT_GAPS_SEC);
  const tight1h = runMainLoop(main1h, TIGHT_GAPS_SEC);
  assert.ok(tight5m.usd < tight1h.usd, `tight 5m (${tight5m.usd}) < 1h (${tight1h.usd})`);
  closeTo(CLAUDE_CODE_SCENARIO.tightMain.fiveMinuteUsd, tight5m.usd, 1e-12, 'tight 5m exported');
  closeTo(CLAUDE_CODE_SCENARIO.tightMain.oneHourUsd, tight1h.usd, 1e-12, 'tight 1h exported');
  closeTo(CLAUDE_CODE_SCENARIO.tightMain.fiveCheaperShare, 0.126, 1e-3, 'tight 5m advantage ~12.6%');
});

test('claude-code scenario: Sonnet-only Explore sensitivity still beats both baselines by >40%', () => {
  const s = CLAUDE_CODE_SCENARIO;
  closeTo(s.sonnetExplore.run.total, 10.0143, 1e-4, 'sonnet explore total');
  closeTo(s.sonnetExplore.run.roles.explore.usd, 2.3909, 1e-4, 'sonnet explore bucket');
  assert.ok(1 - s.sonnetExplore.run.total / s.subscriptionBaseline.total > 0.4);
  assert.ok(1 - s.sonnetExplore.run.total / s.apiKeyBaseline.total > 0.4);
  assert.ok(s.sonnetExplore.run.total > s.tuned.total);
});

test('claude-code scenario: homepage COST_CUT_INPUT carries unrounded totals and derived copy', () => {
  const s = CLAUDE_CODE_SCENARIO;
  assert.equal(COST_CUT_INPUT.baselineUsd, s.subscriptionBaseline.total);
  assert.equal(COST_CUT_INPUT.policyUsd, s.tuned.total);
  assert.equal(COST_CUT_INPUT.baselineUsd.toFixed(2), '17.92');
  assert.equal(COST_CUT_INPUT.policyUsd.toFixed(2), '7.76');
  assert.equal(signedPercent(COST_CUT_INPUT.policyUsd / COST_CUT_INPUT.baselineUsd - 1), '-56.7%');
  assert.ok(COST_CUT_INPUT.note.includes('59.2%'));
  assert.ok(COST_CUT_INPUT.note.includes('standard API rates'));
  assert.ok(!COST_CUT_INPUT.note.includes('not an invoice'), 'note explains the figure rather than disclaiming it');
  for (const text of [COST_CUT_INPUT.baselineLabel, COST_CUT_INPUT.policyLabel, COST_CUT_INPUT.note]) {
    assert.ok(text.trim().length > 0);
    for (const forbidden of ['orchestrator', 'work can wait', 'cheapest safe path', 'never switches', 'automatic routing policy']) {
      assert.ok(!text.toLowerCase().includes(forbidden), `home figure copy avoids "${forbidden}"`);
    }
  }
});
