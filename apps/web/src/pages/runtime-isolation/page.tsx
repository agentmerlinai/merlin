import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeIsolation } from './runtime-isolation.surface';

export default function RuntimeIsolationPage() {
  return <SurfaceDocsPage current="runtime-isolation" definition={runtimeIsolation} toc="surface" />;
}
