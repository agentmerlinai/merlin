import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { processDesign } from './process-design.surface';

export default function ProcessDesignPage() {
  return <SurfaceDocsPage current="process-design" definition={processDesign} toc="surface" />;
}
