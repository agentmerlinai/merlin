import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { docs } from './docs.surface';

/* The hub is a collection surface: four journeys and the top of the tree,
   both read from the generated manifest. */
export default function DocsPage() {
  return <SurfaceDocsPage current="docs" definition={docs} />;
}
