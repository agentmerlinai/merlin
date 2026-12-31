import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { hatSurface } from './hat.surface';

export default function HatPage() {
  return <SurfaceDocsPage current="hat" definition={hatSurface} toc="surface" />;
}
