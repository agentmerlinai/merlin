import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeLifecycleHooks } from './runtime-lifecycle-hooks.surface';

export default function RuntimeLifecycleHooksPage() {
  return <SurfaceDocsPage current="runtime-lifecycle-hooks" definition={runtimeLifecycleHooks} toc="surface" />;
}
