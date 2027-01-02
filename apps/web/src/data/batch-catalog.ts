/* Public estimator contract. Facts are pinned to CATALOG_DATE; no runtime fetches or blended-rate pricing. */
import { DIRECT_PROFILES } from './batch-catalog-direct.ts';
import { OPENROUTER_PROFILES } from './batch-catalog-openrouter.ts';
import type { Price, ProviderProfile, Route, Tier } from './batch-catalog-shared.ts';

export {
  CATALOG_DATE, DEEPSEEK_OFF_PEAK_SHARE, OPENAI_ULTRAFAST_POST_PROMO_MULTIPLIER, OPENAI_ULTRAFAST_PROMO_MULTIPLIER, OPENROUTER_FEES,
} from './batch-catalog-shared.ts';
export type {
  Route, Price, CacheWrite, Cache, Tier, ProviderProfile,
} from './batch-catalog-shared.ts';

export const PROVIDER_PROFILES: readonly ProviderProfile[] = [
  ...DIRECT_PROFILES,
  ...OPENROUTER_PROFILES,
];

export function profileById(id: string): ProviderProfile {
  const profile = PROVIDER_PROFILES.find((candidate) => candidate.id === id);
  if (!profile) throw new Error(`Unknown batch provider profile: ${id}`);
  return profile;
}

export const DEFAULT_PROFILE = profileById('anthropic-sonnet-5.6');

export function tierById(profile: ProviderProfile, route: Route): Tier {
  const tier = profile.tiers.find((candidate) => candidate.id === route);
  if (!tier) throw new Error(`Route ${route} is not priced for ${profile.id}`);
  return tier;
}

export function priceFor(profile: ProviderProfile, route: Route, inputTokens = 0): Price {
  const { bands } = tierById(profile, route);
  const band = bands.find((candidate) =>
    candidate.maxInputTokens === null || inputTokens <= candidate.maxInputTokens);
  if (!band) {
    throw new Error(`No price band for ${profile.id}/${route} at ${inputTokens} input tokens`);
  }
  return band.price;
}
