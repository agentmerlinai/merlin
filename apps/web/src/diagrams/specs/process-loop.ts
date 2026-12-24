/* One round of execution. Bands carry the human entry, the agent loop, the
   review gate, and the exit; three tiles per band at most, because the doc's
   wide slot caps a drawing at four bare tiles. The return tie is a parent-level
   edge between band ports: each band lays out in its own ELK run, and the
   parent run routes the tie with cycle breaking fixed by model order. The
   quiet tiles are the two HITL gates; the loop re-enters at the one-shot
   (9 -> 4). The source of the return tie is the last tile in its band, so the
   wire leaves an edge and never crosses a tile. */
import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'process-loop',
  kind: 'flow',
  direction: 'DOWN',
  size: 'sm',
  alt: 'Prepare: a micro spec is picked, grilled against main by a human, and set up in a worktree. Build: an agent one-shots it, a precommit swarm runs up to 48 hours, and the commit opens a PR with its worktree stats. Review: a PR-review swarm runs up to an hour, and a human inspects the report. Findings return to the one-shot for two to seven rounds. Exit: the cost stats are updated and the PR merges.',
  caption: 'The report is the only input to the next round.',
  groups: [
    {
      id: 'prep',
      title: 'Prepare · steps 1–3',
      direction: 'RIGHT',
    },
    {
      id: 'build',
      title: 'Build · steps 4–6',
      meta: 'the loop re-enters here · 2–7 rounds',
      direction: 'RIGHT',
    },
    {
      id: 'close',
      title: 'Review · steps 7–8',
      meta: 'a human reads the report',
      direction: 'RIGHT',
    },
    {
      id: 'exit',
      title: 'Exit · step 10',
      direction: 'RIGHT',
    },
  ],
  nodes: [
    { id: 'pick', parent: 'prep', title: 'Pick spec', meta: 'step 1', icon: 'list-numbers', role: 'human' },
    { id: 'grill', parent: 'prep', title: 'Spec grill', meta: 'HITL · step 2', icon: 'chat-circle', role: 'human' },
    { id: 'env', parent: 'prep', title: 'Worktree', meta: 'step 3', icon: 'git-branch', role: 'agent' },
    { id: 'shot', parent: 'build', title: 'One-shot', meta: 'step 4 · no look', icon: 'robot', role: 'agent' },
    { id: 'precommit', parent: 'build', title: 'Precommit', meta: 'step 5 · ≤48 h', icon: 'shield-check', role: 'agent' },
    { id: 'pr', parent: 'build', title: 'Commit + PR', meta: 'step 6 · stats', icon: 'git-fork', role: 'agent' },
    { id: 'review', parent: 'close', title: 'PR review', meta: 'step 7 · ≤1 h', icon: 'arrow-clockwise', role: 'agent' },
    { id: 'inspect', parent: 'close', title: 'Inspect', meta: 'HITL · step 8', icon: 'users-three', role: 'human' },
    { id: 'merge', parent: 'exit', title: 'Merge PR', meta: 'step 10 · stats', icon: 'check-circle', role: 'human' },
  ],
  edges: [
    { from: 'pick', to: 'grill' },
    { from: 'grill', to: 'env' },
    { from: 'env', to: 'shot' },
    { from: 'shot', to: 'precommit' },
    { from: 'precommit', to: 'pr' },
    { from: 'pr', to: 'review' },
    { from: 'review', to: 'inspect' },
    { from: 'inspect', to: 'merge' },
    { id: 'repeat', from: 'inspect', to: 'shot', loop: true, channel: 'dashed' },
  ],
};

export default spec;
