/* External-contract tests for routing-policy.ts only (no policy-model/page imports). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_OPERATOR_POLICY, DEFAULT_POLICY_YAML, RoutingPolicyError,
  resolveRoute, validateRoutingPolicy,
  type PolicyRequestContext, type PolicyTarget, type RoutingPolicy,
} from '../../apps/web/src/data/routing-policy.ts';
import { priceFor, profileById, tierById, type Route } from '../../apps/web/src/data/batch-catalog.ts';
import { switchCostUsd as estimationSwitchCostUsd } from '../../apps/web/src/data/batch-estimation.ts';

const issueList = (input: unknown): readonly string[] => {
  try {
    validateRoutingPolicy(input);
  } catch (error) {
    assert.ok(error instanceof RoutingPolicyError, 'expected RoutingPolicyError');
    assert.equal(error.name, 'RoutingPolicyError');
    return error.issues;
  }
  assert.fail('validateRoutingPolicy accepted an invalid policy');
};

const routeError = (policy: RoutingPolicy, requestContext: PolicyRequestContext): RoutingPolicyError => {
  try {
    resolveRoute(policy, requestContext);
  } catch (error) {
    assert.ok(error instanceof RoutingPolicyError, 'expected RoutingPolicyError');
    assert.equal(error.name, 'RoutingPolicyError');
    return error;
  }
  assert.fail('resolveRoute accepted an infeasible request');
};

const request = (overrides: Partial<PolicyRequestContext> = {}): PolicyRequestContext => ({
  pricingDate: '2026-12-23', slot: 0, frozenWaitSeconds: 0, taskBoundary: false,
  inputTokens: 1_000, ...overrides,
});

const policyWith = (patch: Partial<RoutingPolicy>): RoutingPolicy => ({
  ...DEFAULT_OPERATOR_POLICY, ...patch,
});

const targetWith = (patch: Partial<PolicyTarget>): PolicyTarget => ({
  ...DEFAULT_OPERATOR_POLICY.primary, ...patch,
});

const twoWaySplit = (
  firstWeight: number, secondWeight: number, patch: Partial<RoutingPolicy> = {},
): RoutingPolicy => policyWith({
  ...patch,
  split: [
    { ...DEFAULT_OPERATOR_POLICY.primary, weight: firstWeight },
    { ...DEFAULT_OPERATOR_POLICY.fallbacks[0], weight: secondWeight },
  ],
});

test('accepts the default operator policy with the contract values', () => {
  const validated = validateRoutingPolicy(DEFAULT_OPERATOR_POLICY);
  assert.deepEqual(validated.primary, { profile: 'anthropic-haiku-5.5', tier: 'live', cache_write: '1h' });
  assert.deepEqual(validated.fallbacks, [
    { profile: 'openai-gpt-6-luna', tier: 'live', cache_write: '30m' },
  ]);
  assert.deepEqual(validated.on, ['rate_limit', 'provider_5xx', 'timeout']);
  assert.equal(validated.version, 1);
  assert.equal(validated.timeout_seconds, 30);
  assert.equal(validated.max_frozen_wait_seconds, 7200);
  assert.equal(validated.task_boundary_only, true);
  assert.equal(validated.split, undefined);
});

test('serializes DEFAULT_POLICY_YAML from the default policy', () => {
  const lines = DEFAULT_POLICY_YAML.split('\n');
  const expected = [
    'version: 1', 'primary:', '  profile: anthropic-haiku-5.5', '  tier: live', '  cache_write: 1h',
    'fallbacks:', '  - profile: openai-gpt-6-luna', '    tier: live', '    cache_write: 30m',
    'on:', '  - rate_limit', '  - provider_5xx', '  - timeout',
    'timeout_seconds: 30', 'max_frozen_wait_seconds: 7200', 'task_boundary_only: true',
  ];
  for (const line of expected) assert.ok(lines.includes(line), `missing YAML line: ${line}`);
  assert.equal(lines.includes('split:'), false);
});

test('rejects unknown profile, unoffered tier, and unknown cache_write paths', () => {
  const unknownProfile = issueList(policyWith({ primary: targetWith({ profile: 'no-such-profile' }) }));
  assert.ok(unknownProfile.includes('primary.profile'));
  const unoffered = issueList(policyWith({
    primary: { profile: 'deepseek-flash', tier: 'batch' as Route },
  }));
  assert.ok(unoffered.includes('primary.tier'));
  const unknownWrite = issueList(policyWith({ primary: targetWith({ cache_write: '99h' }) }));
  assert.ok(unknownWrite.includes('primary.cache_write'));
  const emptyWrite = issueList(policyWith({ primary: targetWith({ cache_write: '' }) }));
  assert.ok(emptyWrite.includes('primary.cache_write'));
});

test('rejects invalid triggers and numeric or boolean bounds', () => {
  const badTrigger = issueList(policyWith({
    on: ['rate_limit', 'meltdown'] as unknown as RoutingPolicy['on'],
  }));
  assert.ok(badTrigger.some((issue) => issue.startsWith('on')));
  const zeroTimeout = issueList(policyWith({ timeout_seconds: 0 }));
  assert.ok(zeroTimeout.includes('timeout_seconds'));
  const negativeBudget = issueList(policyWith({ max_frozen_wait_seconds: -1 }));
  assert.ok(negativeBudget.includes('max_frozen_wait_seconds'));
  const badBoundary = issueList({ ...DEFAULT_OPERATOR_POLICY, task_boundary_only: 'yes' });
  assert.ok(badBoundary.includes('task_boundary_only'));
});

test('rejects split weights that do not sum to 100 or an empty split', () => {
  assert.ok(issueList(twoWaySplit(90, 20)).includes('split'));
  assert.ok(issueList(policyWith({ split: [] })).includes('split'));
  const badWeight = issueList(twoWaySplit(0, 100));
  assert.ok(badWeight.includes('split[0].weight'));
  assert.equal(badWeight.includes('split'), false);
});

test('reports field-path issues for non-object and empty input without TypeErrors', () => {
  assert.deepEqual(issueList(null), ['policy']);
  const missing = issueList({});
  for (const path of ['version', 'primary', 'fallbacks', 'on', 'timeout_seconds',
    'max_frozen_wait_seconds', 'task_boundary_only']) {
    assert.ok(missing.includes(path), `missing issue: ${path}`);
  }
  const badFallback = issueList(policyWith({
    fallbacks: [{ profile: 'anthropic-haiku-5.5', tier: 'ultrafast' }],
  }));
  assert.ok(badFallback.includes('fallbacks[0].tier'));
});

test('selects weighted targets deterministically by slot bucket', () => {
  const split = twoWaySplit(90, 10, { task_boundary_only: false });
  assert.equal(resolveRoute(split, request({ slot: 89 })).target.profile, 'anthropic-haiku-5.5');
  assert.equal(resolveRoute(split, request({ slot: 90 })).target.profile, 'openai-gpt-6-luna');
  assert.equal(resolveRoute(split, request({ slot: 0 })).target.profile, 'anthropic-haiku-5.5');
  assert.equal(resolveRoute(split, request({ slot: 99 })).target.profile, 'openai-gpt-6-luna');
});

test('rejects out-of-range slots and never re-rolls an ineligible bucket', () => {
  const split = twoWaySplit(90, 10, { task_boundary_only: false });
  for (const slot of [-1, 100, 1.5]) {
    assert.deepEqual(routeError(split, request({ slot })).issues, ['slot']);
  }
  const batchSplit = policyWith({
    task_boundary_only: false, max_frozen_wait_seconds: 0,
    split: [
      { ...DEFAULT_OPERATOR_POLICY.primary, weight: 90 },
      { profile: 'anthropic-haiku-5.5', tier: 'batch', cache_write: '1h', weight: 10 },
    ],
  });
  assert.ok(routeError(batchSplit, request({ slot: 90 })).issues.some((issue) => issue.includes('deferred wait')));
  assert.equal(resolveRoute(batchSplit, request({ slot: 89 })).target.tier, 'live');
});

test('rejects deferred targets when the frozen wait budget cannot cover them', () => {
  const batchPolicy: RoutingPolicy = {
    ...DEFAULT_OPERATOR_POLICY,
    primary: { profile: 'anthropic-haiku-5.5', tier: 'batch', cache_write: '1h' },
    fallbacks: [],
  };
  const zeroBudget: RoutingPolicy = { ...batchPolicy, max_frozen_wait_seconds: 0 };
  assert.ok(routeError(zeroBudget, request()).issues.some((issue) => issue.includes('deferred wait')));
  const atBudget: RoutingPolicy = { ...batchPolicy, max_frozen_wait_seconds: 3600 };
  assert.ok(routeError(atBudget, request({ frozenWaitSeconds: 1 })).issues.some((issue) => issue.includes('deferred wait')));
  const ok = resolveRoute(atBudget, request({ frozenWaitSeconds: 0 }));
  assert.equal(ok.tier.id, 'batch');
  assert.equal(ok.waitSeconds, tierById(ok.profile, 'batch').typicalWaitSeconds);
  assert.deepEqual(ok.price, priceFor(ok.profile, 'batch', 1_000));
});

test('does not enter fallback mode when the trigger is not listed in on', () => {
  const policy = policyWith({ on: ['rate_limit'] });
  const route = resolveRoute(policy, request({ trigger: 'timeout', activeProfileId: 'anthropic-haiku-5.5' }));
  assert.deepEqual(route.target, DEFAULT_OPERATOR_POLICY.primary);
  assert.equal(route.profile.id, 'anthropic-haiku-5.5');
  assert.ok(route.reasons.some((reason) => reason.includes('not listed')));
});

test('task_boundary_only blocks cross-profile fallback mid-task and allows it at a boundary', () => {
  const mixed = policyWith({
    fallbacks: [DEFAULT_OPERATOR_POLICY.fallbacks[0], DEFAULT_OPERATOR_POLICY.primary],
  });
  const midTask = resolveRoute(mixed, request({
    trigger: 'rate_limit', taskBoundary: false, activeProfileId: 'anthropic-haiku-5.5',
  }));
  assert.equal(midTask.profile.id, 'anthropic-haiku-5.5');
  assert.ok(midTask.reasons.some((reason) => reason.includes('task boundary')));
  const boundary = resolveRoute(mixed, request({
    trigger: 'rate_limit', taskBoundary: true, activeProfileId: 'anthropic-haiku-5.5',
    cachedPrefixTokens: 10_000,
  }));
  assert.equal(boundary.profile.id, 'openai-gpt-6-luna');
  assert.ok(boundary.switchCostUsd > 0);
});

test('throws when every listed fallback is ineligible instead of returning Live', () => {
  const midTask = routeError(DEFAULT_OPERATOR_POLICY, request({
    trigger: 'rate_limit', taskBoundary: false, activeProfileId: 'anthropic-haiku-5.5',
  }));
  assert.ok(midTask.issues.some((issue) => issue.includes('task boundary')));
  assert.ok(midTask.issues.some((issue) => issue.includes('fallbacks exhausted')));
  const empty = routeError(policyWith({ fallbacks: [] }), request({ trigger: 'provider_5xx', taskBoundary: true }));
  assert.ok(empty.issues.some((issue) => issue.includes('fallbacks exhausted')));
});

test('resolves catalog price, write, modelId, endpoint, and waitSeconds', () => {
  const route = resolveRoute(DEFAULT_OPERATOR_POLICY, request({ inputTokens: 50_000 }));
  const profile = profileById('anthropic-haiku-5.5');
  const tier = tierById(profile, 'live');
  assert.equal(route.profile.id, 'anthropic-haiku-5.5');
  assert.equal(route.modelId, profile.modelId);
  assert.equal(route.endpoint, tier.endpoint);
  assert.equal(route.write?.id, '1h');
  assert.equal(route.waitSeconds, tier.typicalWaitSeconds);
  assert.deepEqual(route.price, priceFor(profile, 'live', 50_000));
  assert.equal(route.switchCostUsd, 0);
  assert.ok(route.reasons.length > 0);
});

test('omitted cache_write uses the first offered write', () => {
  const policy = policyWith({ primary: { profile: 'anthropic-haiku-5.5', tier: 'live' } });
  const route = resolveRoute(policy, request());
  const writes = tierById(profileById('anthropic-haiku-5.5'), 'live').cache.writes;
  assert.equal(route.write?.id, writes[0].id);
  assert.equal(route.write?.id, '5m');
});

test('Haiku 5.5 price band changes between 100,000 and 100,001 input tokens', () => {
  const profile = profileById('anthropic-haiku-5.5');
  const low = resolveRoute(DEFAULT_OPERATOR_POLICY, request({ inputTokens: 100_000 }));
  const high = resolveRoute(DEFAULT_OPERATOR_POLICY, request({ inputTokens: 100_001 }));
  assert.deepEqual(low.price, priceFor(profile, 'live', 100_000));
  assert.deepEqual(high.price, priceFor(profile, 'live', 100_001));
  assert.equal(low.price.input, 0.1);
  assert.equal(high.price.input, 0.5);
  assert.ok(high.price.input > low.price.input);
});

test('cross-profile switchCostUsd matches the batch-estimation export', () => {
  const route = resolveRoute(DEFAULT_OPERATOR_POLICY, request({
    trigger: 'rate_limit', taskBoundary: true, activeProfileId: 'anthropic-haiku-5.5',
    cachedPrefixTokens: 100_000, inputTokens: 1_000,
  }));
  assert.equal(route.profile.id, 'openai-gpt-6-luna');
  const expected = estimationSwitchCostUsd(
    profileById('anthropic-haiku-5.5'), profileById('openai-gpt-6-luna'), 100_000,
  );
  assert.equal(route.switchCostUsd, expected);
  assert.ok(expected > 0);
});

test('routing-policy source stays pure and browser-safe', () => {
  const source = readFileSync(
    new URL('../../apps/web/src/data/routing-policy.ts', import.meta.url), 'utf8',
  );
  assert.equal(/Math\.random|Date\.now|from 'node:/.test(source), false);
  const imports = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(new Set(imports), new Set(['./batch-catalog.ts', './batch-estimation.ts']));
});
