/* The process pages' section lists. Authored pages read their section ids
   from the doctrine modules; workflow pages read the same provider snapshot
   the page renders. No second hand-maintained list exists. */

import { sectionLabel } from '@merlin/surface/sections';
import rawBundle from '@merlin/provider-workflows/workflows.bundle.json' with { type: 'json' };
import { PROCESS_SECTIONS as processDoctrine } from '../doctrine/process.ts';
import { DESIGN_SECTIONS as designDoctrine } from '../doctrine/design.ts';
import { EXECUTION_SECTIONS as executionDoctrine } from '../doctrine/execution.ts';

export type ProcessSectionMeta = { id: string; label: string };

type PageCopy = Record<string, { eyebrow?: string; title: string }>;

type WorkflowBundle = {
  facts: {
    workflows: {
      precommit: { page: PageCopy };
      prReview: { page: PageCopy };
      reviewGates: { page: PageCopy };
    };
  };
};

const bundle = rawBundle as unknown as WorkflowBundle;

const fromPage = (page: PageCopy, entries: readonly [string, string][]): ProcessSectionMeta[] =>
  entries.map(([id, key]) => {
    const copy = page[key];
    return { id, label: sectionLabel(copy.eyebrow, copy.title, id) };
  });

export const PROCESS_SECTIONS: ProcessSectionMeta[] = [...processDoctrine];
export const PROCESS_DESIGN_SECTIONS: ProcessSectionMeta[] = [...designDoctrine];
export const PROCESS_EXECUTION_SECTIONS: ProcessSectionMeta[] = [...executionDoctrine];
export const PROCESS_GATES_SECTIONS: ProcessSectionMeta[] = fromPage(bundle.facts.workflows.reviewGates.page, [
  ['angles', 'angles'],
  ['shared', 'shared'],
]);
export const PROCESS_PRECOMMIT_REVIEW_SECTIONS: ProcessSectionMeta[] = fromPage(bundle.facts.workflows.precommit.page, [
  ['map', 'map'],
  ['ledger', 'ledger'],
  ['routing', 'routing'],
  ['guardrails', 'guardrails'],
]);
export const PROCESS_PR_REVIEW_SECTIONS: ProcessSectionMeta[] = fromPage(bundle.facts.workflows.prReview.page, [
  ['map', 'map'],
  ['harness', 'harness'],
  ['inputs', 'inputs'],
  ['exit', 'exit'],
]);
