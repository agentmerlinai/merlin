import { composePage } from '@merlin/docs/compose';
import { MODEL } from '../../docs/model.ts';
import { executionTopics } from '../../doctrine/execution.ts';

/* Phase II of the example workload. Doctrine owns the loop and gates;
   workflow details live in the workflow provider. */
export const processExecution = composePage({
  id: 'process-execution',
  frame: 'document',
  model: MODEL,
  topics: executionTopics,
  root: (ctx) => ({
    id: 'page',
    type: 'PageFrame',
    props: {},
    children: [
      {
        id: 'top',
        type: 'PageHeader',
        props: {
          id: 'top',
          level: 1,
          spacing: 'hero',
          eyebrow: 'Example workload · Phase II execution',
          title: 'Run the loop.',
          lead: 'In this example workload, one micro spec becomes one PR. A human grills the spec against main; an agent one-shots it; two swarms converge it; a human inspects the report. Findings re-enter at the one-shot, usually for 2–7 rounds, and then the PR merges.',
        },
        children: [],
      },
      ...ctx.topic('process/execution/loop'),
      ...ctx.topic('process/execution/gates'),
      {
        id: 'close',
        type: 'PageHeader',
        props: {
          id: 'close',
          level: 2,
          spacing: 'close',
          title: 'The gates that judge the work.',
          lead: 'Both review workflows take the same six angles: what the work claims, what it proves, and what a human must decide.',
        },
        children: [],
      },
    ],
  }),
});

export default processExecution;
