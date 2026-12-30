import { Fragment, type ReactNode } from 'react';
import { Table, Time, type TableRow, type TimeVariant } from '@merlin/ui';
import {
  CATALOG_DATE,
  type Price,
  type ProviderProfile,
  type Tier,
} from '../../data/batch-catalog.ts';
import { int, multiplier, rate } from './calculator-format.ts';
import { Stat, Wrappable } from './calculator-fields.tsx';

const bandLabel = (band: Tier['bands'][number], previous: number | null): string => {
  if (band.maxInputTokens === null) {
    return previous === null ? 'Any input length' : `Over ${int(previous)} input tokens per request`;
  }
  return previous === null
    ? `Up to ${int(band.maxInputTokens)} input tokens per request`
    : `${int(previous)}–${int(band.maxInputTokens)} input tokens per request`;
};

const priceLine = (price: Price): string =>
  `Input ${rate(price.input)} · read ${rate(price.cacheRead)} · write ${rate(price.cacheWrite)} · output ${rate(price.output)} per 1M tokens`;

const inputSummary = (tier: Tier): string => {
  if (tier.bands.length === 1) return rate(tier.bands[0].price.input);
  const inputs = tier.bands.map((band) => band.price.input);
  return `${rate(Math.min(...inputs))}–${rate(Math.max(...inputs))}`;
};

const cacheMinimum = (tier: Tier, style: 'column' | 'fact'): string => {
  const minimum = tier.cache.minTokens;
  if (minimum === 0) return 'No minimum published';
  return style === 'column' ? `${int(minimum)} tokens` : `${int(minimum)}-token minimum`;
};

const hardExpiry = (tier: Tier, variant: TimeVariant = 'inline'): ReactNode => tier.expirySeconds === null
  ? (tier.id === 'batch' ? 'Not established' : 'No hard expiry')
  : <Time variant={variant} seconds={tier.expirySeconds} />;

function RateBands({ tier }: { tier: Tier }) {
  return (
    <>
      {tier.bands.map((band, index) => (
        <Stat key={index} label={bandLabel(band, index === 0 ? null : tier.bands[index - 1].maxInputTokens)}
          value={priceLine(band.price)} />
      ))}
    </>
  );
}

function CacheFacts({ tier }: { tier: Tier }) {
  const cache = tier.cache;
  const writes = cache.writes.map((write, index) => (
    <Fragment key={write.id}>
      {index > 0 ? ' · ' : null}
      {write.label} (<Time variant="readout" seconds={write.ttlSeconds} /> TTL, {multiplier(write.multiplier)} input)
    </Fragment>
  ));
  const eligibility = `${cacheMinimum(tier, 'fact')}${
    cache.recomputeTokens > 0 ? `; trailing ${int(cache.recomputeTokens)} tokens recomputed` : ''}`;
  return (
    <>
      <Stat label="Cache eligibility" value={`${eligibility}.`} />
      <Stat label="Cache writes (TTL, write rate)" value={cache.writes.length > 0 ? writes : 'No configurable write option'} />
      <Stat label="Cache retention" value={cache.retentionSeconds === null ? 'No fixed retention pinned'
        : <Time variant="readout" seconds={cache.retentionSeconds} />} />
      <Stat label="Future write pricing" value={cache.futureWrite
        ? <>From <Time kind="instant" variant="readout" iso={cache.futureWrite.effectiveDate} />: {multiplier(cache.futureWrite.multiplier)} input</>
        : 'No dated future write change pinned'} />
      <Stat label="Cache storage" value={cache.storageUsdPerMillionTokenHour === undefined
        ? 'No separate storage rate pinned'
        : `${rate(cache.storageUsdPerMillionTokenHour)} per 1M cached tokens/hour`} />
    </>
  );
}

function BoundFacts({ tier }: { tier: Tier }) {
  const billing = tier.expiredBilling === 'unbilled'
    ? 'Expired/unrun unbilled; completed billable'
    : 'Not established; expiry-billed-share assumption applies';
  return (
    <>
      <Stat label="Planning wait seed" value={tier.typicalWaitSeconds > 0
        ? <><Time variant="readout" seconds={tier.typicalWaitSeconds} /> (not a vendor guarantee)</>
        : 'None'} />
      <Stat label="Vendor target" value={tier.targetSeconds === null ? 'No vendor target'
        : <Time variant="readout" seconds={tier.targetSeconds} />} />
      <Stat label="Hard expiry" value={hardExpiry(tier, 'readout')} />
      {tier.id === 'batch' ? <Stat label="Expired billing" value={billing} /> : null}
    </>
  );
}

function SourceLinks({ sources }: { sources: readonly string[] }) {
  return (
    <p className="batch-calc-fixed">
      Sources:{' '}
      {sources.map((source, index) => (
        <Fragment key={source}>
          {index > 0 ? ' · ' : null}
          <a href={source} rel="noreferrer"><Wrappable text={source} /></a>
        </Fragment>
      ))}
    </p>
  );
}

function TierDetail({ tier }: { tier: Tier }) {
  return (
    <>
      <dl className="batch-calc-stats">
        <RateBands tier={tier} />
        <CacheFacts tier={tier} />
        <BoundFacts tier={tier} />
      </dl>
      {tier.note ? <p className="batch-calc-note">{tier.note}</p> : null}
      <p className="batch-calc-note">{tier.cache.note}</p>
      <SourceLinks sources={tier.sources} />
    </>
  );
}

const catalogRow = (tier: Tier): TableRow => ({
  cells: [
    tier.label,
    <Wrappable text={tier.endpoint} />,
    inputSummary(tier),
    cacheMinimum(tier, 'column'),
    hardExpiry(tier),
  ],
  expand: {
    id: `catalog-tier-${tier.id}`,
    label: `${tier.label} · rates, cache & bounds`,
    content: <TierDetail tier={tier} />,
  },
});

const COLUMNS = ['Tier', 'Endpoint', 'Input (USD / 1M)', 'Cache minimum', 'Hard expiry'];

export function CatalogDetails({ profile }: { profile: ProviderProfile }) {
  return (
    <section>
      <h3 className="batch-calc-subhead">Catalog: rates, endpoints, cache &amp; sources</h3>
      <p className="batch-calc-fixed">
        Catalog pinned <Time kind="instant" iso={CATALOG_DATE} />; rates in USD per 1M tokens, bands by input tokens per request. No live fetch.
      </p>
      <p className="batch-calc-fixed">Model ID: {profile.modelId} · provider {profile.provider}.</p>
      <Table label="Catalog rates, endpoints, cache and sources" columns={COLUMNS} rows={profile.tiers.map(catalogRow)} />
    </section>
  );
}
