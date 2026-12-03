import { DocsShell } from '../../components/DocsShell';
import type { PageRoute } from '../../docs/route';
import { siteHref } from '../../data/site';
import { TIERS, byTier, countLabel } from '../design-system/catalog';

/* One page per tier, and a short one: it answers "which piece do I need" and
   links to the page that answers "how do I use it". The card's id keeps the
   old `tier/#component` address working as a landing anchor. */
export function TierPage({ route }: { route: PageRoute }) {
  const tierId = route.params?.tier;
  const tier = TIERS.find((item) => item.id === tierId);
  if (!tier) throw new Error(`components: unknown tier "${tierId}"`);
  const entries = byTier(tier.id);

  return (
    <DocsShell current={route.id} toc={entries.map((entry) => ({ id: entry.id, label: entry.title }))}>
      <section className="ds-hero ds-hero--child">
        <div className="wrap">
          <p className="eyebrow">Merlin design system / Components / {tier.label}</p>
          <h1>{tier.label}</h1>
          <p className="hero-sub">{tier.lead} {tier.detail}</p>
          <p className="ds-back"><a href={siteHref('/design-system/components/')}>← All components</a></p>
        </div>
      </section>

      <section className="ds-tier ds-tier--index">
        <div className="wrap">
          <p className="ds-tier-count">{countLabel(entries.length)}</p>
          <div className="ds-catalog-grid">
            {entries.map((entry) => (
              <a className="ds-catalog-card surface-panel" id={entry.id} href={siteHref(entry.href)} key={entry.id}>
                <h2>{entry.title}</h2>
                <p>{entry.when}</p>
                <span>Open {entry.title} →</span>
              </a>
            ))}
          </div>
        </div>
      </section>
    </DocsShell>
  );
}
