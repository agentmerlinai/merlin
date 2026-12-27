/* Lifecycle hooks. Merlin manages the agent lifecycle and nothing beyond
   it: the API server fires an async hook at the declared endpoint as the
   lifecycle changes, the owner acts in its own systems, and a status
   callback closes the loop. Merlin never learns what runs inside. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-lifecycle-hooks',
  kind: 'flow',
  direction: 'DOWN',
  size: 'md',
  alt: 'The managed agent lifecycle changes — an agent starts, freezes, resumes, or finishes. For each external environment the profile declares, the API server sends a lifecycle hook: prepare, pause, resume, drain, or teardown. The hook is asynchronous and idempotent: a duplicate delivery changes nothing. The environment’s owner acts in its own systems — Merlin hosts nothing there and knows nothing of what runs inside — then calls back with status. Merlin records the reported state against the desired state. An agent whose turn needs a prepared environment is claimable only when the callback reports that environment prepared at the current generation; a paused environment resumes the same way, and teardown completes only when the owner confirms the environment is gone.',
  caption: 'Merlin fires the hook. Your systems do the rest.',
  groups: [
    { id: 'band', title: 'Lifecycle hooks · async', direction: 'DOWN' },
  ],
  nodes: [
    { id: 'lifecycle', title: 'Agent lifecycle', meta: 'Merlin decides', icon: 'robot', role: 'agent', parent: 'band' },
    { id: 'hook', title: 'Lifecycle hook', meta: 'async · idempotent', icon: 'plug', role: 'control', parent: 'band' },
    { id: 'env', title: 'Your endpoint', meta: 'your systems act', icon: 'database', role: 'product', parent: 'band' },
    { id: 'status', title: 'Status callback', meta: 'prepared · gone', icon: 'check-circle', role: 'control', parent: 'band' },
    { id: 'ready', title: 'Agent claimable', meta: 'current generation', icon: 'users-three', role: 'product', parent: 'band' },
  ],
  edges: [
    { from: 'lifecycle', to: 'hook', label: 'state change' },
    { from: 'hook', to: 'env', label: 'prepare → teardown' },
    { from: 'env', to: 'status', label: 'acts, then reports' },
    { from: 'status', to: 'ready', label: 'desired state reached' },
  ],
};

export default spec;
