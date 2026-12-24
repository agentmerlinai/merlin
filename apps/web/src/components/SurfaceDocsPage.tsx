import { Surface, surfaceSections, type SurfaceDefinition, type SurfaceComponents } from '@merlin/surface';
import { DocsShell, type PageSection } from './DocsShell';
import { components as appComponents } from '../surfaces/registry';

/* One data-driven docs page. A route page supplies its definition and the rail
   source; the shell + surface render path lives here once. `toc="surface"`
   derives the rail from the definition; an array passes precomputed sections;
   omitting it renders no rail. */
export function SurfaceDocsPage({
  current,
  definition,
  toc,
  components = appComponents,
}: {
  current: string;
  definition: SurfaceDefinition;
  toc?: PageSection[] | 'surface';
  components?: SurfaceComponents;
}) {
  return (
    <DocsShell current={current} toc={toc === 'surface' ? surfaceSections(definition) : toc}>
      <Surface definition={definition} components={components} />
    </DocsShell>
  );
}
