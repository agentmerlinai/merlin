import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { batch } from './batch.surface';
import { batchComponents } from './components';

export default function BatchPage() {
  return <SurfaceDocsPage current="batch" definition={batch} toc="surface" components={batchComponents} />;
}
