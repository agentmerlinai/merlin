import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeDurability } from './runtime-durability.surface';

export default function RuntimeDurabilityPage() {
  return <SurfaceDocsPage current="runtime-durability" definition={runtimeDurability} toc="surface" />;
}
