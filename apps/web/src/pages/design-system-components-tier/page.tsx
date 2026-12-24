import { Surface } from '@merlin/surface';
import { DocsShell } from '../../components/DocsShell';
import type { PageRoute } from '../../docs/route';
import { components } from '../../surfaces/registry';
import { catalogTiers } from '../design-system/design-system-catalog.surface';
import { byTier, type TierId } from '../design-system/catalog-model';

/* One page per tier. The cards keep their component ids, so the old
   `tier/#component` address still lands on the card. */
export default function Page({ route }: { route: PageRoute }) {
  const tier = route.params?.tier as TierId | undefined;
  const definition = catalogTiers.find((item) => item.id === route.id);
  if (!tier || !definition) throw new Error(`components: no surface for tier "${route.id}"`);
  const entries = byTier(tier);
  return (
    <DocsShell
      current={route.id}
      toc={entries.map((entry) => ({ id: entry.id, label: entry.title }))}
    >
      <Surface definition={definition} components={components} />
    </DocsShell>
  );
}
