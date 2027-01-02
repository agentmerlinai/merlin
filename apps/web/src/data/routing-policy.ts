/* Operator-declared routing policy. Pure and browser-safe: no clocks, no randomness, no Node imports. */
import {
  PROVIDER_PROFILES, priceFor, profileById, tierById,
  type CacheWrite, type Price, type ProviderProfile, type Route, type Tier,
} from './batch-catalog.ts';
import { switchCostUsd } from './batch-estimation.ts';

const TRIGGERS = ['rate_limit', 'provider_5xx', 'timeout'] as const;
export type PolicyTarget = { profile: string; tier: Route; cache_write?: string };
export type FallbackTrigger = typeof TRIGGERS[number];
export type WeightedTarget = PolicyTarget & { weight: number };
export type RoutingPolicy = {
  version: 1;
  primary: PolicyTarget;
  split?: readonly WeightedTarget[];
  fallbacks: readonly PolicyTarget[];
  on: readonly FallbackTrigger[];
  timeout_seconds: number;
  max_frozen_wait_seconds: number;
  task_boundary_only: boolean;
};
export type PolicyRequestContext = {
  pricingDate: string;
  slot: number;
  frozenWaitSeconds: number;
  taskBoundary: boolean;
  inputTokens: number;
  trigger?: FallbackTrigger;
  activeProfileId?: string;
  cachedPrefixTokens?: number;
};
export type ResolvedRoute = {
  target: PolicyTarget;
  profile: ProviderProfile;
  tier: Tier;
  write?: CacheWrite;
  modelId: string;
  price: Price;
  endpoint: string;
  waitSeconds: number;
  switchCostUsd: number;
  reasons: readonly string[];
};

export class RoutingPolicyError extends Error {
  readonly issues: readonly string[];
  constructor(issues: readonly string[]) {
    super(`Routing policy error: ${issues.join('; ')}`);
    this.name = 'RoutingPolicyError';
    this.issues = issues;
  }
}

