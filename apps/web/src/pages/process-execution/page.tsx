import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { processExecution } from './process-execution.surface';

export default function ProcessExecutionPage() {
  return <SurfaceDocsPage current="process-execution" definition={processExecution} toc="surface" />;
}
