import { renderToString } from 'react-dom/server';
import type { ComponentType } from 'react';
import { createCodeHighlight } from '@merlin/site/code';
import { routes } from '../routes.ts';
import { CodeHighlightProvider } from './surfaces/CodeSample.tsx';
import type { PageRoute } from './docs/route';
import DesignSystemReferenceDomainPage from './pages/design-system-reference-domain/page';
import DesignSystemTierPage from './pages/design-system-components-tier/page';
import DesignSystemComponentPage from './pages/design-system-component/page';
import DesignSystemPage from './pages/design-system/page';
import DocsPage from './pages/docs/page';
import DesignSystemComponentsPage from './pages/design-system-components/page';
import DesignSystemBrandsPage from './pages/design-system-brands/page';
import DesignSystemReferencePage from './pages/design-system-reference/page';
import HomePage from './pages/home/page';
import SurfaceThesisPage from './pages/surface-thesis/page';
import SurfaceArchitecturePage from './pages/surface-architecture/page';
import SurfaceCustomizationPage from './pages/surface-customization/page';
import SurfaceSafetyPage from './pages/surface-safety/page';
import SurfaceIntegrationPage from './pages/surface-integration/page';
import SurfaceMilestonePage from './pages/surface-milestone/page';
import ProcessPage from './pages/process/page';
import ProcessDesignPage from './pages/process-design/page';
import ProcessExecutionPage from './pages/process-execution/page';
import ProcessGatesPage from './pages/process-gates/page';
import ProcessPrecommitReviewPage from './pages/process-precommit-review/page';
import ProcessPrReviewPage from './pages/process-pr-review/page';
import BatchPage from './pages/batch/page';
import DiagramsPage from './pages/diagrams/page';
import EnginePage from './pages/engine/page';

/* One template per page kind. The generator emits the kind; this map decides
   how a kind renders. It is a closed set of layouts, not a page registry: a new
   component or reference leaf needs no entry here. */
/* One long-lived Shiki instance serves the whole render. The render pass stays
   synchronous; only highlighter boot is async. */
const highlight = await createCodeHighlight();

const PAGES: Record<string, ComponentType<{ route: PageRoute }>> = {
  home: HomePage,
  docs: DocsPage,
  story: DesignSystemPage,
  catalog: DesignSystemComponentsPage,
  'catalog-tier': DesignSystemTierPage,
  'catalog-component': DesignSystemComponentPage,
  reference: DesignSystemReferencePage,
  'reference-domain': DesignSystemReferenceDomainPage,
  brands: DesignSystemBrandsPage,
  'surface-thesis': SurfaceThesisPage,
  'surface-architecture': SurfaceArchitecturePage,
  'surface-customization': SurfaceCustomizationPage,
  'surface-safety': SurfaceSafetyPage,
  'surface-integration': SurfaceIntegrationPage,
  'surface-milestone': SurfaceMilestonePage,
  process: ProcessPage,
  'process-design': ProcessDesignPage,
  'process-execution': ProcessExecutionPage,
  'process-gates': ProcessGatesPage,
  'process-precommit-review': ProcessPrecommitReviewPage,
  'process-pr-review': ProcessPrReviewPage,
  batch: BatchPage,
  diagrams: DiagramsPage,
  engine: EnginePage,
  'engine-contracts': EnginePage,
  'engine-providers': EnginePage,
  'engine-renderers': EnginePage,
  'engine-reference': EnginePage,
};

export function renderRoute(id: string): string {
  const route = routes.find((item) => item.id === id);
  if (!route) throw new Error(`Unknown route "${id}"`);
  if (route.ssr === false) throw new Error(`Route "${id}" has no server render`);
  const Page = (PAGES as Record<string, ComponentType<{ route: PageRoute }> | undefined>)[route.kind];
  if (!Page) throw new Error(`Route "${id}" has unknown kind "${route.kind}"`);
  return renderToString(
    <CodeHighlightProvider highlight={highlight}>
      <Page route={route} />
    </CodeHighlightProvider>,
  );
}

/* marker 1796571987 */
