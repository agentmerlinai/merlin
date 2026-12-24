/* Human-defined inputs jointly guide automated agent convergence. The human
   role owns quiet panels; the agent role owns the loud dashed highlight. Every
   tile keeps the same panel cast. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'process-premise',
  kind: 'flow',
  direction: 'DOWN',
  alt: 'A written standard for good code, a scoped specification, and quantitative checks that humans and agents can both run guide the agent toward high-quality code that meets the intended outcome.',
  nodes: [
    { id: 'bar', title: 'Code standard', meta: 'written quality bar', icon: 'shield-check', role: 'human' },
    { id: 'scope', title: 'Task scope', meta: 'intent → spec', icon: 'file-text', role: 'human' },
    { id: 'proof', title: 'Acceptance checks', meta: 'both can run', icon: 'check-circle', role: 'human' },
    { id: 'merge', title: 'Agent converges', meta: 'quality · intent met', icon: 'robot', role: 'agent' },
  ],
  edges: [
    { from: 'bar', to: 'merge' },
    { from: 'scope', to: 'merge' },
    { from: 'proof', to: 'merge' },
  ],
};

export default spec;
