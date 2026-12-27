import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { overview } from './overview.surface';

export default function SurfaceOverviewPage() {
  return <SurfaceDocsPage current="surface" definition={overview} toc="surface" />;
}
