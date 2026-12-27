import { composePage } from '@merlin/docs/compose';
import { MODEL } from '../../docs/model.ts';
import { designTopics } from '../../doctrine/design.ts';

/* Phase I of the example workload. Doctrine owns the chain and sheets; this
   map owns only the page opening and topic order. */
export const processDesign = composePage({
  id: 'process-design',
  frame: 'document',
  model: MODEL,
  topics: designTopics,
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
          eyebrow: 'Example workload · Phase I design',
          title: 'Write the spec chain.',
          lead: 'In this example workload, design produces two of the three inputs: the task scope and its acceptance checks. It narrows one human-written intent into a chain of specs — each smaller, each testable — and ends at a human gate: the team reviews and approves the chain. Execution starts only after that gate.',
        },
        children: [],
      },
      ...ctx.topic('process/design/chain'),
      ...ctx.topic('process/design/sheets'),
      {
        id: 'close',
        type: 'PageHeader',
        props: {
          id: 'close',
          level: 2,
          spacing: 'close',
          title: 'From spec to merged PR.',
          lead: 'Once humans approve the chain, execution grills each micro spec against the current code. That separate grill makes minimal corrections for drift before implementation, review, and merge.',
        },
        children: [],
      },
    ],
  }),
});

export default processDesign;
