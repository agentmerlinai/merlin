import { SurfaceDocsPage } from '../../components/SurfaceDocsPage';
import { processComponents } from '../process/components';
import { processPrReview } from './process-pr-review.surface';

export default function ProcessPrReviewPage() {
  return <SurfaceDocsPage current="process-pr-review" definition={processPrReview} toc="surface" components={processComponents} />;
}
