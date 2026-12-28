/* The limit that isolation does not close: an agent's diff, report, or
   session summary is inert data inside its own VM and an instruction the
   moment a reviewer, merger, or peer agent reads it. Kernels isolate
   execution, not trust in artifacts. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'work-product-trust',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'md',
  alt: 'An agent in its own microVM writes a work product: a diff, report, or session summary. Inside the VM the artifact is inert data. Outside, a human reviewer and a peer agent in another microVM read it; both must treat it as untrusted input, by the same rule as tool output. Kernels isolate execution, not trust in artifacts.',
  caption: 'Kernels isolate execution, not trust in artifacts. A diff, report, or summary stays data inside its VM and becomes an instruction when a reader trusts it.',
  nodes: [
    { id: 'agent', title: 'Agent VM', meta: 'own kernel · steered', icon: 'robot', role: 'agent' },
    { id: 'product', title: 'Work product', meta: 'diff · report', icon: 'file-text', role: 'neutral' },
    { id: 'reviewer', title: 'Reviewer', meta: 'human gate', icon: 'user', role: 'human' },
    { id: 'peer', title: 'Peer agent', meta: 'another microVM', icon: 'robot', role: 'agent' },
  ],
  edges: [
    { from: 'agent', to: 'product', label: 'writes diff · report · summary' },
    { from: 'product', to: 'reviewer', label: 'untrusted input' },
    { from: 'product', to: 'peer', label: 'untrusted input' },
  ],
};

export default spec;
