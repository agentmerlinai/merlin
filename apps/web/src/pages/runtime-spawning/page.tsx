import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeComponents } from '../runtime-components';
import { runtimeSpawning } from './runtime-spawning.surface';

export default function RuntimeSpawningPage() {
  return <SurfaceDocsPage current="runtime-spawning" definition={runtimeSpawning} toc="surface" components={runtimeComponents} />;
}
