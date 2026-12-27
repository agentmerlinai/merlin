/* The split. Two rows carry the ownership asymmetry: design shapes the
   contract, execution runs the loop. The role names the owner: human for the
   gates, agent for automated work and the unattended lane. The role owns the
   weight too: human tiles are quiet panels, agent tiles are loud and dashed;
   every tile keeps the same cast. Rows stack (root DOWN) while each row runs
   right, so six stages fit one screen.

   The review loop is a title, not a back edge: a review → run cycle makes ELK
   fold row two into a 440x240 zig-zag and grows the art to 696x468, which
   breaks the row mirror the diagram exists for. A band is a container, so it
   never wears a role tint: the neutral page step and the neutral outline let
   the dash carry the channel while the tiles inside stay the loud marks. The
   handoff tie joins the last gate to the first execution step; ELK lays each
   band in its own run, and the parent run routes the tie between the two band
   ports, outside both band frames. On a narrow slot the
   compiler rotates the rows: each band runs down and the two bands stack, so
   the drawing reads as one column of six stages and fits a phone's width.
   The derived key states the meaning once; no caption repeats it in prose. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'process-split',
  kind: 'flow',
  direction: 'DOWN',
  alt: 'Design lane: agents prepare a behavioral spec, milestones, and micro specs, then humans review the presentation and agree on the design. Execution lane: a human checks the spec against main, agents set up and implement, and a human reviews the PR report.',
  groups: [
    {
      id: 'design',
      title: 'Design · humans',
      meta: 'most thinking hours; often longer than building',
      direction: 'RIGHT',
    },
    {
      id: 'execution',
      title: 'Execution · agents',
      meta: 'mostly automated; two human checkpoints',
      direction: 'RIGHT',
      dashed: true,
    },
  ],
  nodes: [
    { id: 'spec', parent: 'design', title: 'Behavioral spec', meta: 'quantitative criteria', icon: 'file-text', role: 'agent' },
    { id: 'milestones', parent: 'design', title: 'Milestones → PRs', meta: 'micro specs · ≤2k', icon: 'git-fork', role: 'agent' },
    { id: 'align', parent: 'design', title: 'HITL · design', meta: 'review clears gaps', icon: 'users-three', role: 'human' },
    { id: 'setup', parent: 'execution', title: 'Spec check', meta: 'HITL · vs main', icon: 'wrench', role: 'human' },
    { id: 'run', parent: 'execution', title: 'Autonomous run', meta: 'one-shot · no look', icon: 'robot', role: 'agent' },
    { id: 'review', parent: 'execution', title: 'PR review loop', meta: 'HITL reads report', icon: 'arrow-clockwise', role: 'human' },
  ],
  edges: [
    { from: 'spec', to: 'milestones' },
    { from: 'milestones', to: 'align' },
    { from: 'setup', to: 'run' },
    { from: 'run', to: 'review' },
    { id: 'handoff', from: 'align', to: 'setup', tone: 'neutral' },
  ],
};

export default spec;
