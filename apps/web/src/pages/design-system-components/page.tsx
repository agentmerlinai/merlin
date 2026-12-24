import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { catalogHub } from '../design-system/design-system-catalog.surface';

/* The catalog hub: four tier sections, each a grid of one-link cards. */
export default function ComponentsPage() {
  return <SurfaceDocsPage current="design-system-components" definition={catalogHub} toc="surface" />;
}
