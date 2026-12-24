import { Surface, surfaceSections } from '@merlin/surface';
import { DocsShell } from '../../components/DocsShell';
import type { PageRoute } from '../../docs/route';
import { components } from '../../surfaces/registry';
import { componentSurfaces } from './design-system-component.surface';

/* One page per component. The surface names the specimen and the contract;
   the rail is the six DocBlocks in the same tree. */
export default function Page({ route }: { route: PageRoute }) {
  const definition = componentSurfaces.find((item) => item.id === route.id);
  if (!definition) throw new Error(`component page: no surface for "${route.id}"`);
  return (
    <DocsShell current={route.id} toc={surfaceSections(definition)}>
      <Surface definition={definition} components={components} />
    </DocsShell>
  );
}
