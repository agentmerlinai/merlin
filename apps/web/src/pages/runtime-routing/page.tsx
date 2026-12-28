import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeComponents } from '../runtime-components';
import { runtimeRouting } from './runtime-routing.surface';

export default function RuntimeRoutingPage() {
  return <SurfaceDocsPage current="runtime-routing" definition={runtimeRouting} toc="surface" components={runtimeComponents} />;
}
