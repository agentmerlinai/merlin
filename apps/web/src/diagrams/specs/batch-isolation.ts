/* The sealed room. The microVM is required so freeze hides the batch wait;
   isolation is its bonus. One microVM holds one agent behind its own kernel.
   Your Docker image runs unchanged on a shared read-only root; the
   writable home is private per agent and seals into the freeze snapshot.
   Real credentials stay at the host and swap in on the wire. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-isolation',
  kind: 'architecture',
  direction: 'RIGHT',
  size: 'md',
  alt: 'The microVM is required so freeze can hide a batch wait behind live timing; isolation is its bonus. Your registry is the source of the image. The host pulls your Docker image by digest onto a shared read-only root. One microVM runs one agent behind its own kernel: the agent loop, your harness, and a private writable home disk. When the agent freezes, memory plus the private home seal into a snapshot; the shared root is referenced, not copied. The hypervisor is the boundary. The agent sends model calls with placeholder credentials; the host swaps in real credentials on the wire and calls the model API.',
  caption: 'MicroVM required for freeze; isolation is its bonus. The snapshot seals the private home, references the shared root, and never holds a real secret.',
  groups: [
    { id: 'registry', title: 'Your registry', meta: 'any OCI registry', direction: 'RIGHT' },
    { id: 'vm', title: 'microVM', meta: 'one agent · own kernel', direction: 'RIGHT' },
    { id: 'host', title: 'Host boundary', meta: 'credentials · disk', direction: 'RIGHT' },
    { id: 'provider', title: 'Model API', meta: 'live or batch', direction: 'RIGHT' },
    { id: 'store', title: 'Snapshot store', meta: 'sealed on freeze', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'image', parent: 'registry', title: 'Your image', meta: 'unchanged · by digest', icon: 'puzzle-piece', role: 'product' },
    { id: 'agent', parent: 'vm', title: 'Agent loop', meta: 'your harness', icon: 'robot', role: 'agent' },
    { id: 'root', parent: 'vm', title: 'Read-only root', meta: 'shared · never written', icon: 'database', role: 'control' },
    { id: 'home', parent: 'vm', title: 'Private home', meta: 'writable · per agent', icon: 'hard-drive', role: 'control' },
    { id: 'proxy', parent: 'host', title: 'Credential proxy', meta: 'swap on the wire', icon: 'key', role: 'control' },
    { id: 'api', parent: 'provider', title: 'Model API', meta: 'one endpoint', icon: 'lightning', role: 'product' },
    { id: 'snapshot', parent: 'store', title: 'Frozen snapshot', meta: 'memory + home sealed', icon: 'hard-drive', role: 'control' },
  ],
  edges: [
    { from: 'image', to: 'root', label: 'pull by digest' },
    { from: 'agent', to: 'proxy', label: 'placeholder call' },
    { from: 'proxy', to: 'api', label: 'real credential' },
    { from: 'home', to: 'snapshot', label: 'sealed on freeze', channel: 'dashed' },
  ],
};

export default spec;
