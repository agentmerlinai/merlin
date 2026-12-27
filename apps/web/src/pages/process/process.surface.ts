import { composePage } from '@merlin/docs/compose';
import { MODEL } from '../../docs/model.ts';
import { processTopics } from '../../doctrine/process.ts';

/* Why: the development process is one example workload of the runtime, not
   Merlin itself. Doctrine topics own the argument; this map owns the opening. */
export const processDoc = composePage({
  id: 'process',
  primaryAction: '/runtime/',
  frame: 'document',
  model: MODEL,
  topics: processTopics,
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
          eyebrow: 'Example workload · run by the runtime',
          title: 'Design by humans. Execution by agents.',
          lead: 'This development process is one example workload the Merlin runtime can run — not Merlin itself. It gives agents three things they need to converge on high-quality code that meets the intended outcome: a written quality standard, a clear task specification, and quantitative checks that humans and agents can both run.',
        },
        children: [
          {
            id: 'top-badges',
            type: 'Cluster',
            props: { gap: 'tight' },
            children: [
              { id: 'badge-hitl', type: 'Badge', props: { label: 'HITL checkpoints', variant: 'primary' }, children: [] },
              { id: 'badge-quant', type: 'Badge', props: { label: 'quantitative gates', variant: 'accent' }, children: [] },
            ],
          },
          {
            id: 'top-cta',
            type: 'CTAGroup',
            props: {
              primary: { label: 'See the runtime', href: '/runtime/' },
            },
            children: [],
          },
        ],
      },
      ...ctx.topic('process/premise'),
      ...ctx.topic('process/split'),
      ...ctx.topic('process/grounding'),
      ...ctx.topic('process/impact'),
    ],
  }),
});

export default processDoc;
