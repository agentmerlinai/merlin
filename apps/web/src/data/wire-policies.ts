import type { ProviderProfile } from './batch-catalog-shared.ts';
import { wireCandidates, type WireActionCandidate } from './wire-router.ts';

/* Cross-tier reuse is not guaranteed. Catalog pooling is a sensitivity case. */
export const isolatedProfile = (profile: ProviderProfile): ProviderProfile => ({
  ...profile, tiers: profile.tiers.map(tier => ({ ...tier, cachePool: tier.id })),
});

export const fixedArms = (profile: ProviderProfile) => {
  const { candidates } = wireCandidates(profile, { includeStaticMixed: true });
  const arms: Record<string, WireActionCandidate> = {};
  for (const candidate of candidates) {
    const { route, writeId, staticWriteId, writeEnabled } = candidate;
    const suffix = [writeId ?? 'default', staticWriteId, writeEnabled === false ? 'off' : undefined];
    const name = [route, ...suffix.filter(Boolean)].join('-');
    if (Object.hasOwn(arms, name)) throw new Error(`Ambiguous arm: ${name}`);
    arms[name] = candidate;
  }
  return arms;
};
