/* Galahad declares parallel child work; it never forks or joins children itself.
   The host broker owns spawn, caps, wait-freeze, exit records, and stop: the
   parent VM freezes on wait so its slot is freed, and child slots are freed
   only after their exit records are stored. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'galahad-broker-fanout',
  kind: 'architecture',
  direction: 'DOWN',
  size: 'md',
  alt: 'The Galahad parent in its guest microVM declares parallel child work and sends it through the in-guest proxy control channel over vsock to the Merlin host broker. The broker owns fork and fan-out: it spawns one child microVM per child under depth, live-node, and parallel-branch caps, and the children run in parallel, each in its own microVM. The parent blocks on the broker wait call, so the parent VM is frozen and its slot freed while children run. Cancellation goes through the broker stop verb to the children. As each child exits, the broker stores its exit record, status inline and large artifacts by reference, before freeing the child slot. Only then is the parent resumed with the joined typed results; the broker owns arbitration, and Galahad implements no local join or quorum loop.',
  caption: 'Galahad asks. The broker forks, freezes the parent on wait, stores exits, then resumes it.',
  groups: [
    { id: 'parent', title: 'Parent microVM', meta: 'Galahad declares work', direction: 'RIGHT' },
    { id: 'host', title: 'Merlin host', meta: 'broker owns lifecycle', direction: 'RIGHT' },
    { id: 'children', title: 'Child microVMs', meta: 'parallel · own kernel', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'galahadparent', parent: 'parent', title: 'Galahad parent', meta: 'declares children', icon: 'robot', role: 'agent' },
    { id: 'proxy', parent: 'parent', title: 'Control proxy', meta: 'vsock · MCP tools', icon: 'plug', role: 'control' },
    { id: 'joined', parent: 'parent', title: 'Joined results', meta: 'typed · resumed', icon: 'check-circle', role: 'agent' },
    { id: 'broker', parent: 'host', title: 'Host broker', meta: 'spawn · wait · stop', icon: 'git-fork', role: 'product' },
    { id: 'exitstore', parent: 'host', title: 'Exit records', meta: 'status · artifact refs', icon: 'database', role: 'product' },
    { id: 'childa', parent: 'children', title: 'Child VM A', meta: 'own kernel · slot', icon: 'robot', role: 'agent' },
    { id: 'childb', parent: 'children', title: 'Child VM B', meta: 'own kernel · slot', icon: 'robot', role: 'agent' },
  ],
  edges: [
    { from: 'galahadparent', to: 'proxy', label: 'declare · wait' },
    { from: 'proxy', to: 'broker', label: 'spawn request' },
    { from: 'broker', to: 'childa', label: 'fork A' },
    { from: 'broker', to: 'childb', label: 'fork B' },
    { from: 'broker', to: 'childb', label: 'stop', channel: 'dashed' },
    { from: 'childa', to: 'exitstore', label: 'exit record' },
    { from: 'childb', to: 'exitstore' },
    { from: 'exitstore', to: 'joined', label: 'store · resume' },
  ],
};

export default spec;
