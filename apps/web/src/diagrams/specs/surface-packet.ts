/* The section packet. The packet holds rendered section evidence; the decision
   panel names the evidence a reviewer reads before approving or commenting. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'surface-packet',
  kind: 'architecture',
  direction: 'RIGHT',
  size: 'md',
  alt: 'A section packet with three section rows, comment and approve markers, and a decision card naming gates, intent, and edit.',
  caption: 'The packet is the review unit. It shows rendered evidence and the reason, not a diff.',
  groups: [
    { id: 'packet', title: 'Section packet', direction: 'DOWN' },
  ],
  nodes: [
    { id: 'section-1', parent: 'packet', title: 'Section 1', items: ['comment'] },
    { id: 'section-2', parent: 'packet', title: 'Section 2', items: ['comment'] },
    { id: 'section-3', parent: 'packet', title: 'Section 3', items: ['approve'] },
    { id: 'decision', title: 'One decision', meta: 'gates · intent · edit' },
  ],
  edges: [],
};

export default spec;
