import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { safety } from './safety.surface';

export default function SurfaceSafetyPage() {
  return <SurfaceDocsPage current="surface-safety" definition={safety} toc="surface" />;
}
