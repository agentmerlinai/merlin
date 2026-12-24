import { composePage } from '@merlin/docs/compose';
import { MODEL } from '../../docs/model.ts';
import { processTopics } from '../../doctrine/process.ts';

/* The development-process hub. The authored argument lives in doctrine topics;
   this map owns only the page opening, topic order, and CTA. */
export const processDoc = composePage({
  id: 'process',
  primaryAction: '/design-system/',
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
          eyebrow: 'The process used to build Merlin',
          title: 'Design by humans. Execution by agents.',
          lead: 'The process used to build Merlin gives agents three things they need to converge on high-quality code that meets the intended outcome: a written quality standard, a clear task specification, and quantitative checks that humans and agents can both run.',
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
              primary: { label: 'See what the process builds', href: '/design-system/' },
              secondary: { label: 'All documentation', href: '/docs/' },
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
