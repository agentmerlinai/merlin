/* Nested bands, inherited rungs, a dashed unattended lane, and a handoff
   between sibling nested bands. The outer band sets the small rung; the
   execution lane overrides it. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'doc-bands',
  kind: 'architecture',
  direction: 'DOWN',
  size: 'sm',
  alt: 'A workspace band holds a design band and a dashed execution band. A human approval hands work to the execution lane.',
  caption: 'Bands nest; the nearest rung wins; a dashed band marks an unattended lane.',
  groups: [
    { id: 'workspace', title: 'Workspace', meta: 'two levels · small rung', direction: 'DOWN', size: 'sm' },
    { id: 'design', parent: 'workspace', title: 'Design', direction: 'RIGHT' },
    { id: 'execution', parent: 'workspace', title: 'Execution', meta: 'unattended', direction: 'RIGHT', dashed: true, size: 'md' },
  ],
  nodes: [
    { id: 'intent', parent: 'design', title: 'Intent', meta: 'human', icon: 'pencil-simple', role: 'human' },
    { id: 'approve', parent: 'design', title: 'Approve', meta: 'human gate', icon: 'users-three', role: 'human' },
    { id: 'setup', parent: 'execution', title: 'Setup', meta: 'control', icon: 'wrench', role: 'control' },
    { id: 'run', parent: 'execution', title: 'Run', meta: 'agent work', icon: 'robot', role: 'agent' },
  ],
  edges: [
    { from: 'intent', to: 'approve' },
    { id: 'handoff', from: 'approve', to: 'setup' },
    { from: 'setup', to: 'run' },
  ],
};

export default spec;
