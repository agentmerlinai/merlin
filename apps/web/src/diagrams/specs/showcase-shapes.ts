import type { DiagramSpec } from '@merlin/ui/diagram-contract';

/* One kind per standard notation role, in one flow: a terminal starts, a
   preparation sets up, a process card carries detail, a decision forks with
   labelled exits, and a connector joins both branches at a second terminal. */
const spec: DiagramSpec = {
  id: 'showcase-shapes',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'md',
  alt: 'A start terminal prepares work, a process step reaches a decision; the yes exit joins a connector and the no exit reaches a done terminal. Both paths end at that terminal.',
  nodes: [
    { id: 'start', title: 'Start', shape: 'stadium' },
    { id: 'prepare', title: 'Prepare', shape: 'hexagon' },
    { id: 'work', title: 'Process', meta: 'a card holds detail', icon: 'check-circle' },
    { id: 'check', title: 'Valid?', shape: 'diamond' },
    { id: 'join', title: 'Join', shape: 'ellipse' },
    { id: 'done', title: 'Done', shape: 'stadium' },
  ],
  edges: [
    { from: 'start', to: 'prepare' },
    { from: 'prepare', to: 'work' },
    { from: 'work', to: 'check' },
    { from: 'check', to: 'join', label: 'yes' },
    { from: 'check', to: 'done', label: 'no' },
    { from: 'join', to: 'done' },
  ],
};

export default spec;
