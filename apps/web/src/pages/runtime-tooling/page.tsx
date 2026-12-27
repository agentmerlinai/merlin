import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeTooling } from './runtime-tooling.surface';

export default function RuntimeToolingPage() {
  return <SurfaceDocsPage current="runtime-tooling" definition={runtimeTooling} toc="surface" />;
}
