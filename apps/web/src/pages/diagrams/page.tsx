import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { diagramsDoc } from './diagrams.surface';

/* The diagram compiler guide. The rail is a projection of the same surface. */
export default function DiagramsPage() {
  return <SurfaceDocsPage current="diagrams" definition={diagramsDoc} toc="surface" />;
}
