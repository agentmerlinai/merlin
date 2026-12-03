import { DocsShell } from '../../components/DocsShell';
import { siteHref } from '../../data/site';
import { REFERENCE_DOMAINS } from '../design-system/reference-meta.mjs';

/* The reference index is a map of the six domains. Each card keeps the
   domain's own id, so `/design-system/reference/#values` still lands on the
   place a reader expects. The leaf anchors moved with their domain. */
export default function DesignSystemReferencePage() {
  return (
    <DocsShell current="design-system-reference" toc={REFERENCE_DOMAINS.map(({ id, label }) => ({ id, label }))}>
      <section className="ds-hero ds-hero--child">
        <div className="wrap">
          <p className="eyebrow">Merlin design system / Reference</p>
          <h1>The sheet, unfolded.</h1>
          <p className="hero-sub">
            Six domains, one source. Every table reads the registry, the
            contract, or the rule that the build reads.
          </p>
          <p className="ds-back">
            <a href={siteHref('/design-system/')}>← Back to the story</a>
          </p>
        </div>
      </section>

      <section className="ds-reference">
        <div className="wrap ds-domain-grid">
          {REFERENCE_DOMAINS.map((domain) => (
            <article className="ds-domain-card surface-panel" id={domain.id} key={domain.id}>
              <h2>{domain.label}</h2>
              <p>{domain.lead}</p>
              <ul>
                {domain.sections.map((section) => (
                  <li key={section.id}>
                    <a href={`${siteHref(domain.href)}#${section.id}`}>{section.label}</a>
                  </li>
                ))}
              </ul>
              <a className="ds-domain-link" href={siteHref(domain.href)}>Open {domain.label.toLowerCase()} →</a>
            </article>
          ))}
        </div>
      </section>
    </DocsShell>
  );
}
