/* A human writes the intent; the agent prepares three artifacts from it,
   leading to a human approval checkpoint. The design grill is part of
   refining the intent, not the execution grill. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'process-chain',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'sm',
  alt: 'A human writes the intent of the desired change. An agent refines it against the code and industry best practices, then prepares milestones and one micro spec per PR. Humans review and approve the presented chain before execution.',
  nodes: [
    { id: 'intent', title: 'Intent', meta: 'human · behavior', icon: 'pencil-simple', role: 'human' },
    { id: 'spec', title: 'Refine', meta: 'solo · ≤2–3k', icon: 'file-text', role: 'agent' },
    { id: 'milestones', title: 'Milestones', meta: 'coherent order', icon: 'git-fork', role: 'agent' },
    { id: 'micro', title: 'Micro specs', meta: 'one per PR', icon: 'list-numbers', role: 'agent' },
    { id: 'align', title: 'Approve', meta: 'human · deck', icon: 'users-three', role: 'human' },
  ],
  edges: [
    { from: 'intent', to: 'spec' },
    { from: 'spec', to: 'milestones' },
    { from: 'milestones', to: 'micro' },
    { from: 'micro', to: 'align' },
  ],
};

export default spec;
