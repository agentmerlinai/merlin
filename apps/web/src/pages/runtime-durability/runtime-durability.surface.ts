import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section, table } from '../runtime-helpers';

/* Durability: a crash is not a wait. Freeze owns the planned pause for a
   batch reply (runtime-freeze-and-resume); this page owns the unplanned
   one — host loss after the snapshot point. The claim stays narrow on
   purpose: no tool re-run, no re-decision. Exactly-once external effects
   are never claimed, here or on the freeze page. How long the resume
   point survives is inherited from the host storage tier, not asserted
   by Merlin. */
export const runtimeDurability = defineNestedSurface({
  id: 'runtime-durability',
  primaryAction: '/runtime/isolation/',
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
          spacing: 'hero',
          eyebrow: 'Runtime · durability',
          title: 'Crash the host. Keep the agent.',
          lead: 'Freeze handles a planned wait: batch runs, the VM sleeps to disk, the reply arrives as if live. Durability handles the unplanned one: the host dies mid-turn. Merlin makes the resume point complete — the whole VM at the inference boundary, plus the recorded outbound call. The host decides how long that point survives. Put the state on storage that outlives the host, and a crashed agent resumes on another machine without re-running a tool or re-making a decision.',
        },
        children: [],
      },
      section('halves', 'Two halves', 'Environment state, and the pending outcome.', [
        prose('halves-prose', [
          paragraph('A resume point is two things, not one. The first half is the environment: guest memory, device state, and the private home disk, sealed as one snapshot. Tools already ran inside the guest; their files, caches and session state are in that disk. The second half is the pending outcome: the outbound inference call the agent is blocked on, recorded at the host boundary before the snapshot is taken.'),
          paragraph('Most resume designs keep only one half. Transcript systems keep the conversation and rebuild the environment around it. VM-snapshot systems keep the environment and lose whatever the agent was waiting on. A crash between the halves is the failure this page exists to close: restore the VM to a point where it waits forever for a reply nobody recorded.'),
        ]),
      ], undefined, 'cube'),
      section('boundary', 'The inference boundary', 'After tools. Before the next decision.', [
        prose('boundary-prose', [
          paragraph('Merlin watches VM traffic at the host, so it can snapshot at the one moment that is always complete: when the agent issues its next inference call and blocks on the reply. Every tool the harness chose has run. Their in-guest side effects are in the sealed disk. No new decision has been made. The snapshot point is therefore a clean cut with nothing in flight inside the guest.'),
          { kind: 'h3', text: 'Batch: swap to disk, wait, resume.' },
          { kind: 'p', runs: ['If the router sends the call to batch, the snapshot doubles as the freeze: the VM swaps to disk while the provider works, and resumes on reply as if live. That cycle is owned by ', linkRun('/runtime/freeze-and-resume/', 'Freeze, resume'), '.'] },
          { kind: 'h3', text: 'Live: keep running, snapshot retained.' },
          paragraph('If the call stays live, the agent keeps running in RAM. The snapshot is not discarded; it is retained as the last complete resume point. A crash before the next inference call returns the agent to that point — tools run since then are not re-run, because from the resume point they never happened. Work done in the guest after the snapshot is lost, and the recorded outcome decides what happens next.'),
        ]),
      ], undefined, 'frame-corners'),
      section('crash', 'Host crash', 'Restore. Replay. Continue.', [
        {
          id: 'crash-steps',
          type: 'NumberedList',
          props: {
            label: 'From host loss to continued turn',
            items: [
              'Detect: the host is gone. The agent’s last snapshot and its recorded outbound call sit on storage that does not depend on that host (see Inherited durability).',
              'Restore: a compatible host reinstantiates the microVM from the sealed snapshot — memory, device state and private home disk together. The agent wakes blocked on its inference reply, exactly as it was.',
              'Deliver or replay: if the reply was recorded before the crash, Merlin injects it and the turn continues. If the call was still pending, Merlin replays the recorded request verbatim — same bytes, same call. No tool re-runs. No decision is re-made.',
              'Continue: the agent proceeds from the response as if the crash were a long pause. Guest clocks behaved as in any freeze; connections to the outside world did not survive, and are re-established (see Queueing).',
            ],
          },
          children: [],
        },
        prose('crash-prose', [
          paragraph('The guarantee is about the agent, not the world. Inside the guest, nothing repeats: no tool executes twice, no model call is re-decided with different inputs. Outside the guest, nothing was ever frozen (see Freeze, resume).'),
        ]),
      ], undefined, 'lightning'),
      section('compare', 'Comparison', 'Others persist state. Merlin persists both halves.', [
        prose('compare-prose', [
          paragraph('Workflow engines persist the agent’s logic and replay it. Cloud agents persist the transcript and rebuild the environment. Snapshot platforms persist the environment and nothing else. Merlin sits at the VM and traffic boundary, so it persists the environment and the pending call together — no deterministic workflow code, no harness cooperation required.'),
        ]),
        table('compare-table', 'How each approach resumes after host loss', ['Approach', 'Persists', 'Resume needs', 'Limit'], [
          ['Merlin', 'VM snapshot at the inference boundary + recorded outbound call', 'A compatible host and surviving snapshot storage', 'External effects are not undone; see Limits'],
          [{ runs: [linkRun('https://docs.temporal.io/workflows', 'Temporal')] }, 'Journal of decisions and recorded activity outcomes', 'Deterministic workflow code, replayed', 'No environment snapshot; code must be replay-safe'],
          [{ runs: [linkRun('https://docs.langchain.com/oss/python/langgraph/persistence', 'LangGraph'), ' / ', linkRun('https://docs.restate.dev/guides/request-lifecycle#6-replay-journal', 'Restate'), ' / ', linkRun('https://docs.dbos.dev/python/programming-guide', 'DBOS')] }, 'Graph checkpoint or journaled step', 'The same graph and step code', 'External effects are not undone by restore'],
          [{ runs: [linkRun('https://github.com/earendil-works/pi/tree/main/packages/durable', 'pi-durable')] }, 'Checkpoint before moving on, in its harness storage', 'That harness and its storage layout', 'Unsafe cut-off tools are reported, not re-run'],
          [{ runs: [linkRun('https://code.claude.com/docs/en/claude-code-on-the-web#environment-expired', 'Cloud Claude'), ' / ', linkRun('https://learn.chatgpt.com/docs/environments/cloud-environments', 'Codex'), ' / ', linkRun('https://docs.github.com/en/copilot/concepts/agents/cloud-agent/about-cloud-agent', 'Copilot')] }, 'Transcript, config and diff', 'Rebuild the environment from the transcript', 'Session caps and resets bound the resume window'],
          [{ runs: [linkRun('https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/snapshot-support.md', 'VM snapshot platforms')] }, 'Guest memory and device state', 'Paired disks and a compatible host', 'Disks are excluded; networking is not preserved'],
        ]),
      ], undefined, 'arrows-horizontal'),
      section('tiers', 'Inherited durability', 'Merlin completes the point. The host tiers its survival.', [
        prose('tiers-prose', [
          { kind: 'p', runs: ['A snapshot on the dying host’s local disk dies with it. Durability is therefore inherited from where the state sits, in three tiers. On EC2, microVMs run under KVM: on bare-metal instances by default, and on ', linkRun('https://aws.amazon.com/ec2/faqs/', 'selected Intel virtual instances'), ' with nested virtualization enabled — verify the feature and ', { code: '/dev/kvm' }, ' before relying on it (', linkRun('https://github.com/firecracker-microvm/firecracker/blob/main/docs/getting-started.md', 'Firecracker on EC2'), '). None of this lengthens survival by itself; the storage tier does.'] },
        ]),
        table('tiers-table', 'Survival by storage tier', ['State sits on', 'Survives', 'Restore'], [
          ['Local disk', 'Process crash and reboot only', 'Same host'],
          ['EBS volume, DeleteOnTermination=false', { runs: ['Instance termination and host loss, same Availability Zone (io2-class volumes rate ', linkRun('https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volume-types.html', '99.999% durability'), ' against single-component failure)'] }, 'Same AZ — detach and reattach, then restore'],
          ['EBS snapshots of that volume', { runs: ['Availability Zone loss — snapshots are ', linkRun('https://docs.aws.amazon.com/ebs/latest/userguide/ebs-snapshots.html', 'incremental and replicated across AZs in S3')] }, 'Any AZ — restore a new volume, then restore the VM'],
        ]),
        prose('tiers-sequence', [
          { kind: 'p', runs: ['The cross-host sequence is strict: pause the VM, ', linkRun('https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/snapshot-support.md', 'snapshot it with synced files'), ', take the EBS snapshot before resuming, else state and disks diverge. Restore then requires a compatible CPU family, kernel direction, hypervisor version and rootfs/kernel image; recorded requests replay with ', linkRun('https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/snapshot-support.md', 'drive overrides'), ' pointing at the same disk contents. ', linkRun('https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/network-for-clones.md', 'Networking is re-established, never preserved.'), ' Compute stays disposable; state stays anchored to block storage.'] },
        ]),
      ], undefined, 'database'),
      section('limits', 'Guarantees and limits', 'No re-run, no re-decision. Not exactly-once.', [
        prose('limits-prose', [
          paragraph('Claimed: after a host crash, the agent resumes from its last inference-boundary snapshot and receives the recorded reply or a verbatim replay of the pending call. No completed tool re-runs. No decision is re-made with different inputs.'),
          paragraph('Not claimed: exactly-once external effects. If a tool called an outside service before the crash and the outcome was never recorded, that outcome is UNKNOWN — it may have happened, partially or in full. Restoring the guest cannot undo the outside world, and Merlin does not pretend otherwise. Idempotency belongs to the external service; Merlin guarantees the agent’s own state, not the world’s.'),
        ]),
        callout('limits-callout', 'Waiting moves cost; it does not erase it.', [
          paragraph('Snapshots consume disk, and each restore takes work on a compatible host. Short waits may be cheaper to keep live. Storage tier, capacity and restore overhead decide how much durability a deployment actually buys.'),
        ]),
      ], undefined, 'shield-check'),
      section('next', 'Next: isolation', 'A complete resume point, sealed properly.', [
        prose('next-prose', [
          { kind: 'p', runs: ['Durability needs the snapshot to be sealed, private and credential-free to be worth restoring anywhere — that boundary is ', linkRun('/runtime/isolation/', 'Isolation'), '. Freeze handles the planned batch wait (', linkRun('/runtime/freeze-and-resume/', 'Freeze, resume'), '); routing decides live versus batch (', linkRun('/runtime/routing/', 'Routing & cost'), '); and the clocks a crash carries across a restore are owned by ', linkRun('/runtime/queueing/', 'Queueing'), '.'] },
        ]),
      ], undefined, 'arrow-right'),
    ],
  },
});

export default runtimeDurability;
