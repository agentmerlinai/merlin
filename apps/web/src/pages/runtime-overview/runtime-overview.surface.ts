import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { paragraph, prose, section } from '../runtime-helpers';

/* The runtime architecture. This page owns why each building block exists
   and where it sits in the diagram; the deep pages own how each block works.
   The premise stated before the diagram is mechanism, not promise: the
   hypervisor boundary isolates each agent, freeze/resume makes waiting
   durable, host-side egress interception makes routing and credential
   substitution possible, and the router's savings are earned
   on the cost-model page — no figure appears here. Section eyebrows repeat
   the child labels verbatim, so the shell rail drops them instead of naming
   one destination twice. Section icons reuse the diagram's node glyphs, so a
   heading and its diagram node read as the same object. */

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
          lead: 'Merlin runs each agent in a microVM it can suspend to disk and resume. That capability drives the design. While suspended, an agent waits as a snapshot — disk, not RAM — so a call the router sends to batch can wait without holding a live process. All egress crosses the host, so routing and credential substitution happen outside the guest, transparently; the guest holds placeholders only. Inside the VM: your OCI image, unmodified. In the picture, find the boundary, the freeze, the route, your image, and the hooks at the edge.',
        },
        children: [],
      },
      {
        id: 'batch-architecture',
        type: 'Diagram',
        props: { id: 'batch-architecture' },
        children: [],
      },
      section('isolation', 'Isolation', 'Hypervisor boundary. Host-only secrets.', [
        prose('isolation-prose', [
          paragraph('Each agent has its own VM and kernel; a compromised guest reaches neither the host nor neighbouring guests. The VMM is Firecracker/KVM — the lineage AWS Lambda and Fargate run at scale. The guest holds placeholder credentials only. At egress, the host substitutes the real ones: the host is the trust boundary because it is already the traffic boundary. Inside sits your OCI image, read-only root, writable home.'),
          { kind: 'p', runs: ['The root/home split, the credential swap, and the per-OS backends: ', linkRun('/runtime/isolation/', 'Isolation'), '.'] },
        ]),
      ], undefined, 'shield-check'),
      section('freeze-and-resume', 'Freeze, resume', 'Suspend the VM, not the work.', [
        prose('freeze-and-resume-prose', [
          paragraph('A frozen agent is a snapshot plus its private home disk, sealed in the snapshot store on its host. RAM is released; execution state persists. Resume reinstantiates the VM from that snapshot, on the same host. That is what makes a batch-routed call viable: waiting time is priced in disk, not memory or a compute slot.'),
          { kind: 'p', runs: ['What the snapshot holds, what it deliberately excludes, and the resume contract: ', linkRun('/runtime/freeze-and-resume/', 'Freeze, resume'), '.'] },
        ]),
      ], undefined, 'hard-drive'),
      section('routing', 'Routing', 'One egress point. The cheaper road, per agent.', [
        prose('routing-prose', [
          paragraph('The guest calls one localhost endpoint and sees no difference. The cost router intercepts at the host and measures each agent separately — cache warmth, context size, tool time — then prices that agent’s own next call. The clearly cheaper permitted road wins; a near-tie stays live. When batch wins, the agent suspends to disk while the call waits and resumes on reply. Routing and credential substitution are the same interception: one traffic-manipulation layer, two policies.'),
          { kind: 'p', runs: ['The trap, the signals, the cache exception, and the break-even rule: ', linkRun('/runtime/routing/', 'Routing'), '.'] },
        ]),
      ], undefined, 'arrows-horizontal'),
      section('cost-model', 'Cost model', 'Warm cache can beat the batch discount.', [
        prose('cost-model-prose', [
          paragraph('Batch offers the lower rate. It does not always give the lower bill. If your context is already in the live cache, the next call re-reads it at the cache price — less than the batch rate — and the answer comes back immediately. Batch discounts the whole call, output included, but you wait for it. And waiting has a price of its own: the cache entry can expire while the call sits in the queue.'),
          paragraph('Merlin watches every call the agent makes, in both directions. It knows what is cached, when each entry expires, and what the next call must re-read — so it prices the live road from measured warmth, not hope. Warmth dies of waiting: an agent inside a long test suite outlives the TTL, the prefix expires, and the log that follows is paid in full as ordinary input. Measured that way, batch wins that call on merit. Until then, live and warm usually beats the batch discount.'),
          { kind: 'p', runs: ['Run your workload through the dated rates and the calculator: ', linkRun('/runtime/cost-model/#cost-results', 'Cost model'), '.'] },
        ]),
      ], undefined, 'coins'),
      section('queueing', 'Queueing', 'Scale is a fleet pulling one queue.', [
        prose('queueing-prose', [
          paragraph('Merlin is single-host software: each agent’s VM lives on one host, and its frozen snapshots stay on that host’s disk. Scale-out is a fleet of Merlin hosts pulling turn-jobs from one shared queue; an idle host claims the next job and runs that turn locally. Agents waiting between turns sit as snapshots under a slot cap — disk, not RAM.'),
          { kind: 'p', runs: ['Leases, triggers, and the two clocks a freeze carries across: ', linkRun('/runtime/queueing/', 'Queueing'), '.'] },
        ]),
      ], undefined, 'users-three'),
      section('tooling', 'Tooling', 'One host. One writer. Every harness invited.', [
        prose('tooling-prose', [
          paragraph('Merlin keeps its state in one SQLite database on the host, and exactly one process writes to it: the API server. The CLI, the MCP adapter, and any harness reach that server — never the database directly — so writes serialize in one place, readers stay unblocked in WAL mode, and a committed transaction lands whole or not at all.'),
          paragraph('The API server is the management surface. The CLI is a thin client over it. The MCP adapter exposes the same operations as tools a harness can discover at runtime, with names and descriptions shaped per image profile to match the delegation tools that harness already speaks. Claude Code calls this `Agent`, with `subagent_type` `Explore`, `Plan`, or `general-purpose`, foreground or `run_in_background`. Codex calls `spawn_agent` and `wait_agent`, and addresses agents by task name. OpenCode calls `task` — `subagent` in current releases — with `general` or `explore`, and resumes by session id. One broker underneath: `spawn`, `wait`, `message`, `stop`. Only names, fields, and labels change.'),
          { kind: 'p', runs: ['State, surfaces, and harness-shaped tool definitions: ', linkRun('/runtime/tooling/', 'Tooling'), '.'] },
        ]),
      ], undefined, 'wrench'),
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
    ],
  },
});

export default runtimeOverview;
