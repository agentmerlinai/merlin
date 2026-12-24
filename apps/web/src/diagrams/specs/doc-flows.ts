/* Edges carry tone, channel, arrow, and label. A decision forks with one
   labelled condition per exit; the shapes name their notation roles. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'doc-flows',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'md',
  alt: 'A start terminal leads to a preparation hexagon, then a decision diamond forks to a connector ellipse or a done terminal.',
  caption: 'Edges carry tone, channel, arrow, and label; the wavy channel marks a flexible transfer.',
  nodes: [
    { id: 'start', title: 'Start', shape: 'stadium', role: 'human' },
    { id: 'prepare', title: 'Prepare', shape: 'hexagon', role: 'control' },
    { id: 'decide', title: 'Ready?', shape: 'diamond', role: 'human' },
    { id: 'join', title: 'Join', shape: 'ellipse', role: 'human' },
    { id: 'done', title: 'Done', shape: 'stadium', role: 'human' },
  ],
  edges: [
    { id: 'start-prepare', from: 'start', to: 'prepare', arrow: 'both', tone: 'primary' },
    { id: 'prepare-decide', from: 'prepare', to: 'decide', tone: 'muted' },
    { id: 'yes', from: 'decide', to: 'join', label: 'yes', tone: 'muted' },
    { id: 'no', from: 'decide', to: 'done', label: 'no', channel: 'dashed', arrow: 'none' },
    { from: 'join', to: 'done', tone: 'neutral', channel: 'wavy' },
  ],
};

export default spec;
