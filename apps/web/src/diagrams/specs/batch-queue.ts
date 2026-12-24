/* The waiting room. Frozen agents sit on disk in any number and cost no RAM;
   resume is gated by 50 running slots, so peak RAM is capped by the gate,
   never by the queue length. Freezing again returns an agent to the disk
   queue, drawn as a terminal tile so the drawing stays one downward chain. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-queue',
  kind: 'flow',
  direction: 'DOWN',
  size: 'md',
  alt: 'Frozen agents wait on disk in a queue of any length, using no RAM. Resume needs a free slot: at most 50 run at once, each using 512 MiB, so peak RAM is 50 × 512 MiB = 25 GiB however long the queue grows. Disk use grows with the queue, one frozen snapshot per waiting agent. When a running agent finishes it is done; when it freezes again it goes back to the disk queue. A new agent resumes only as slots free.',
  caption: 'Waiting agents cost disk, not RAM. At most 50 resume at a time — a slot must free first.',
  groups: [
    { id: 'band', title: 'Batch queue', direction: 'DOWN' },
  ],
  nodes: [
    { id: 'entry', title: 'New agents', icon: 'users-three', role: 'product', parent: 'band' },
    { id: 'queue', title: 'Frozen queue', meta: 'on disk · no RAM', icon: 'database', role: 'control', parent: 'band' },
    { id: 'slots', title: '50 slots free?', shape: 'diamond', icon: 'git-fork', role: 'control', parent: 'band' },
    { id: 'running', title: 'Running', meta: '512 MiB each', icon: 'robot', role: 'agent', parent: 'band' },
    { id: 'done', title: 'Done', meta: 'finished', icon: 'check-circle', role: 'product', parent: 'band' },
    { id: 'freeze', title: 'Freeze & requeue', meta: 'back to disk queue', icon: 'hard-drive', role: 'control', parent: 'band' },
  ],
  edges: [
    { from: 'entry', to: 'queue' },
    { from: 'queue', to: 'slots' },
    { from: 'slots', to: 'running', label: 'slot free — resume' },
    { from: 'slots', to: 'queue', label: 'no slot — stay queued', loop: true, channel: 'dashed' },
    { from: 'running', to: 'done' },
    { from: 'running', to: 'freeze' },
  ],
};

export default spec;
