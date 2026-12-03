import { DocsShell } from '../../components/DocsShell';
import { siteHref } from '../../data/site';
import type { PageRoute } from '../../docs/route';
import { Agent } from '../design-system/Agent';
import { Customize } from '../design-system/Customize';
import { Foundations } from '../design-system/Foundations';
import { Operating } from '../design-system/Operating';
import { REFERENCE_DOMAINS } from '../design-system/reference-meta.mjs';
import { Rules } from '../design-system/Rules';
import { SeamsTable } from '../design-system/SeamsTable';

/* One body per domain. The route generator and the reference index read the
   same meta; this map is the only place a domain id meets its body. */
const BODIES = {
  values: Foundations,
  rules: Rules,
  seams: SeamsTable,
  customize: Customize,
  agent: Agent,
  operating: Operating,
} as const;

export default function Page({ route }: { route: PageRoute }) {
  const id = route.params?.domain;
  const domain = REFERENCE_DOMAINS.find((item) => item.id === id);
  if (!domain) throw new Error(`reference: unknown domain "${id}"`);
  const Body = BODIES[domain.id as keyof typeof BODIES];
  if (!Body) throw new Error(`reference: no body for "${domain.id}"`);

  return (
    <DocsShell current={route.id} toc={domain.sections}>
      <section className="ds-hero ds-hero--child">
        <div className="wrap">
          <p className="eyebrow">Merlin design system / Reference / {domain.label}</p>
          <h1>{domain.label}</h1>
          <p className="hero-sub">{domain.lead}</p>
          <p className="ds-back"><a href={siteHref('/design-system/reference/')}>← All reference</a></p>
        </div>
      </section>

      <section className="ds-reference">
        <div className="wrap ds-ref-body ds-ref-body--single">
          <Body />
        </div>
      </section>
    </DocsShell>
  );
}
