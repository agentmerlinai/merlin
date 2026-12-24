import type { DoctrineTopic } from '@merlin/docs/topic';
import { processTopics } from './process.ts';
import { designTopics } from './design.ts';
import { executionTopics } from './execution.ts';

/* The authored doctrine registry. Workflow-specific pages are generated from
   the workflow provider snapshot, not registered here. */
export const DOCTRINE_TOPICS: readonly DoctrineTopic[] = [
  ...processTopics,
  ...designTopics,
  ...executionTopics,
];
