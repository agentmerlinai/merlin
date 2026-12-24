/* Page illustrations read their authored copy from the workflow docs snapshot,
   so a copy edit stays in the external source and never forks in the app. */

import { MODEL } from '../../docs/model.ts';

export type WorkflowKey = 'precommit' | 'prReview';

export function workflowSection(workflow: WorkflowKey, section: string): unknown {
  const workflows = (MODEL.facts as Record<string, unknown>)['workflows'] as
    | Partial<Record<WorkflowKey, { page?: Record<string, unknown> }>>
    | undefined;
  const copy = workflows?.[workflow]?.page?.[section];
  if (copy === undefined) {
    throw new Error(
      `process illustration: model has no workflows.${workflow}.page.${section} fact. Run the workflow provider.`,
    );
  }
  return copy;
}
