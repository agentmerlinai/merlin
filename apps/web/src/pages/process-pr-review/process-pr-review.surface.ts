import { prReviewSurface } from '../process/workflow-pages.ts';

/* PR review is generated from the external workflow provider. No counts,
   thresholds, schema fields, or gate copy are restated in this app. */
export const processPrReview = prReviewSurface();

export default processPrReview;
