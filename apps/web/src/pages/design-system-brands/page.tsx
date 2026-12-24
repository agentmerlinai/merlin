import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { brands } from './design-system-brands.surface';

/* The brands page is a grid of live engine output, one card per pack. */
export default function DesignSystemBrandsPage() {
  return <SurfaceDocsPage current="design-system-brands" definition={brands} />;
}
