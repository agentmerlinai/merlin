/* Page contracts: exposed-state law at 1440px. Harness lives in tests/support/pages-harness.ts.
   WHY one file per viewport: node --test file parallelism splits the traversal
   across files, so each file carries one viewport; a single file with both
   viewports would silently halve the parallel coverage. */
import { LAW_VIEWPORTS } from '../support/viewports.ts';
import { registerPagesHarness } from '../support/pages-harness.ts';
import { registerExposedStateLaw } from '../support/interactive-law.ts';

registerPagesHarness();
registerExposedStateLaw(LAW_VIEWPORTS.find((viewport) => viewport.width === 1440)!);
