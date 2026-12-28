/* The trust-boundary map. Assume the agent is steered by hostile text it
   reads: one microVM holds one agent behind its own kernel, and every exit
   crosses the host proxy — granted services only, denied by default. Your
   Docker image runs unchanged on a shared read-only root; the writable
   home is private per agent and seals into the freeze snapshot, hostile
   state included. Real credentials stay at the host and swap in on the
   wire. Each boundary tile opens its attack path, boundary, and residual
   risk in the page inspector (surface details keyed by node id). */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-isolation',
  kind: 'architecture',
  direction: 'RIGHT',
  size: 'md',
  alt: 'Assume the agent is steered by hostile text it reads: an issue, repository file, tool output, or peer artifact enters the microVM as work. Its boundary isolates it: one microVM runs one agent behind its own kernel, with a shared read-only root pulled by digest and a private writable home disk. The guest has no direct network path out; all traffic crosses the host proxy, which grants only configured services and swaps in real credentials on the wire for allowed hosts. When the agent freezes, memory plus the private home seal into a snapshot, hostile state included; the shared root is referenced, not copied, and no real secret is sealed. Reach is bounded; intent is not policed.',
  caption: 'Own kernel, one exit, no live secret at rest. Hostile text is read as work; reach is bounded, intent is not policed. The snapshot seals the private home — hostile state included — references the shared root, and holds no real credential.',
  groups: [
    { id: 'registry', title: 'Your registry', meta: 'any OCI registry', direction: 'RIGHT' },
    { id: 'vm', title: 'microVM', meta: 'one agent · own kernel', direction: 'RIGHT' },
    { id: 'host', title: 'Host boundary', meta: 'credentials · disk', direction: 'RIGHT' },
    { id: 'provider', title: 'Allowed services', meta: 'granted per agent · deny otherwise', direction: 'RIGHT' },
    { id: 'store', title: 'Snapshot store', meta: 'sealed on freeze', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'text', title: 'Hostile text', meta: 'issue · repo · tool', icon: 'file-text', role: 'neutral' },
    { id: 'image', parent: 'registry', title: 'Your image', meta: 'unchanged · by digest', icon: 'puzzle-piece', role: 'product' },
    { id: 'agent', parent: 'vm', title: 'Agent loop', meta: 'your harness', icon: 'robot', role: 'agent' },
    { id: 'kernel', parent: 'vm', title: 'Own kernel', meta: 'escape boundary', icon: 'shield-check', role: 'control' },
    { id: 'root', parent: 'vm', title: 'Read-only root', meta: 'shared · never written', icon: 'database', role: 'control' },
    { id: 'home', parent: 'vm', title: 'Private home', meta: 'writable · per agent', icon: 'hard-drive', role: 'control' },
    { id: 'proxy', parent: 'host', title: 'Localhost proxy', meta: 'only exit', icon: 'key', role: 'control' },
    { id: 'api', parent: 'provider', title: 'Model API', meta: 'live or batch', icon: 'lightning', role: 'product' },
    { id: 'services', parent: 'provider', title: 'Git · registries', meta: 'granted HTTPS egress', icon: 'git-fork', role: 'product' },
    { id: 'snapshot', parent: 'store', title: 'Frozen snapshot', meta: 'memory + home sealed', icon: 'hard-drive', role: 'control' },
  ],
  edges: [
    { from: 'text', to: 'vm', label: 'untrusted text · read as work' },
    { from: 'image', to: 'root', label: 'pull by digest' },
    { from: 'agent', to: 'proxy', label: 'all traffic · placeholder call' },
    { from: 'proxy', to: 'api', label: 'real credential · allowed host' },
    { from: 'proxy', to: 'services', label: 'granted only' },
    { from: 'home', to: 'snapshot', label: 'sealed on freeze', channel: 'dashed' },
  ],
};

export default spec;
