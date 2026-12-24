/* The orchestrator's two planes. The host owns the route, the snapshot, the
   credentials, and the agent broker; the microVM owns one agent loop behind
   a stable localhost proxy that carries placeholders only. The image config
   blocks the harness's built-in spawner and registers profile-named
   orchestrator tools in its place; tool calls cross the same guest proxy
   over the control channel to the host broker, which spins up a full VM per
   child and freezes a waiting parent. The provider serves either the live
   or the batch API, and configured external services receive real
   credentials from the host credential proxy. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-architecture',
  kind: 'architecture',
  direction: 'DOWN',
  size: 'md',
  alt: 'Your external OCI registry is the source of the image. The host pulls it by digest into its image cache, converted once and pinned. A microVM, from the per-OS backend driver on the host, runs that image unchanged in its guest OS, beside an agent loop and a localhost proxy. The image config blocks the built-in spawner of the harness and registers orchestrator MCP tools instead, named by a per-image profile. The proxy sends compatible requests to the host cost router, which chooses the live API or the batch API and suspends the VM to the snapshot store as a snapshot sealed with its cloned disk. A tool call crosses the same proxy over the control channel to the host agent broker, which spins up a full VM per child, freezes a waiting parent, and stores the exit record before the parent resumes. The guest carries placeholder credentials only; the host credential proxy replaces them with operator-configured credentials for configured external services.',
  caption: 'Your image runs unchanged. The host owns the price, the route, and the freeze.',
  groups: [
    { id: 'vm', title: 'microVM · per-OS driver', meta: 'one agent · isolated', direction: 'RIGHT' },
    { id: 'external', title: 'External registry', meta: 'cloud service · yours', direction: 'RIGHT' },
    { id: 'host', title: 'Executor host', meta: 'portable core · per-OS driver', direction: 'RIGHT' },
    { id: 'provider', title: 'Inference APIs', meta: 'OpenAI / Anthropic compatible', direction: 'RIGHT' },
    { id: 'services', title: 'External services', meta: 'hosts you configure', direction: 'RIGHT' },
    { id: 'storage', title: 'Host disk', meta: 'VM state', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'image', parent: 'vm', title: 'Your Docker image', meta: 'OCI · runs unchanged', icon: 'puzzle-piece', role: 'agent' },
    { id: 'agent', parent: 'vm', title: 'Agent loop', meta: 'Pi · FreeHand · CLI', icon: 'robot', role: 'agent' },
    { id: 'native', parent: 'vm', title: 'Built-in spawner', meta: 'blocked in image', icon: 'x', role: 'neutral' },
    { id: 'tools', parent: 'vm', title: 'Proxy tools', meta: 'MCP · profile names', icon: 'wrench', role: 'control' },
    { id: 'proxy', parent: 'vm', title: 'Localhost proxy', meta: 'endpoint · control', icon: 'plug', role: 'control' },
    { id: 'registry', parent: 'external', title: 'Your registry', meta: 'any OCI registry', icon: 'download-simple', role: 'control' },
    { id: 'cache', parent: 'host', title: 'Image cache', meta: 'pinned by digest', icon: 'database', role: 'control' },
    { id: 'router', parent: 'host', title: 'Cost router', meta: 'trap · price · choose', icon: 'arrows-horizontal', role: 'control' },
    { id: 'credentials', parent: 'host', title: 'Credential proxy', meta: 'host-only secrets', icon: 'key', role: 'control' },
    { id: 'broker', parent: 'host', title: 'Agent broker', meta: 'spawn · wait · cancel', icon: 'git-fork', role: 'control' },
    { id: 'live', parent: 'provider', title: 'Live API', meta: 'immediate', icon: 'lightning', role: 'product' },
    { id: 'batch', parent: 'provider', title: 'Batch API', meta: 'queued', icon: 'database', role: 'product' },
    { id: 'extsvc', parent: 'services', title: 'External services', meta: 'configured hosts', icon: 'arrow-u-up-right', role: 'product' },
    { id: 'snapshot', parent: 'storage', title: 'Snapshot store', meta: 'snapshot + disk clone', icon: 'hard-drive', role: 'control' },
  ],
  edges: [
    { from: 'registry', to: 'cache', label: 'pull by digest', channel: 'dashed' },
    { from: 'cache', to: 'image' },
    { from: 'image', to: 'agent' },
    { from: 'image', to: 'native', label: 'config: spawner off', channel: 'dashed' },
    { from: 'native', to: 'tools', label: 'replaced by', channel: 'dashed' },
    { from: 'agent', to: 'tools', label: 'tool call' },
    { from: 'tools', to: 'proxy', label: 'control call' },
    { from: 'agent', to: 'proxy', label: 'placeholder credential' },
    { from: 'proxy', to: 'router', label: 'compatible call' },
    { from: 'proxy', to: 'credentials', label: 'substitution' },
    { from: 'credentials', to: 'extsvc', label: 'real credential' },
    { from: 'router', to: 'live', label: 'live' },
    { from: 'router', to: 'batch', label: 'batch' },
    { from: 'router', to: 'snapshot', label: 'suspend', channel: 'dashed' },
    { from: 'proxy', to: 'broker', label: 'spawn / wait / cancel' },
    { from: 'broker', to: 'image', label: 'new VM per child', channel: 'dashed' },
    { from: 'broker', to: 'snapshot', label: 'freeze parent', channel: 'dashed' },
  ],
};

export default spec;
