/* The second abstract docs motif: a start contour, preparation, and connector
   show how the same lorem site structure reads when notation roles differ. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'home-docs-shapes',
  kind: 'flow',
  direction: 'DOWN',
  size: 'sm',
  alt: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt.',
  nodes: [
    { id: 'start', title: 'Lorem ipsum', shape: 'stadium', role: 'human' },
    { id: 'prepare', title: 'Dolor sit', shape: 'hexagon', role: 'control' },
    { id: 'join', title: 'Amet elit', shape: 'ellipse', role: 'human' },
  ],
  edges: [
    { from: 'start', to: 'prepare', channel: 'dashed' },
    { from: 'prepare', to: 'join' },
  ],
};

export default spec;
