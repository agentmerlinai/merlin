/* The orchestrator's two planes. The host owns the route and the snapshot;
   the microVM owns one agent loop behind a stable localhost proxy; the provider
   serves either the live or the batch API. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-architecture',
  kind: 'architecture',
  direction: 'DOWN',
  size: 'md',
  alt: 'Firecracker microVM holds an agent loop and a localhost proxy. The proxy sends compatible requests to the host cost router, which chooses the live API or the batch API and suspends the VM to the snapshot store.',
  caption: 'The agent speaks one stable local API. The host owns the price, the route, and the freeze.',
  groups: [
    { id: 'vm', title: 'Firecracker microVM', meta: 'one agent · isolated', direction: 'RIGHT' },
    { id: 'host', title: 'Executor host', meta: 'Rust core', direction: 'RIGHT' },
    { id: 'provider', title: 'Inference APIs', meta: 'OpenAI / Anthropic compatible', direction: 'RIGHT' },
    { id: 'storage', title: 'Host disk', meta: 'VM state', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'agent', parent: 'vm', title: 'Agent loop', meta: 'Pi · FreeHand · CLI', icon: 'robot', role: 'agent' },
    { id: 'proxy', parent: 'vm', title: 'Localhost proxy', meta: 'stable endpoint', icon: 'plug', role: 'control' },
    { id: 'router', parent: 'host', title: 'Cost router', meta: 'trap · price · choose', icon: 'arrows-horizontal', role: 'control' },
    { id: 'live', parent: 'provider', title: 'Live API', meta: 'immediate', icon: 'lightning', role: 'product' },
    { id: 'batch', parent: 'provider', title: 'Batch API', meta: 'queued', icon: 'database', role: 'product' },
    { id: 'snapshot', parent: 'storage', title: 'Snapshot store', meta: 'freeze · restore', icon: 'hard-drive', role: 'control' },
  ],
  edges: [
    { from: 'agent', to: 'proxy' },
    { from: 'proxy', to: 'router', label: 'compatible call' },
    { from: 'router', to: 'live', label: 'live' },
    { from: 'router', to: 'batch', label: 'batch' },
    { from: 'router', to: 'snapshot', label: 'suspend', channel: 'dashed' },
  ],
};

export default spec;
