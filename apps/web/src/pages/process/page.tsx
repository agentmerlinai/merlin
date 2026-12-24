import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { processComponents } from './components';
import { processDoc } from './process.surface';

export default function ProcessPage() {
  return <SurfaceDocsPage current="process" definition={processDoc} toc="surface" components={processComponents} />;
}
