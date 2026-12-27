import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeQueueing } from './runtime-queueing.surface';

export default function RuntimeQueueingPage() {
  return <SurfaceDocsPage current="runtime-queueing" definition={runtimeQueueing} toc="surface" />;
}
