/* Galahad is the Rust agent loop compiled into the caller's OCI image, running
   inside Merlin's guest microVM. Galahad owns no child-agent fork/join: code-level
   fan-out delegates to the host broker over the in-guest proxy, model calls use
   a keyless guest client with credentials swapped host-side, and sealing
   happens only at the inference boundary. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'galahad-merlin-fit',
  kind: 'architecture',
  direction: 'DOWN',
  size: 'md',
  alt: 'The caller Docker or OCI image runs inside a Merlin guest microVM, and the Galahad Rust agent loop compiled into that image runs in the guest. Galahad code-level fan-out delegates fork and join to the Merlin host broker through the in-guest proxy control port carrying MCP profile-named orchestrator tools; Galahad runs no local child-agent join set. Model calls leave through a keyless guest client to the host inference proxy, which swaps in the real credential because the guest holds placeholders only. At the inference boundary the host snapshot store seals guest memory, devices, private home disk, and the recorded pending inference call, with completed tools never re-run and external effects unknown after resume. Tool effects reach external services through the host credential proxy with real credentials, and the external service dedupes them by the idempotency key Galahad supplies.',
  caption: 'Galahad proposes inside the guest. Merlin owns the credentials, the snapshot, and the spawn.',
  groups: [
    { id: 'guest', title: 'Guest microVM', direction: 'RIGHT', size: 'lg' },
    { id: 'host', title: 'Merlin host', meta: 'trusted · owns secrets', direction: 'RIGHT' },
    { id: 'outside', title: 'Outside Merlin', meta: 'granted egress only', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'image', parent: 'guest', title: 'Docker image', meta: 'OCI · read-only root', icon: 'puzzle-piece', role: 'agent' },
    { id: 'galahad', parent: 'guest', title: 'Galahad agent loop', meta: 'Rust · in guest', icon: 'robot', role: 'agent' },
    { id: 'proxy', parent: 'guest', title: 'Control proxy', meta: 'vsock · MCP tools', icon: 'plug', role: 'control' },
    { id: 'client', parent: 'guest', title: 'Keyless client', meta: 'no guest secrets', icon: 'key', role: 'control' },
    { id: 'broker', parent: 'host', title: 'Host broker', meta: 'spawn · wait · stop', icon: 'git-fork', role: 'product' },
    { id: 'infproxy', parent: 'host', title: 'Inference proxy', meta: 'swaps credentials', icon: 'shield-check', role: 'product' },
    { id: 'credproxy', parent: 'host', title: 'Credential proxy', meta: 'host-only secrets', icon: 'key', role: 'product' },
    { id: 'snapshot', parent: 'host', title: 'Snapshot store', meta: 'inference-boundary', icon: 'hard-drive', role: 'product' },
    { id: 'model', parent: 'outside', title: 'Model provider', meta: 'host-held credential', icon: 'lightning', role: 'classifier' },
    { id: 'extsvc', parent: 'outside', title: 'External service', meta: 'dedupes by key', icon: 'arrow-u-up-right', role: 'product' },
  ],
  edges: [
    { from: 'image', to: 'galahad' },
    { from: 'galahad', to: 'proxy', label: 'broker tools' },
    { from: 'galahad', to: 'client', label: 'model call' },
    { from: 'proxy', to: 'broker', label: 'spawn request' },
    { from: 'client', to: 'infproxy', label: 'keyless call' },
    { from: 'infproxy', to: 'model', label: 'real credential' },
    { from: 'proxy', to: 'credproxy', label: 'tool egress' },
    { from: 'credproxy', to: 'extsvc', label: 'real credential' },
  ],
};

export default spec;
