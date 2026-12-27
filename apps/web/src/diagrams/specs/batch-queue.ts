/* The waiting room. Turn-jobs wait on a sharded commodity queue in any
   number and cost no RAM; idle worker hosts claim them and materialise
   the agent locally, so peak RAM is capped by pool slots, never by queue
   length. Publishing the new home delta and acking returns the agent to
   the queue for its next turn, drawn as a terminal tile so the drawing
   stays one downward chain. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-queue',
  kind: 'flow',
  direction: 'DOWN',
  size: 'md',
  alt: 'Turn-jobs wait on a sharded queue in any number, using no RAM. An idle worker host claims the next job and materialises its agent locally — cached read-only root plus home delta fetched by digest; nothing live moves between hosts. At most 50 run at once per pool, each using 512 MiB, so agent peak RAM is 50 × 512 MiB = 25 GiB, however long the queue grows. External environments live outside this accounting: the API server’s lifecycle hooks prepare them before an agent claims work that needs them, and a turn-job waits until the environment reports prepared. Disk use grows with the queue, one frozen snapshot per waiting agent. When a running agent finishes it is done; when it freezes again it publishes its new home delta, acks, and returns to the queue.',
  caption: 'Waiting turn-jobs cost disk, not RAM. Idle worker hosts pull the next job — nothing migrates.',
  groups: [
    { id: 'band', title: 'Shard queue · pull', direction: 'DOWN' },
  ],
  nodes: [
    { id: 'entry', title: 'Turn-jobs', meta: 'delta digest · deps', icon: 'users-three', role: 'product', parent: 'band' },
    { id: 'queue', title: 'Shard queue', meta: 'queue · no RAM', icon: 'database', role: 'control', parent: 'band' },
    { id: 'slots', title: 'Idle worker host?', shape: 'diamond', icon: 'plug', role: 'control', parent: 'band' },
    { id: 'running', title: 'Running', meta: '512 MiB each', icon: 'robot', role: 'agent', parent: 'band' },
    { id: 'done', title: 'Done', meta: 'finished', icon: 'check-circle', role: 'product', parent: 'band' },
    { id: 'freeze', title: 'Publish & ack', meta: 'back to queue', icon: 'hard-drive', role: 'control', parent: 'band' },
  ],
  edges: [
    { from: 'entry', to: 'queue' },
    { from: 'queue', to: 'slots' },
    { from: 'slots', to: 'running', label: 'claim — materialise locally' },
    { from: 'slots', to: 'queue', label: 'no idle host — stay queued', loop: true, channel: 'dashed' },
    { from: 'running', to: 'done' },
    { from: 'running', to: 'freeze' },
  ],
};

export default spec;
