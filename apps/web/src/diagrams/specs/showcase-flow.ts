/* The Diagram specimen. A flat flow shows the compiler's default path: the
   spec names four stages; the drawing is laid out and painted by the kit. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'showcase-flow',
  kind: 'flow',
  direction: 'RIGHT',
  alt: 'A three-stage flow. A diagram spec feeds an ELK layout, and the L2 render paints the result.',
  caption: 'One topology. The build lays it out; the kit paints every node, shape, and route.',
  nodes: [
    { id: 'spec', title: 'Diagram spec', meta: 'nodes · edges', icon: 'git-branch' },
    { id: 'layout', title: 'ELK layout', meta: 'build-time layout', icon: 'frame-corners' },
    { id: 'render', title: 'L2 render', meta: 'Card · Shape · edge', icon: 'paint-brush' },
  ],
  edges: [
    { id: 'spec-layout', from: 'spec', to: 'layout' },
    { id: 'layout-render', from: 'layout', to: 'render' },
  ],
};

export default spec;
