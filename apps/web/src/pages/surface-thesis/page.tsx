import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { thesis } from './thesis.surface';

export default function SurfaceThesisPage() {
  return <SurfaceDocsPage current="surface" definition={thesis} toc="surface" />;
}
