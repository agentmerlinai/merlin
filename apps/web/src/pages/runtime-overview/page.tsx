import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeOverview } from './runtime-overview.surface';

export default function RuntimeOverviewPage() {
  return <SurfaceDocsPage current="runtime" definition={runtimeOverview} toc="surface" />;
}
