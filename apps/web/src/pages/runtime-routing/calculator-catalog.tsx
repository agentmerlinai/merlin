import type { CacheWrite } from '../../data/batch-catalog.ts';
import { formatNumber } from '../../data/batch-workloads.ts';
import type { ScenarioBill } from './policy-model.ts';
import { Stat, Wrappable } from './calculator-fields.tsx';

const writeTerms = (write: CacheWrite | undefined): string => write
  ? `${formatNumber(write.ttlSeconds, 0)}s · ${formatNumber(write.multiplier, 2)}× input`
  : 'No configurable write';

export function CatalogDetails({ bill }: { bill: ScenarioBill }) {
  return (
    <section>
      <h3 className="batch-calc-subhead">Resolved policy target</h3>
      <dl className="batch-calc-stats">
        <Stat label="Model ID" value={bill.profile.modelId} />
        <Stat label="Endpoint" value={<Wrappable text={bill.tier.endpoint} />} />
        <Stat label="Cache write" value={bill.write?.label ?? 'No configurable write'} />
        <Stat label="Effective write terms" value={writeTerms(bill.write)} />
        {bill.tier.cachePool ? <Stat label="Cache pool" value={bill.tier.cachePool} /> : null}
      </dl>
      <p className="batch-calc-fixed">{bill.tier.cache.note}</p>
      <p className="batch-calc-note">Catalog-backed scenario priced at pinned list rates. Endpoint text is the declared request descriptor.</p>
    </section>
  );
}
