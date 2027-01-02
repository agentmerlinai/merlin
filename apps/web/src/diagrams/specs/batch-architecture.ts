/* Harnesses assume live timing, so deferred calls run hidden under a frozen VM:
   the reply resumes as if live. The orchestrator's two planes. Worker hosts pull turn-jobs from a
   sharded commodity queue and materialise agents locally — cached root
   plus home delta by digest, nothing live migrates. The host owns the
   route, the snapshot, the credentials, and the agent broker; the
   API server fires lifecycle hooks at external environments the
   profile declares, and knows nothing of what they run;
   the microVM owns one agent loop behind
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
  alt: 'Merlin applies your operator routing policy — declared provider, model, API tier, and cache lifetime — through one host egress point, with zero standing secrets in the guest. Harnesses expect live timing, so deferred calls hide under a frozen VM: freeze, run, resume as if live. Targets and fallbacks come from your policy file, never from a learned router. Your external OCI registry is the source of the image. The host pulls it by digest into its image cache, converted once and pinned. A microVM, from the per-OS backend driver on the host, runs that image on a shared read-only root in its guest OS — home fully writable, temp capped — beside an agent loop and a localhost proxy. The image config blocks the built-in spawner of the harness and registers orchestrator MCP tools instead, named by a per-image profile. The proxy sends compatible requests to the host policy gateway, which sends the call to the declared provider, model, and API tier (live or deferred such as Batch or Flex) and suspends the VM to the snapshot store as a snapshot sealed with its private home disk; the shared read-only root is never duplicated into the snapshot. Scale is a fleet pulling one queue: idle hosts claim turn-jobs from one shared queue, materialise each agent locally from the cached root plus the home delta fetched by digest, run to the turn boundary, publish the new delta, and ack — the queue owns leases and retries, workers coordinate nothing. Dependencies are desired-state records ensured idempotently: root cached, credential minted, external environment prepared. A tool call crosses the same proxy over the control channel to the host agent broker, which spins up a full VM per child, freezes a waiting parent, and stores the exit record before the parent resumes. The guest carries placeholder credentials only; the host credential proxy replaces them with operator-configured credentials for configured external services. External environments sit outside Merlin entirely: the API server sends lifecycle hooks — prepare, pause, resume, drain, teardown — as the managed agent lifecycle changes, and the environment’s owner acts on them in its own systems. Merlin keeps no knowledge of what runs there; a child inherits declared environments narrow-only, and a turn-job that needs one is claimable only once it reports prepared.',
  caption: 'The harness sees a live API. Your policy picks the target; frozen time hides deferral.',
  groups: [
    { id: 'vm', title: 'microVM · per-OS driver', meta: 'one agent · isolated', direction: 'RIGHT' },
    { id: 'external', title: 'External registry', meta: 'cloud service · yours', direction: 'RIGHT' },
    { id: 'host', title: 'Executor host', meta: 'portable core · per-OS driver', direction: 'RIGHT' },
    { id: 'provider', title: 'Inference APIs', meta: 'OpenAI / Anthropic compatible', direction: 'RIGHT' },
    { id: 'services', title: 'External services', meta: 'hosts you configure', direction: 'RIGHT' },
    { id: 'storage', title: 'Host disk', meta: 'VM state', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'image', parent: 'vm', title: 'Your Docker image', meta: 'OCI · read-only root', icon: 'puzzle-piece', role: 'agent' },
    { id: 'agent', parent: 'vm', title: 'Agent loop', meta: 'Pi · FreeHand · CLI', icon: 'robot', role: 'agent' },
    { id: 'native', parent: 'vm', title: 'Built-in spawner', meta: 'blocked in image', icon: 'x', role: 'neutral' },
    { id: 'tools', parent: 'vm', title: 'Proxy tools', meta: 'MCP · profile names', icon: 'wrench', role: 'control' },
    { id: 'proxy', parent: 'vm', title: 'Localhost proxy', meta: 'endpoint · control', icon: 'plug', role: 'control' },
    { id: 'registry', parent: 'external', title: 'Your registry', meta: 'any OCI registry', icon: 'download-simple', role: 'control' },
    { id: 'cache', parent: 'host', title: 'Image cache', meta: 'pinned by digest', icon: 'database', role: 'control' },
    { id: 'router', parent: 'host', title: 'Policy gateway', meta: 'match · route · freeze', icon: 'arrows-horizontal', role: 'control' },
    { id: 'credentials', parent: 'host', title: 'Credential proxy', meta: 'host-only secrets', icon: 'key', role: 'control' },
    { id: 'broker', parent: 'host', title: 'Agent broker', meta: 'spawn · wait · cancel', icon: 'git-fork', role: 'control' },
    { id: 'live', parent: 'provider', title: 'Live API', meta: 'immediate', icon: 'lightning', role: 'product' },
    { id: 'batch', parent: 'provider', title: 'Batch API', meta: 'queued', icon: 'database', role: 'product' },
    { id: 'extsvc', parent: 'services', title: 'External services', meta: 'configured hosts', icon: 'arrow-u-up-right', role: 'product' },
    { id: 'snapshot', parent: 'storage', title: 'Snapshot store', meta: 'snapshot + home disk', icon: 'hard-drive', role: 'control' },
    { id: 'extenv', parent: 'services', title: 'Hook-driven envs', meta: 'yours · external', icon: 'database', role: 'product' },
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
    { from: 'router', to: 'batch', label: 'deferred' },
    { from: 'router', to: 'snapshot', label: 'suspend', channel: 'dashed' },
    { from: 'proxy', to: 'broker', label: 'spawn / wait / cancel' },
    { from: 'broker', to: 'image', label: 'new VM per child', channel: 'dashed' },
    { from: 'broker', to: 'snapshot', label: 'freeze parent', channel: 'dashed' },
    { from: 'broker', to: 'extenv', label: 'lifecycle hooks', channel: 'dashed' },
  ],
};

export default spec;
