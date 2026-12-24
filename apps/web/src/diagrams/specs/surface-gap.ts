/* The review gap. Two worlds sit apart: valid agent output has no system, and
   the design system holds the rules. The dashed wire names the distance a page
   crosses before it belongs to the product. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'surface-gap',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'md',
  alt: 'An agent output box and a design system box separated by a dashed review gap.',
  caption: 'The review gap is where valid output becomes a page that belongs to the product.',
  nodes: [
    { id: 'agent', title: 'Agent output', meta: 'valid · no system' },
    { id: 'system', title: 'Design system', meta: 'tokens · parts · laws', role: 'product' },
  ],
  edges: [
    { id: 'review-gap', from: 'agent', to: 'system', channel: 'dashed', arrow: 'none', label: 'the review gap' },
  ],
};

export default spec;
