import { DocsShell } from '../../components/DocsShell';
import type { PageRoute } from '../../docs/route';
import { siteHref } from '../../data/site';
import { COMPONENT_SECTIONS } from '../design-system/component-meta.mjs';
import { entryFor, hrefFor, manifestFor, TIERS } from '../design-system/catalog';
import { Parts, RootProps } from '../design-system/PropTable';

const inline = (values: string[]) =>
  values.length === 0 ? 'None.' : values.map((value) => <code className="ds-token-name" key={value}>{value}</code>);

function Related({ ids, label }: { ids: string[]; label: string }) {
  if (ids.length === 0) return null;
  return (
    <p>
      <strong>{label}.</strong>{' '}
      {ids.map((id, index) => (
        <span key={id}>
          {index > 0 ? ', ' : null}
          <a href={siteHref(hrefFor(id))}>{entryFor(id).title}</a>
        </span>
      ))}
    </p>
  );
}

/* One page per component. The specimen and the contract are the same object,
   sliced by question: what it looks like, what it accepts, how it is built,
   where it yields, and what it promises. */
export function ComponentPage({ route }: { route: PageRoute }) {
  const id = route.params?.component;
  if (!id) throw new Error('component page: missing the component param');
  const entry = entryFor(id);
  const component = manifestFor(id);
  const tier = TIERS.find((item) => item.id === entry.tier);
  if (!tier) throw new Error(`component page: ${id} names unknown tier "${entry.tier}"`);

  return (
    <DocsShell current={route.id} toc={COMPONENT_SECTIONS}>
      <section className="ds-hero ds-hero--child">
        <div className="wrap">
          <p className="eyebrow">Merlin design system / Components / {tier.label}</p>
          <h1>{entry.title}</h1>
          <p className="hero-sub">{entry.description}</p>
          <p className="ds-back"><a href={siteHref(tier.href)}>← All {tier.label.toLowerCase()}</a></p>
        </div>
      </section>

      <section className="ds-component-page">
        <div className="wrap">
          <article className="ds-component-block" id="overview">
            <h2>Specimen</h2>
            <div className="ds-demo">{entry.render()}</div>
            <p className="ds-note"><strong>Use it when.</strong> {entry.when}</p>
            {entry.instead ? <p className="ds-note"><strong>Choose instead.</strong> {entry.instead}</p> : null}
            <p className="ds-note">Props, parts, and seams are read from the source; nothing on this page is typed by hand.</p>
          </article>

          <article className="ds-component-block" id="props">
            <h2>Props</h2>
            <RootProps id={id} />
          </article>

          <article className="ds-component-block" id="parts">
            <h2>Parts</h2>
            <Parts id={id} />
          </article>

          <article className="ds-component-block" id="seams">
            <h2>Seams</h2>
            <dl className="ds-seam-list">
              <dt>Public tokens</dt>
              <dd>{inline(component.seams.public)}</dd>
              <dt>Private tokens</dt>
              <dd>{inline(component.seams.private)}</dd>
              <dt>Inherits</dt>
              <dd>{inline(component.inherits)}</dd>
              <dt>As child</dt>
              <dd>{component.asChild ? 'Supported. The recipe moves onto one child element.' : 'Not supported.'}</dd>
              <dt>Sheet</dt>
              <dd>{component.sheet ? <code className="ds-token-name">{component.sheet}</code> : 'None.'}</dd>
            </dl>
          </article>

          <article className="ds-component-block" id="accessibility">
            <h2>Accessibility</h2>
            <p className="ds-note">{entry.a11y}</p>
            <dl className="ds-seam-list">
              <dt>Roles</dt>
              <dd>{inline(component.contract.a11y.roles)}</dd>
              <dt>Keyboard</dt>
              <dd>{inline(component.contract.a11y.keyboard)}</dd>
              <dt>Name from</dt>
              <dd>{component.contract.a11y.nameFrom}</dd>
            </dl>
            {component.contract.behavior.length > 0 ? (
              <ul className="ds-behavior">
                {component.contract.behavior.map((line) => <li key={line}>{line}</li>)}
              </ul>
            ) : null}
          </article>

          <article className="ds-component-block" id="related">
            <h2>Related</h2>
            <Related ids={entry.related} label="Related" />
            <Related ids={entry.referencedBy} label="Referenced by" />
            <p><a href={siteHref(tier.href)}>Every {tier.label.toLowerCase()} component →</a></p>
          </article>
        </div>
      </section>
    </DocsShell>
  );
}
