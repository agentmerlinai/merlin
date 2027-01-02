import {
  CATALOG_DATE,
  priceFor,
  profileById,
  tierById,
  type CacheWrite,
  type Price,
  type ProviderProfile,
  type Route,
  type Tier,
} from '../../data/batch-catalog.ts';
import {
  OPENAI_ULTRAFAST_POST_PROMO_MULTIPLIER,
  scalePrice,
} from '../../data/batch-catalog-shared.ts';
import {
  ESTIMATION_DEFAULTS,
  priceTurn,
  switchCostUsd,
  type EstimationInputs,
} from '../../data/batch-estimation.ts';
import type { Step } from '../../data/batch-workloads.ts';
import type { PolicyTarget } from '../../data/routing-policy.ts';

export type PolicyScenarioInputs = {
  presetId: string;
  profileId: string; tier: Route; cacheWriteId: string;
  baselineProfileId: string; baselineTier: Route; baselineCacheWriteId: string;
  prefixTokens: number; freshInputTokens: number; outputTokens: number;
  queueWaitSeconds: number | null;
  pricingDate: string;
  attemptsPerPass: number;
};

export type ScenarioBill = {
  profile: ProviderProfile; tier: Tier; write: CacheWrite | undefined; price: Price;
  cacheHit: boolean; cacheSurvivesQueue: boolean;
  tokenBillUsd: number;
  /** OpenRouter payment fee on face token spend; other profiles pay zero. */
  feeUsd: number;
  /** Local suspend/restore, disk write and wait storage for a deferred attempt. */
  snapshotUsd: number;
  /** Every priceTurn face bucket: tokens, storage, fee, snapshot and holding. */
  totalFaceUsd: number;
  providerWaitSeconds: number;
  ordinaryUsd: number; cacheReadUsd: number; cacheWriteUsd: number; outputUsd: number;
};

export type PolicyScenarioResult = {
  inputs: PolicyScenarioInputs; policyBill: ScenarioBill; baselineBill: ScenarioBill;
  savingVsBaselinePct: number; coldPrefixSwitchUsd: number;
  warmUnitRatio: number; coldUnitRatio: number; breakEvenAttempts: number;
  resolvedModelId: string; endpoint: string;
};

type ScenarioTarget = Pick<PolicyScenarioInputs, 'profileId' | 'tier' | 'cacheWriteId'>;
type PresetTarget = ScenarioTarget & Pick<PolicyScenarioInputs,
  'baselineProfileId' | 'baselineTier' | 'baselineCacheWriteId'>;
type PolicyPreset = {
  id: string;
  label: string;
  story: 'model-overkill' | 'model-underpowered' | 'provider-upstream' | 'tier-ttl';
  inputs: PolicyScenarioInputs;
};

const TOKEN_MIX = { prefixTokens: 100_000, freshInputTokens: 2_000, outputTokens: 4_000 } as const;
const targetPair = (
  profileId: string, tier: Route, cacheWriteId: string,
  baselineProfileId = profileId, baselineTier = tier, baselineCacheWriteId = cacheWriteId,
): PresetTarget => ({
  profileId, tier, cacheWriteId, baselineProfileId, baselineTier, baselineCacheWriteId,
});
const presetInputs = (id: string, target: PresetTarget, queueWaitSeconds: number | null = 0): PolicyScenarioInputs => ({
  presetId: id, ...target, ...TOKEN_MIX, queueWaitSeconds, pricingDate: CATALOG_DATE, attemptsPerPass: 1,
});

export const POLICY_PRESETS: readonly PolicyPreset[] = [
  {
    id: 'model-overkill', label: 'Model overkill', story: 'model-overkill',
    inputs: presetInputs('model-overkill', targetPair(
      'anthropic-haiku-5.5', 'live', '5m', 'anthropic-fable-5.2', 'live', '5m',
    )),
  },
  {
    id: 'model-underpowered', label: 'Model underpowered', story: 'model-underpowered',
    inputs: presetInputs('model-underpowered', targetPair(
      'openai-gpt-6-luna', 'live', '30m', 'openai-gpt-6.2-sol', 'live', '30m',
    )),
  },
  {
    id: 'provider-upstream', label: 'Provider upstream', story: 'provider-upstream',
    inputs: presetInputs('provider-upstream', targetPair(
      'openrouter-deepseek-v4.1-flash-1214', 'priority', 'implicit',
      'openrouter-deepseek-v4.1-flash-1214', 'live', 'implicit',
    )),
  },
  {
    id: 'tier-ttl', label: 'Tier and cache TTL', story: 'tier-ttl',
    inputs: presetInputs('tier-ttl', targetPair(
      'anthropic-sonnet-5.6', 'batch', '5m', 'anthropic-sonnet-5.6', 'live', '5m',
    ), 1_800),
  },
];

