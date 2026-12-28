/* Networking topology and trust boundary. The guest has no NIC and no
   route out: every workload connection is redirected to a localhost
   TLS-terminating proxy inside the guest, which forwards plaintext plus
   the intended target over a per-VM vsock channel. The proxy in the guest
   is a compatibility shim, not a control — policy, DNS, real credentials
   and upstream TLS live only on the host, which grants declared services
   and fails closed on everything else. Nothing enforced inside the guest
   counts as a control; the host proxy is the single decision point. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-networking',
  kind: 'architecture',
  direction: 'RIGHT',
  size: 'md',
  alt: 'Networking topology: inside the untrusted microVM, every workload connection is redirected to a localhost TLS-terminating proxy. That proxy forwards plaintext and the intended target over a per-VM vsock channel to the host egress proxy. The host proxy resolves names itself, grants only destinations the agent profile declares, swaps placeholder credentials for real ones only on a granted host, and runs upstream TLS. Ungranted, private, metadata and loopback destinations are denied by default. The guest holds no network interface card and no route out, so no guest traffic reaches the internet except through the host proxy.',
  caption: 'No NIC, no route around. The in-guest proxy terminates TLS and forwards plaintext over vsock; the host proxy alone decides — grant, swap, or deny.',
  groups: [
    { id: 'guest', title: 'Guest microVM', meta: 'untrusted · no NIC', direction: 'RIGHT' },
    { id: 'channel', title: 'vsock channel', meta: 'per-VM · VM-authenticated', direction: 'RIGHT' },
    { id: 'host', title: 'Host', meta: 'trusted base · policy + keys', direction: 'RIGHT' },
    { id: 'provider', title: 'Destinations', meta: 'granted per agent · deny otherwise', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'workload', parent: 'guest', title: 'Workload', meta: 'your OCI image', icon: 'robot', role: 'agent' },
    { id: 'capture', parent: 'guest', title: 'Capture', meta: 'redirects all TCP', icon: 'arrow-u-up-right', role: 'neutral' },
    { id: 'guest-proxy', parent: 'guest', title: 'In-guest proxy', meta: 'localhost · TLS shim', icon: 'plug', role: 'neutral' },
    { id: 'vsock', parent: 'channel', title: 'vsock', meta: 'no guest NIC needed', icon: 'arrows-horizontal', role: 'control' },
    { id: 'host-proxy', parent: 'host', title: 'Host egress proxy', meta: 'policy · key swap', icon: 'shield-check', role: 'control' },
    { id: 'services', parent: 'provider', title: 'Granted services', meta: 'granted HTTPS egress', icon: 'lightning', role: 'product' },
    { id: 'denied', parent: 'provider', title: 'Denied', meta: 'private · ungranted', icon: 'x', role: 'neutral' },
  ],
  edges: [
    { from: 'workload', to: 'capture', label: 'all TCP' },
    { from: 'capture', to: 'guest-proxy', label: 'redirected to localhost' },
    { from: 'guest-proxy', to: 'vsock', label: 'plaintext + target identity' },
    { from: 'vsock', to: 'host-proxy', label: 'per-VM channel' },
    { from: 'host-proxy', to: 'services', label: 'granted host · real credential' },
    { from: 'host-proxy', to: 'denied', label: 'denied by default', channel: 'dashed' },
  ],
};

export default spec;
