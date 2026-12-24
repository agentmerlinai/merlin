import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { reference } from './design-system-reference.surface';
import { REFERENCE_DOMAINS } from '../design-system/reference-meta.ts';

/* The reference index: six domain cards, each keeping its old anchor. */
export default function DesignSystemReferencePage() {
  return (
    <SurfaceDocsPage
      current="design-system-reference"
      definition={reference}
      toc={REFERENCE_DOMAINS.map(({ id, label }) => ({ id, label }))}
    />
  );
}
