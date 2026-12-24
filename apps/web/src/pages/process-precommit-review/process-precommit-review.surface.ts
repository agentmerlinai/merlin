import { precommitSurface } from '../process/workflow-pages.ts';

/* Precommit review is generated from the external workflow provider. The page
   is a projection: map, steps, panels, ledger, contract, and copy all come
   from the workflow snapshot. */
export const processPrecommitReview = precommitSurface();

export default processPrecommitReview;
