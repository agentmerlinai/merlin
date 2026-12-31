import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { galahadSurface } from './galahad.surface';

export default function GalahadPage() {
  return <SurfaceDocsPage current="galahad" definition={galahadSurface} toc="surface" />;
}