export const DEFAULT_OPERATOR_POLICY: RoutingPolicy = {
  version: 1,
  primary: { profile: 'anthropic-haiku-5.5', tier: 'live', cache_write: '1h' },
  fallbacks: [{ profile: 'openai-gpt-6-luna', tier: 'live', cache_write: '30m' }],
  on: ['rate_limit', 'provider_5xx', 'timeout'],
  timeout_seconds: 30,
  max_frozen_wait_seconds: 7200,
  task_boundary_only: true,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const targetLines = (target: PolicyTarget, indent: string): string[] => [
  `${indent}profile: ${target.profile}`,
  `${indent}tier: ${target.tier}`,
  ...(target.cache_write === undefined ? [] : [`${indent}cache_write: ${target.cache_write}`]),
];

const listItemLines = (target: PolicyTarget, extra: readonly string[] = []): string[] => {
  const lines = targetLines(target, '    ');
  return [`  - ${lines[0].trimStart()}`, ...lines.slice(1), ...extra];
};

/* Keep the YAML text generated from the object so the two never drift apart. */
export const serializePolicy = (policy: RoutingPolicy): string => [
  `version: ${policy.version}`,
  'primary:',
  ...targetLines(policy.primary, '  '),
  ...(policy.split === undefined ? [] : [
    'split:',
    ...policy.split.flatMap(({ weight, ...target }) =>
      listItemLines(target, [`    weight: ${weight}`])),
  ]),
  'fallbacks:',
  ...policy.fallbacks.flatMap((target) => listItemLines(target)),
  'on:',
  ...policy.on.map((trigger) => `  - ${trigger}`),
  `timeout_seconds: ${policy.timeout_seconds}`,
  `max_frozen_wait_seconds: ${policy.max_frozen_wait_seconds}`,
  `task_boundary_only: ${policy.task_boundary_only}`,
].join('\n');

export const DEFAULT_POLICY_YAML = serializePolicy(DEFAULT_OPERATOR_POLICY);

export type PolicyYamlOptions = {
  maxFrozenWaitSeconds?: number;
  on?: readonly FallbackTrigger[];
  fallbacks?: readonly PolicyTarget[];
};

/* Defaults mirror the scenario's single-target budgets: 60s request timeout,
   7,200s frozen-wait budget, rate_limit trigger, task-boundary cross-profile gate. */
export const policyYamlForTarget = (target: PolicyTarget, options: PolicyYamlOptions = {}): string =>
  serializePolicy(validateRoutingPolicy({
    version: 1,
    primary: target,
    fallbacks: options.fallbacks ?? [],
    on: options.on ?? ['rate_limit'],
    timeout_seconds: 60,
    max_frozen_wait_seconds: options.maxFrozenWaitSeconds ?? 7_200,
    task_boundary_only: true,
  }));

const findTier = (profile: ProviderProfile | undefined, tier: unknown): Tier | undefined =>
  typeof tier === 'string' ? profile?.tiers.find((candidate) => candidate.id === tier) : undefined;

const targetIssues = (target: unknown, path: string): string[] => {
  if (!isRecord(target)) return [path];
  const issues: string[] = [];
  const profile = typeof target.profile === 'string'
    ? PROVIDER_PROFILES.find((candidate) => candidate.id === target.profile) : undefined;
  if (!profile) issues.push(`${path}.profile`);
  const tier = findTier(profile, target.tier);
  if (profile !== undefined && tier === undefined) issues.push(`${path}.tier`);
  else if (profile === undefined && typeof target.tier !== 'string') issues.push(`${path}.tier`);
  const write = target.cache_write;
  if (write !== undefined) {
    const writeValid = typeof write === 'string' && write.trim().length > 0;
    if (!writeValid) issues.push(`${path}.cache_write`);
    else if (tier !== undefined && !tier.cache.writes.some((candidate) => candidate.id === write)) {
      issues.push(`${path}.cache_write`);
    }
  }
  return issues;
};

const splitIssues = (split: unknown): string[] => {
  if (split === undefined) return [];
  if (!Array.isArray(split) || split.length === 0) return ['split'];
  const issues = split.flatMap((entry, index) => {
    const weight = isRecord(entry) ? entry.weight : undefined;
    const weightValid = typeof weight === 'number' && Number.isFinite(weight) && weight > 0;
    return [...targetIssues(entry, `split[${index}]`), ...(weightValid ? [] : [`split[${index}].weight`])];
  });
  const total = split.reduce((sum: number, entry) =>
    sum + (isRecord(entry) && typeof entry.weight === 'number' && Number.isFinite(entry.weight) ? entry.weight : 0), 0);
  return Math.abs(total - 100) < 1e-6 ? issues : [...issues, 'split'];
};

const fallbacksIssues = (fallbacks: unknown): string[] => {
  if (!Array.isArray(fallbacks)) return ['fallbacks'];
  return fallbacks.flatMap((entry, index) => targetIssues(entry, `fallbacks[${index}]`));
};

const onIssues = (on: unknown): string[] => {
  if (!Array.isArray(on)) return ['on'];
  return on.flatMap((trigger, index) =>
    typeof trigger === 'string' && (TRIGGERS as readonly string[]).includes(trigger) ? [] : [`on[${index}]`]);
};

const rangeIssue = (value: unknown, path: string, allowZero: boolean): string[] => {
  const valid = typeof value === 'number' && Number.isFinite(value) &&
    (allowZero ? value >= 0 : value > 0);
  return valid ? [] : [path];
};

const policyIssues = (input: Record<string, unknown>): string[] => [
  ...(input.version === 1 ? [] : ['version']),
  ...targetIssues(input.primary, 'primary'),
  ...splitIssues(input.split),
  ...fallbacksIssues(input.fallbacks),
  ...onIssues(input.on),
  ...rangeIssue(input.timeout_seconds, 'timeout_seconds', false),
  ...rangeIssue(input.max_frozen_wait_seconds, 'max_frozen_wait_seconds', true),
  ...(typeof input.task_boundary_only === 'boolean' ? [] : ['task_boundary_only']),
];

export function validateRoutingPolicy(input: unknown): RoutingPolicy {
  if (!isRecord(input)) throw new RoutingPolicyError(['policy']);
  const issues = policyIssues(input);
  if (issues.length > 0) throw new RoutingPolicyError(issues);
  return input as unknown as RoutingPolicy;
}

const assertSlot = (slot: number): void => {
  if (!Number.isInteger(slot) || slot < 0 || slot > 99) throw new RoutingPolicyError(['slot']);
};

const eligibilityReason = (
  target: PolicyTarget, policy: RoutingPolicy, request: PolicyRequestContext,
): string | null => {
  const profile = profileById(target.profile);
  const tier = tierById(profile, target.tier);
  if (tier.freezeWhileWaiting) {
    const overBudget = policy.max_frozen_wait_seconds <= 0
      || request.frozenWaitSeconds + tier.typicalWaitSeconds > policy.max_frozen_wait_seconds;
    if (overBudget) return `${target.profile}/${target.tier}: deferred wait exceeds max_frozen_wait_seconds`;
  }
  const activeProfileId = request.activeProfileId ?? policy.primary.profile;
  if (policy.task_boundary_only && profile.id !== activeProfileId && !request.taskBoundary) {
    return `${target.profile}/${target.tier}: cross-profile switch requires a task boundary`;
  }
  return null;
};

const writeFor = (tier: Tier, cacheWrite: string | undefined): CacheWrite | undefined => {
  if (cacheWrite === undefined) return tier.cache.writes[0];
  const write = tier.cache.writes.find((candidate) => candidate.id === cacheWrite);
  if (!write) throw new RoutingPolicyError([`${tier.id}: unknown cache_write ${cacheWrite}`]);
  return write;
};

const activeSwitchUsd = (request: PolicyRequestContext, profile: ProviderProfile): number => {
  const activeProfileId = request.activeProfileId;
  if (activeProfileId === undefined || activeProfileId === profile.id) return 0;
  return switchCostUsd(profileById(activeProfileId), profile, request.cachedPrefixTokens ?? 0);
};

const buildRoute = (
  target: PolicyTarget, request: PolicyRequestContext, reasons: readonly string[],
): ResolvedRoute => {
  const profile = profileById(target.profile);
  const tier = tierById(profile, target.tier);
  return {
    target, profile, tier, write: writeFor(tier, target.cache_write),
    modelId: profile.modelId,
    price: priceFor(profile, tier.id, request.inputTokens),
    endpoint: tier.endpoint,
    waitSeconds: tier.typicalWaitSeconds,
    switchCostUsd: activeSwitchUsd(request, profile),
    reasons,
  };
};

const weightedTarget = (split: readonly WeightedTarget[], slot: number): WeightedTarget => {
  let cumulative = 0;
  for (const entry of split) {
    cumulative += entry.weight;
    if (slot < cumulative) return entry;
  }
  throw new RoutingPolicyError(['slot']);
};

const resolvePrimary = (
  policy: RoutingPolicy, request: PolicyRequestContext, notes: readonly string[],
): ResolvedRoute => {
  const target = policy.primary;
  const skip = eligibilityReason(target, policy, request);
  if (skip !== null) throw new RoutingPolicyError([skip]);
  return buildRoute(target, request, [...notes, `primary target ${target.profile}/${target.tier}`]);
};

const resolveWeighted = (
  policy: RoutingPolicy, split: readonly WeightedTarget[], request: PolicyRequestContext,
  notes: readonly string[],
): ResolvedRoute => {
  const target = weightedTarget(split, request.slot);
  const skip = eligibilityReason(target, policy, request);
  if (skip !== null) throw new RoutingPolicyError([skip]);
  return buildRoute(target, request, [
    ...notes, `slot ${request.slot} selects ${target.profile}/${target.tier}`,
  ]);
};

const resolveFallbacks = (
  policy: RoutingPolicy, request: PolicyRequestContext, notes: readonly string[],
): ResolvedRoute => {
  const reasons = [...notes];
  for (const target of policy.fallbacks) {
    const skip = eligibilityReason(target, policy, request);
    if (skip !== null) { reasons.push(skip); continue; }
    reasons.push(`fallback ${target.profile}/${target.tier}`);
    return buildRoute(target, request, reasons);
  }
  throw new RoutingPolicyError([`fallbacks exhausted: ${reasons.join('; ')}`]);
};

export function resolveRoute(policy: RoutingPolicy, request: PolicyRequestContext): ResolvedRoute {
  assertSlot(request.slot);
  const valid = validateRoutingPolicy(policy);
  const { trigger } = request;
  if (trigger !== undefined && valid.on.includes(trigger)) {
    return resolveFallbacks(valid, request, [`trigger ${trigger} listed in policy.on`]);
  }
  const notes = trigger === undefined
    ? []
    : [`trigger ${trigger} is not listed in policy.on; using the declared route`];
  const split = valid.split;
  if (split !== undefined) return resolveWeighted(valid, split, request, notes);
  return resolvePrimary(valid, request, notes);
}
