import { DocsShell } from '../../components/DocsShell';
import { navChildren, navNode, type NavItem } from '../../data/nav';
import { siteHref } from '../../data/site';
import { JOURNEYS } from '../../docs/journeys.mjs';

/* The hub is the map: three ways in, then the whole tree one level deep. Both
   halves read the manifest, so a new document appears without a second list.
   The frame is one discipline: both documents keep one home per decision and
   prove it in the build. */
function Journey({ journey }: { journey: (typeof JOURNEYS)[number] }) {
  return (
    <li className="docs-journey surface-panel">
      <h3>{journey.label}</h3>
      <p>{journey.note}</p>
      <ol>
        {journey.steps.map((step) => {
          const node = navNode(step);
          if (!node) throw new Error(`docs: journey "${journey.id}" names unknown route "${step}"`);
          return <li key={step}><a href={siteHref(node.href)}>{node.label}</a></li>;
        })}
      </ol>
    </li>
  );
}

function SectionMap({ items }: { items: NavItem[] }) {
  if (items.length === 0) return null;
  return (
    <ol className="docs-map-list">
      {items.map((item) => (
        <li key={item.id}>
          <a href={siteHref(item.href)}>{item.label}</a>
          {item.children.length > 0 ? <SectionMap items={item.children} /> : null}
        </li>
      ))}
    </ol>
  );
}

export default function DocsPage() {
  return (
    <DocsShell current="docs">
      <section className="docs-hero">
        <div className="wrap">
          <p className="eyebrow">Merlin documentation</p>
          <h1>Two documents, one discipline.</h1>
          <p className="hero-sub">
            One home per decision, and a build that proves it. The model
            abstraction owns its boundary; the design system owns its values.
            Read either first; each keeps its own trail.
          </p>
        </div>
      </section>

      <section className="docs-journeys">
        <div className="wrap">
          <h2>Three ways in</h2>
          <ol className="docs-journey-grid">
            {JOURNEYS.map((journey) => <Journey journey={journey} key={journey.id} />)}
          </ol>
        </div>
      </section>

      <section className="docs-hub">
        <div className="wrap">
          <h2>The map</h2>
          <div className="docs-hub-grid">
            {navChildren('docs').map((doc) => (
              <article className="docs-card" key={doc.id}>
                <h3><a href={siteHref(doc.href)}>{doc.label}</a></h3>
                <p>{doc.lead}</p>
                <SectionMap items={doc.children} />
              </article>
            ))}
          </div>
        </div>
      </section>
    </DocsShell>
  );
}
