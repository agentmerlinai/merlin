/* One card per semantic role. The role owns the label, channel, and weight;
   the drawing derives its key from the same records. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'doc-roles',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'md',
  alt: 'Six cards show every semantic role in order: neutral, control, human, agent, product, and classifier.',
  caption: 'Every role names one owner. The key derives from the roles the drawing uses.',
  nodes: [
    { id: 'neutral', title: 'Neutral', meta: 'no role claim', role: 'neutral' },
    { id: 'control', title: 'Control', meta: 'code owns it', role: 'control' },
    { id: 'human', title: 'Human', meta: 'human-owned', role: 'human' },
    { id: 'agent', title: 'Agent', meta: 'agent-owned', role: 'agent' },
    { id: 'product', title: 'Product', meta: 'system object', role: 'product' },
    { id: 'classifier', title: 'Classifier', meta: 'model call', role: 'classifier' },
  ],
  edges: [
    { from: 'neutral', to: 'control' },
    { from: 'control', to: 'human' },
    { from: 'human', to: 'agent' },
    { from: 'agent', to: 'product' },
    { from: 'product', to: 'classifier' },
  ],
};

export default spec;
