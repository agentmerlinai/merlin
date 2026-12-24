import { gatesSurface } from '../process/workflow-pages.ts';

/* The review gates page is a projection of the workflow provider's shared
   gates, core, and scope contracts. No page keeps a second copy. */
export const processGates = gatesSurface();

export default processGates;
