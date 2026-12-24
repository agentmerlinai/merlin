import { Surface, surfaceSections } from '@merlin/surface';
import { DocsShell } from '../../components/DocsShell';
import type { PageRoute } from '../../docs/route';
import { components } from '../../surfaces/registry';
import { referenceDomains } from './design-system-reference-domains.surface';

/* One body per domain. The DocBlocks are the rail, so the section list and the
   body cannot disagree. */
export default function Page({ route }: { route: PageRoute }) {
  const definition = referenceDomains.find((item) => item.id === route.id);
  if (!definition) throw new Error(`reference: no surface for "${route.id}"`);
  return (
    <DocsShell current={route.id} toc={surfaceSections(definition)}>
      <Surface definition={definition} components={components} />
    </DocsShell>
  );
}
