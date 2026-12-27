import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { runtimeComponents } from '../runtime-components';
import { runtimeCostModel } from './runtime-cost-model.surface';

export default function RuntimeCostModelPage() {
  return <SurfaceDocsPage current="runtime-cost-model" definition={runtimeCostModel} toc="surface" components={runtimeComponents} />;
}
