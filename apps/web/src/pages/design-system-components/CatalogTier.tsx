import { siteHref } from '../../data/site';
import { byTier, countLabel, type Tier } from '../design-system/catalog';

export function CatalogTier({ tier }: { tier: Tier }) {
  const entries = byTier(tier.id);
  return (
    <section className="ds-catalog-section" id={tier.id}>
      <header className="ds-catalog-head">
        <div>
          <h2>{tier.label}</h2>
          <p>{tier.lead} {tier.detail}</p>
        </div>
        <span className="ds-catalog-count">{countLabel(entries.length)}</span>
      </header>
      <div className="ds-catalog-grid">
        {entries.map((entry) => (
          <a className="ds-catalog-card surface-panel" href={siteHref(entry.href)} key={entry.id}>
            <h3>{entry.title}</h3>
            <p>{entry.description}</p>
            <span>Open {entry.title} →</span>
          </a>
        ))}
      </div>
    </section>
  );
}
