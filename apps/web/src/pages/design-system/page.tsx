import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { designSystem } from './design-system.surface';

/* The story is a document surface: one h1, six acts, the live lab, and the
   reference doors. The rail is a projection of the same surface. */
export default function DesignSystemPage() {
  return <SurfaceDocsPage current="design-system" definition={designSystem} toc="surface" />;
}
