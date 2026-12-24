import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import type { PageRoute } from '../../docs/route';
import {
  engine,
  engineContracts,
  engineProviders,
  engineReference,
  engineRenderers,
} from './engine.surface.ts';

const DEFINITIONS = {
  engine: engine,
  'engine-contracts': engineContracts,
  'engine-providers': engineProviders,
  'engine-renderers': engineRenderers,
  'engine-reference': engineReference,
} as const;

/* One module serves the five engine routes. The route kind selects the
   surface; the shell and the surface render path stay shared. */
export default function EnginePage({ route }: { route: PageRoute }) {
  const definition = (DEFINITIONS as Record<string, typeof engine | undefined>)[route.kind];
  if (!definition) throw new Error(`engine page: unknown kind "${route.kind}"`);
  return <SurfaceDocsPage current={route.id} definition={definition} toc="surface" />;
}
