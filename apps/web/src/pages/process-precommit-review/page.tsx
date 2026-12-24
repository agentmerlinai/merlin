import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { processComponents } from '../process/components';
import { processPrecommitReview } from './process-precommit-review.surface';

export default function ProcessPrecommitReviewPage() {
  return <SurfaceDocsPage current="process-precommit-review" definition={processPrecommitReview} toc="surface" components={processComponents} />;
}
