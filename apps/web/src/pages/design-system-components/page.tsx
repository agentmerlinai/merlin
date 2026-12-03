import { DocsShell } from '../../components/DocsShell';
import { siteHref } from '../../data/site';
import { TIERS } from '../design-system/catalog';
import { CatalogTier } from './CatalogTier';

export default function ComponentsPage() {
  return (
    <DocsShell current="design-system-components">
      <section className="ds-hero ds-hero--child">
        <div className="wrap">
          <p className="eyebrow">Merlin design system / Components</p>
          <h1>Every piece, one level at a time.</h1>
          <p className="hero-sub">
            Blocks, structures, and compositions. Each card names the job; each
            tier page shows the live component and its rules.
          </p>
          <p className="ds-back"><a href={siteHref('/design-system/')}>← Back to the story</a></p>
        </div>
      </section>

      <section className="ds-catalog">
        <div className="wrap">
          {TIERS.map((tier) => (
            <CatalogTier tier={tier} key={tier.id} />
          ))}
        </div>
      </section>
    </DocsShell>
  );
}
