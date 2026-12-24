import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { processGates } from './process-gates.surface';

export default function ProcessGatesPage() {
  return <SurfaceDocsPage current="process-gates" definition={processGates} toc="surface" />;
}
