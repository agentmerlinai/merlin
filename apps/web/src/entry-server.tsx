import { renderToString } from 'react-dom/server';
import type { ComponentType } from 'react';
import { routes } from '../routes.mjs';
import type { PageRoute } from './docs/route';
import ArchitecturePage from './pages/architecture/page';
import DesignSystemReferenceDomainPage from './pages/design-system-reference-domain/page';
import DesignSystemTierPage from './pages/design-system-components-tier/page';
import DesignSystemComponentPage from './pages/design-system-component/page';
import DesignSystemPage from './pages/design-system/page';
import DocsPage from './pages/docs/page';
import DesignSystemComponentsPage from './pages/design-system-components/page';
import DesignSystemBrandsPage from './pages/design-system-brands/page';
import DesignSystemReferencePage from './pages/design-system-reference/page';
import ArchitectureRoadmapPage from './pages/architecture-roadmap/page';
import HomePage from './pages/home/page';

/* One template per page kind. The generator emits the kind; this map decides
   how a kind renders. It is a closed set of layouts, not a page registry: a new
   component or reference leaf needs no entry here. */
const PAGES: Record<string, ComponentType<{ route: PageRoute }>> = {
  home: HomePage,
  docs: DocsPage,
  architecture: ArchitecturePage,
  roadmap: ArchitectureRoadmapPage,
  story: DesignSystemPage,
  catalog: DesignSystemComponentsPage,
  'catalog-tier': DesignSystemTierPage,
  'catalog-component': DesignSystemComponentPage,
  reference: DesignSystemReferencePage,
  'reference-domain': DesignSystemReferenceDomainPage,
  brands: DesignSystemBrandsPage,
};

export function renderRoute(id: string): string {
  const route = routes.find((item) => item.id === id);
  if (!route) throw new Error(`Unknown route "${id}"`);
  if (route.ssr === false) throw new Error(`Route "${id}" has no server render`);
  const Page = PAGES[route.kind];
  if (!Page) throw new Error(`Route "${id}" has unknown kind "${route.kind}"`);
  return renderToString(<Page route={route as PageRoute} />);
}
