import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { milestone } from './milestone.surface';

export default function SurfaceMilestonePage() {
  return <SurfaceDocsPage current="surface-milestone" definition={milestone} toc="surface" />;
}
