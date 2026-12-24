/* A small motif for the abstract presentation. The scale is a styling layer:
   topology, roles, channels, and the structure list stay unchanged. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'doc-motif',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'sm',
  alt: 'Three chips: human intent, a control step, and an agent step.',
  nodes: [
    { id: 'intent', title: 'Intent', role: 'human' },
    { id: 'work', title: 'Work', role: 'control' },
    { id: 'finish', title: 'Finish', role: 'agent' },
  ],
  edges: [
    { from: 'intent', to: 'work' },
    { from: 'work', to: 'finish' },
  ],
};

export default spec;
