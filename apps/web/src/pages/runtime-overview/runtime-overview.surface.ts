import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { paragraph, prose, section } from '../runtime-helpers';

/* Runtime architecture: why each building block exists, and where it sits
   in the diagram. Deep pages carry mechanism. The story is causal, not a
   parts list: harnesses assume live timing and would time out on a batch
   wait, so time-freeze makes batch look live; only a VM freezes reliably,
   so microVMs are required, and the same VM carries isolation and host-side credentials; host-side egress
   interception then makes routing and credential substitution possible, and
   the router's savings are proven on the routing & cost page. Section eyebrows
   repeat child labels verbatim, so the
   shell rail drops them instead of naming one destination twice. Section
   icons reuse the diagram's node glyphs, so a heading and its diagram node
   read as the same object. */

export const runtimeOverview = defineNestedSurface({
  id: 'runtime',
  frame: 'document',
  root: {
    id: 'page',
    type: 'PageFrame',
    props: {},
    children: [
      {
        id: 'top',
        type: 'PageHeader',
        props: {
          id: 'top',
          level: 1,
          title: 'Runtime architecture',
          lead: 'Deadline-tolerant, resumable agent work is slack Merlin spends on Batch pricing, density beyond RAM, and zero standing secrets. Harnesses are built for the live API: a batch reply can take hours and times them out. Merlin freezes the whole microVM — clocks included — while batch runs underneath, then resumes and delivers the reply as if live: same format, same timing, harness never learns. Only a VM freezes this reliably, so microVMs are required. Frozen agents need a queue, a spawner, and host state underneath.',
        },
        children: [],
      },
      {
        id: 'batch-architecture',
        type: 'Diagram',
        props: { id: 'batch-architecture' },
        children: [],
      },
      section('freeze-and-resume', 'Freeze, resume', 'Suspend the VM, not the work.', [
        prose('freeze-and-resume-prose', [
          paragraph('A frozen agent is a snapshot plus its private home disk, sealed in the snapshot store on its host. Execution state persists — harness, tools, working state, guest clocks intact. Resume reinstantiates the VM from that snapshot, on the same host, and delivers the batch reply as if live. From inside, nothing changed: that equivalence, not a harness redesign, is what makes a batch-routed call safe to send.'),
          { kind: 'p', runs: ['The freeze cycle, what it enables, and where waiting has limits: ', linkRun('/runtime/freeze-and-resume/', 'Freeze, resume'), '.'] },
        ]),
      ], undefined, 'hard-drive'),
      section('durability', 'Durability', 'Crash the host. Keep the agent.', [
        prose('durability-prose', [
          paragraph('Freeze waits for a planned batch reply. Durability resumes after an unplanned host loss: the snapshot taken at the inference boundary — tools run, next decision not yet made — plus the recorded outbound call. Restore the VM, deliver the recorded reply or replay the pending call verbatim, and the turn continues with no tool re-run and no re-decision. Exactly-once external effects are never claimed; an effect whose outcome was not recorded stays UNKNOWN. How long the resume point survives is inherited from the host storage tier, from local disk to EBS snapshots. A reclaimed Spot host is the same event, expected: the checkpoint survives on block storage, and another host resumes the agent. Merlin makes the resume point complete. The host decides how long it survives.'),
          { kind: 'p', runs: ['The two halves, the crash sequence, the comparison, and the storage tiers: ', linkRun('/runtime/durability/', 'Durability'), '.'] },
        ]),
      ], undefined, 'arrow-clockwise'),
      section('isolation', 'Isolation', 'Hypervisor boundary. Host-only secrets.', [
        prose('isolation-prose', [
          paragraph('Isolation is a co-equal pillar, not a byproduct: each agent has its own VM and kernel, so a compromised guest reaches neither the host nor neighbouring snapshots. Its snapshot seals one private writable home and references one shared read-only root rather than copying it, and holds no real credential — placeholders only, swapped at the host on the wire.'),
          { kind: 'p', runs: ['What a snapshot seals, what it excludes, and where credentials live: ', linkRun('/runtime/isolation/', 'Isolation'), '.'] },
        ]),
      ], undefined, 'shield-check'),
      section('routing', 'Routing & cost', 'One egress point. The cheaper path, per agent, per turn.', [
        prose('routing-prose', [
          paragraph('The guest calls one localhost endpoint and sees no difference — in format or in timing. The cost router intercepts at the host and measures each agent separately — cache warmth, context size, tool time against the cache TTL — then prices that agent’s own next call. The clearly cheaper permitted path wins; a near-tie stays live. When batch wins, the agent suspends to disk while the call waits and resumes on reply. Routing and credential substitution are the same interception: one traffic-manipulation layer, two policies.'),
          paragraph('Batch offers the lower rate. It does not always give the lower bill. Warmth dies of waiting: a fast loop re-reads its prefix from live cache and beats the discount, while an agent inside a long test suite outlives the TTL, pays the cold log in full, and moves to batch on merit. The same agent can use both paths in one day — measured that way, per turn, not by hope.'),
          { kind: 'p', runs: ['The trap, the scenarios, the break-even rule, and the dated rates with the calculator: ', linkRun('/runtime/routing/#same-agent', 'Routing & cost'), '.'] },
        ]),
      ], undefined, 'arrows-horizontal'),
      section('queueing', 'Queueing', 'Scale is a fleet pulling one queue.', [
        prose('queueing-prose', [
          paragraph('Merlin is single-host software: each agent’s VM lives on one host, and its frozen snapshots stay on that host’s disk. Scale-out is a fleet of Merlin hosts pulling turn-jobs from one shared queue; an idle host claims the next job and runs that turn locally. Agents waiting between turns sit as snapshots under a slot cap — disk, not RAM.'),
          { kind: 'p', runs: ['Leases, triggers, and the two clocks a freeze carries across: ', linkRun('/runtime/queueing/', 'Queueing'), '.'] },
        ]),
      ], undefined, 'users-three'),
      section('spawning', 'Spawning', 'A child agent is a new VM, not a thread.', [
        prose('spawning-prose', [
          paragraph('A child that must wait, resume, or bill separately cannot share its parent’s freeze unit. Delegation therefore crosses to the host broker, which starts a full VM per child while the parent waits frozen. The parent resumes from snapshot when the child exits.'),
          { kind: 'p', runs: ['The blocked built-in spawner and the orchestrator tools: ', linkRun('/runtime/spawning/', 'Spawning'), '.'] },
        ]),
      ], undefined, 'git-fork'),
      section('lifecycle-hooks', 'Lifecycle hooks', 'External environments. Hook-driven, never hosted.', [
        prose('lifecycle-hooks-prose', [
          paragraph('Merlin hosts no environment beyond the agent VM itself. A profile declares the external environments an agent needs; as the managed lifecycle changes — prepare, pause, resume, drain, teardown — the API server fires lifecycle hooks at their endpoints. The owner acts in its own systems and reports status back. Merlin knows nothing of what runs there, and asks for nothing else.'),
          { kind: 'p', runs: ['The hook contract, the status callback, and the failure rules: ', linkRun('/runtime/lifecycle-hooks/', 'Lifecycle hooks'), '.'] },
        ]),
      ], undefined, 'plug'),
      section('tooling', 'Tooling', 'One host. One writer. Every harness invited.', [
        prose('tooling-prose', [
          paragraph('Merlin keeps its state in one SQLite database on the host, and exactly one process writes to it: the API server. The CLI, the MCP adapter, and any harness reach that server — never the database directly — so writes serialize in one place, readers stay unblocked in WAL mode, and a committed transaction lands whole or not at all.'),
          paragraph('The API server is the management surface. The CLI is a thin client over it. The MCP adapter exposes the same operations as tools a harness can discover at runtime, with names and descriptions shaped per image profile to match the delegation tools that harness already speaks. Claude Code calls this `Agent`, with `subagent_type` `Explore`, `Plan`, or `general-purpose`, foreground or `run_in_background`. Codex calls `spawn_agent` and `wait_agent`, and addresses agents by task name. OpenCode calls `task` — `subagent` in current releases — with `general` or `explore`, and resumes by session id. One broker underneath: `spawn`, `wait`, `message`, `stop`. Only names, fields, and labels change.'),
          { kind: 'p', runs: ['State, surfaces, and harness-shaped tool definitions: ', linkRun('/runtime/tooling/', 'Tooling'), '.'] },
        ]),
      ], undefined, 'wrench'),
    ],
  },
});

export default runtimeOverview;
