import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { integration } from './integration.surface';

export default function SurfaceIntegrationPage() {
  return <SurfaceDocsPage current="surface-integration" definition={integration} toc="surface" />;
}
