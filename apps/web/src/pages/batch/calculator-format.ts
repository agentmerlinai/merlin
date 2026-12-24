import { PROVIDER_PROFILES, type ProviderProfile, type Route } from '../../data/batch-catalog.ts';
import { formatNumber, formatPercent, formatUsd } from '../../data/batch-workloads.ts';

/* Formatting and catalog-derived lookups shared by the calculator UI modules. */

export const DASH = '—';

export const int = (value: number): string => Math.round(value).toLocaleString('en-US');

export const usd = (value: number | null | undefined): string =>
  value === null || value === undefined ? DASH : formatUsd(value);

export const pct = (value: number | null | undefined, digits = 1): string =>
  value === null || value === undefined ? DASH : formatPercent(value, digits);

export const num = (value: number | null | undefined, digits = 1): string =>
  value === null || value === undefined ? DASH : formatNumber(value, digits);

export const duration = (seconds: number | null | undefined): string => {
  if (seconds === null || seconds === undefined) return DASH;
  if (seconds === 0) return '0 s';
  if (seconds < 60) return `${formatNumber(seconds, 1)} s`;
  if (seconds < 3_600) return `${formatNumber(seconds / 60, 1)} min`;
  return `${formatNumber(seconds / 3_600, 1)} h`;
};

export const rate = (value: number): string =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`;

export const multiplier = (value: number): string => `${formatNumber(value, 2)}×`;

export const PROVIDERS: readonly string[] = [...new Set(PROVIDER_PROFILES.map((profile) => profile.provider))];

export const MODELS_BY_PROVIDER: ReadonlyMap<string, readonly ProviderProfile[]> = new Map(
  PROVIDERS.map((provider) => [provider, PROVIDER_PROFILES.filter((profile) => profile.provider === provider)]),
);

const routeLabels = new Map<Route, string>();
for (const profile of PROVIDER_PROFILES) {
  for (const tier of profile.tiers) {
    if (!routeLabels.has(tier.id)) routeLabels.set(tier.id, tier.label);
  }
}

/* Every route the catalog knows, in first-seen order; additions surface here. */
export const CATALOG_ROUTES: readonly { id: Route; label: string }[] =
  [...routeLabels.entries()].map(([id, label]) => ({ id, label }));
