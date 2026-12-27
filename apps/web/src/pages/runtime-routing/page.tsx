import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeRouting } from './runtime-routing.surface';

export default function RuntimeRoutingPage() {
  return <SurfaceDocsPage current="runtime-routing" definition={runtimeRouting} toc="surface" />;
}
