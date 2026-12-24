import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { customization } from './customization.surface';

export default function SurfaceCustomizationPage() {
  return <SurfaceDocsPage current="surface-customization" definition={customization} toc="surface" />;
}