const assertNonNegative = (name: string, value: number): void => {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be finite and >= 0`);
};
const validateInputs = (inputs: PolicyScenarioInputs): void => {
  for (const key of ['prefixTokens', 'freshInputTokens', 'outputTokens'] as const) {
    assertNonNegative(key, inputs[key]);
  }
  assertNonNegative('total input tokens', inputs.prefixTokens + inputs.freshInputTokens);
  if (!Number.isFinite(inputs.attemptsPerPass) || inputs.attemptsPerPass <= 0) {
    throw new Error('attemptsPerPass must be finite and > 0');
  }
  if (inputs.queueWaitSeconds !== null) assertNonNegative('queueWaitSeconds', inputs.queueWaitSeconds);
  if (!inputs.pricingDate) throw new Error('pricingDate is required');
};

const effectiveWrite = (tier: Tier, writeId: string | undefined, pricingDate: string): CacheWrite | undefined => {
  const write = writeId === undefined
    ? tier.cache.writes[0]
    : tier.cache.writes.find((candidate) => candidate.id === writeId);
  if (writeId !== undefined && !write) throw new Error(`Cache write '${writeId}' not found on ${tier.id}`);
  if (!write) return undefined;
  const future = tier.cache.futureWrite;
  return future && write.id === 'implicit' && pricingDate >= future.effectiveDate
    ? { ...write, multiplier: future.multiplier, ttlSeconds: future.ttlSeconds ?? write.ttlSeconds }
    : write;
};

/* Interactive tiers serve immediately; only deferred tiers spend the stated
   queue wait. Thus a Live baseline stays warm when a Batch policy waits. */
const effectiveWait = (tier: Tier, override: number | null): number =>
  tier.freezeWhileWaiting ? (override ?? tier.typicalWaitSeconds) : 0;

/* TTL starts at the previous write. Equality is a boundary miss: an entry is
   usable only while the wait is strictly shorter than its effective TTL. */
const survivesQueue = (tier: Tier, write: CacheWrite | undefined, wait: number): boolean =>
  wait < (write?.ttlSeconds ?? tier.cache.retentionSeconds ?? 0);

const scenarioStep = (inputs: PolicyScenarioInputs, hit: boolean): Step => {
  const total = inputs.prefixTokens + inputs.freshInputTokens;
  const prefixShare = total > 0 ? inputs.prefixTokens / total : 0;
  return {
    id: 'policy-scenario', workload: 'triage', label: 'Policy scenario',
    inputTokens: total, outputTokens: inputs.outputTokens, toolSeconds: 0,
    liveCache: hit ? prefixShare : 0, batchCache: hit ? prefixShare : 0,
    newTokenShare: hit ? 0 : prefixShare,
  };
};

/* Zero off-peak share keeps face token buckets at pinned list rates, so they
   reconcile to priceFor. Payment fees and local snapshots remain separate. */
const estimationInputs = (
  inputs: PolicyScenarioInputs, profile: ProviderProfile, tier: Tier,
  write: CacheWrite | undefined, wait: number,
): EstimationInputs => ({
  ...ESTIMATION_DEFAULTS,
  mode: tier.id,
  profileId: profile.id,
  cacheMode: 'measured',
  cacheWriteIds: write ? { [tier.id]: write.id } : {},
  pricingDate: inputs.pricingDate,
  tierWaitSeconds: { [tier.id]: wait },
  retryCount: 0,
  expiryRate: 0,
  offPeakShare: 0,
  writeShare: null,
  survival: null,
  batchCacheScale: 1,
});

type Face = ReturnType<typeof priceTurn>['face'];
const faceFields = (face: Face, totalFaceUsd: number) => ({
  tokenBillUsd: face.ordinary + face.cacheRead + face.cacheWrite + face.output,
  feeUsd: face.fee,
  snapshotUsd: face.snapshot,
  totalFaceUsd,
  ordinaryUsd: face.ordinary,
  cacheReadUsd: face.cacheRead,
  cacheWriteUsd: face.cacheWrite,
  outputUsd: face.output,
});

const billFor = (
  inputs: PolicyScenarioInputs, profileId: string, tierId: Route, writeId: string | undefined,
): ScenarioBill => {
  const profile = profileById(profileId);
  const tier = tierById(profile, tierId);
  const write = effectiveWrite(tier, writeId, inputs.pricingDate);
  const wait = effectiveWait(tier, inputs.queueWaitSeconds);
  const cacheHit = survivesQueue(tier, write, wait);
  const estimate = estimationInputs(inputs, profile, tier, write, wait);
  const priced = priceTurn(profile, tierId, scenarioStep(inputs, cacheHit), estimate);
  return {
    profile, tier, write, cacheHit, cacheSurvivesQueue: cacheHit,
    price: priceFor(profile, tierId, inputs.prefixTokens + inputs.freshInputTokens),
    providerWaitSeconds: wait,
    ...faceFields(priced.face, priced.faceCost),
  };
};

const writeRate = (price: Price, write: CacheWrite | undefined): number =>
  write ? price.input * write.multiplier : price.cacheWrite;
const unitCosts = (inputs: PolicyScenarioInputs, target: ScenarioTarget) => {
  const profile = profileById(target.profileId);
  const tier = tierById(profile, target.tier);
  const price = priceFor(profile, target.tier, inputs.prefixTokens + inputs.freshInputTokens);
  const write = effectiveWrite(tier, target.cacheWriteId, inputs.pricingDate);
  const freshAndOutput = inputs.freshInputTokens * price.input + inputs.outputTokens * price.output;
  return {
    warm: (inputs.prefixTokens * price.cacheRead + freshAndOutput) / 1_000_000,
    cold: (inputs.prefixTokens * writeRate(price, write) + freshAndOutput) / 1_000_000,
  };
};

const divide = (numerator: number, denominator: number, label: string): number => {
  if (denominator === 0) throw new Error(`${label} must be greater than zero`);
  return numerator / denominator;
};
const policyTarget = (inputs: PolicyScenarioInputs): ScenarioTarget => ({
  profileId: inputs.profileId, tier: inputs.tier, cacheWriteId: inputs.cacheWriteId,
});
const baselineTarget = (inputs: PolicyScenarioInputs): ScenarioTarget => ({
  profileId: inputs.baselineProfileId, tier: inputs.baselineTier, cacheWriteId: inputs.baselineCacheWriteId,
});
const ratioFields = (inputs: PolicyScenarioInputs) => {
  const policy = unitCosts(inputs, policyTarget(inputs));
  const baseline = unitCosts(inputs, baselineTarget(inputs));
  const warmUnitRatio = divide(baseline.warm, policy.warm, 'Policy warm unit cost');
  return {
    warmUnitRatio,
    coldUnitRatio: divide(baseline.cold, policy.cold, 'Policy cold unit cost'),
    breakEvenAttempts: warmUnitRatio,
  };
};

export function runPolicyScenario(inputs: PolicyScenarioInputs): PolicyScenarioResult {
  validateInputs(inputs);
  const policyBill = billFor(inputs, inputs.profileId, inputs.tier, inputs.cacheWriteId);
  const baselineBill = billFor(inputs, inputs.baselineProfileId, inputs.baselineTier, inputs.baselineCacheWriteId);
  const baselineProfile = profileById(inputs.baselineProfileId);
  const coldPrefixSwitchUsd = baselineProfile.id === policyBill.profile.id
    ? 0 : switchCostUsd(baselineProfile, policyBill.profile, inputs.prefixTokens);
  return {
    inputs, policyBill, baselineBill, coldPrefixSwitchUsd, ...ratioFields(inputs),
    savingVsBaselinePct: (1 - divide(policyBill.tokenBillUsd, baselineBill.tokenBillUsd, 'Baseline token bill')) * 100,
    resolvedModelId: policyBill.profile.modelId,
    endpoint: policyBill.tier.endpoint,
  };
}

const targetKey = (bill: ScenarioBill): string =>
  `${bill.profile.id}\0${bill.tier.id}\0${bill.write?.id ?? ''}`;
const billForTarget = (inputs: PolicyScenarioInputs, target: PolicyTarget): ScenarioBill =>
  billFor(inputs, target.profile, target.tier, target.cache_write);

export function comparePolicyTargets(
  inputs: PolicyScenarioInputs, extraTargets: readonly PolicyTarget[],
): ScenarioBill[] {
  validateInputs(inputs);
  const first: PolicyTarget = {
    profile: inputs.profileId, tier: inputs.tier, cache_write: inputs.cacheWriteId,
  };
  const bills = [first, ...extraTargets].map((target) => billForTarget(inputs, target));
  const seen = new Set<string>();
  return bills.filter((bill) => {
    const key = targetKey(bill);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function postPromoUltrafastPrice(profile: ProviderProfile, inputTokens: number): Price {
  assertNonNegative('inputTokens', inputTokens);
  return scalePrice(priceFor(profile, 'live', inputTokens), OPENAI_ULTRAFAST_POST_PROMO_MULTIPLIER);
}
