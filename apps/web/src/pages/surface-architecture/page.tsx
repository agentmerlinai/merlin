import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { architecture } from './architecture.surface';

export default function SurfaceArchitecturePage() {
  return <SurfaceDocsPage current="surface-architecture" definition={architecture} toc="surface" />;
}
