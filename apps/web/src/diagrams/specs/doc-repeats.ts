/* Parallel and sequential repeats, fork and join junctions, and a top-level
   stop marker. The fork caps the concurrent sweep; the round band repeats as
   one unit. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'doc-repeats',
  kind: 'flow',
  direction: 'DOWN',
  size: 'sm',
  alt: 'A start stop feeds a parallel gate sweep between fork and join junctions, then a sequential round band runs before the done terminal.',
  caption: 'A fork and join bracket parallel work; a repeated band repeats as one unit; a stop names where the chain ends.',
  groups: [
    { id: 'sweep', title: 'Parallel sweep · ≤4 live', direction: 'RIGHT' },
    {
      id: 'rounds',
      title: 'Rounds',
      meta: 'sequential · per area',
      direction: 'RIGHT',
      repeat: { mode: 'sequential', of: 'area group', limit: 3 },
    },
  ],
  nodes: [
    { id: 'start', title: 'Start', shape: 'stadium', role: 'control', stop: 'input stops here' },
    { id: 'stage', parent: 'sweep', title: 'Stage', meta: 'sync', icon: 'git-branch', role: 'control' },
    { id: 'fork', parent: 'sweep', title: 'Gate sweep', shape: 'fork', repeat: { mode: 'parallel', of: 'gate × pass', limit: 4 } },
    { id: 'sweep-a', parent: 'sweep', title: 'Gate sweep', meta: 'gate × pass', icon: 'shield-check', role: 'agent' },
    { id: 'sweep-b', parent: 'sweep', title: 'Gate sweep', meta: 'gate × pass', icon: 'shield-check', role: 'agent' },
    { id: 'join', parent: 'sweep', title: 'Join sweep', shape: 'join' },
    { id: 'plan', parent: 'rounds', title: 'Plan', meta: 'one unit', icon: 'list-numbers', role: 'control' },
    { id: 'apply', parent: 'rounds', title: 'Apply', meta: 'in order', icon: 'wrench', role: 'agent' },
    { id: 'done', title: 'Done', shape: 'stadium', role: 'control' },
  ],
  edges: [
    { from: 'stage', to: 'fork' },
    { from: 'fork', to: 'sweep-a' },
    { from: 'fork', to: 'sweep-b' },
    { from: 'sweep-a', to: 'join' },
    { from: 'sweep-b', to: 'join' },
    { from: 'plan', to: 'apply' },
    { from: 'start', to: 'sweep' },
    { from: 'sweep', to: 'rounds' },
    { from: 'rounds', to: 'done' },
  ],
};

export default spec;
