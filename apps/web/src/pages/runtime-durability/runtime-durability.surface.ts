import { formatTimeText, linkRun, timeRun } from '../../surfaces/inline';
import { awsNestedVirtualizationUrl, awsSpotTerminationUrl, awsSpotUrl, copilotDocsUrl, firecrackerCloneNetworkUrl, firecrackerGettingStartedUrl, firecrackerSnapshotUrl, gcpNestedVirtualizationUrl, gcpRegionalDiskUrl, gcpSpotUrl, piDurableUrl, spotListDiscountPercent } from '../../data/project.ts';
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
          lead: 'Freeze handles a planned wait: the deferred call runs, the VM sleeps to disk, the reply arrives as if live. Durability handles the unplanned one: the host dies mid-turn. Merlin makes the resume point complete — the whole VM at the inference boundary, plus the recorded outbound call. The host decides how long that point survives. Put the state on storage that outlives the host, and a crashed agent resumes on another machine without re-running a tool or re-making a decision. Routine reclaim is the same event, expected (see Interruptible hosts).',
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
          { kind: 'h3', text: 'Deferred: swap to disk, wait, resume.' },
          { kind: 'p', runs: ['If your routing policy sends the call to a deferred tier, the snapshot doubles as the freeze: the VM swaps to disk while the provider works, and resumes on reply as if live. That cycle is owned by ', linkRun('/runtime/freeze-and-resume/', 'Freeze, resume'), '.'] },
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
          [{ runs: [linkRun(piDurableUrl, 'pi-durable')] }, 'Checkpoint before moving on, in its harness storage', 'That harness and its storage layout', 'Unsafe cut-off tools are reported, not re-run'],
          [{ runs: [linkRun('https://code.claude.com/docs/en/claude-code-on-the-web#environment-expired', 'Cloud Claude'), ' / ', linkRun('https://learn.chatgpt.com/docs/environments/cloud-environments', 'Codex'), ' / ', linkRun(copilotDocsUrl, 'Copilot')] }, 'Transcript, config and diff', 'Rebuild the environment from the transcript', 'Session caps and resets bound the resume window'],
          [{ runs: [linkRun(firecrackerSnapshotUrl, 'VM snapshot platforms')] }, 'Guest memory and device state', 'Paired disks and a compatible host', 'Disks are excluded; networking is not preserved'],
        ]),
      ], undefined, 'arrows-horizontal'),
      section('tiers', 'Inherited durability', 'Merlin completes the point. The host tiers its survival.', [
        prose('tiers-prose', [
          { kind: 'p', runs: ['A snapshot on the dying host’s local disk dies with it. Durability is therefore inherited from where the state sits, in three tiers. On EC2, microVMs run under KVM: on bare-metal instances by default, and on ', linkRun('https://aws.amazon.com/ec2/faqs/', 'selected Intel virtual instances'), ' with nested virtualization enabled — verify the feature and ', { code: '/dev/kvm' }, ' before relying on it (', linkRun(firecrackerGettingStartedUrl, 'Firecracker on EC2'), '). On GCP, microVMs likewise run under KVM, with nested virtualization on supported Linux machine types — verify the CPU flags before relying on it (', linkRun(gcpNestedVirtualizationUrl, 'GCP nested virtualization'), '). None of this lengthens survival by itself; the storage tier does.'] },
        ]),
        table('tiers-table', 'Survival by storage tier', ['State sits on', 'Survives', 'Restore'], [
          ['Local disk', 'Process crash and reboot only', 'Same host'],
          ['EBS volume, DeleteOnTermination=false', { runs: ['Instance termination and host loss, same Availability Zone (io2-class volumes rate ', linkRun('https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volume-types.html', '99.999% durability'), ' against single-component failure)'] }, 'Same AZ — detach and reattach, then restore'],
          ['EBS snapshots of that volume', { runs: ['Availability Zone loss — snapshots are ', linkRun('https://docs.aws.amazon.com/ebs/latest/userguide/ebs-snapshots.html', 'incremental and replicated across AZs in S3')] }, 'Any AZ — restore a new volume, then restore the VM'],
          ['GCP Persistent Disk or Hyperdisk', 'Instance termination (Spot defaults to STOP, so the disk persists)', 'Same zone — attach to a new VM, then restore'],
          ['GCP Regional Persistent Disk or Hyperdisk', { runs: ['Loss of one replica zone — data is ', linkRun(gcpRegionalDiskUrl, 'replicated across two zones in one Region')] }, 'Replica-zone pair — detach and reattach, then restore'],
        ]),
        prose('tiers-sequence', [
          { kind: 'p', runs: ['The cross-host sequence is strict: pause the VM, ', linkRun(firecrackerSnapshotUrl, 'snapshot it with synced files'), ', take the volume snapshot — EBS snapshot on AWS, disk snapshot on GCP — before resuming, else state and disks diverge. Same-volume resume stays inside its limit: one AZ on AWS, the replica-zone pair on GCP. Restore then requires a compatible CPU family, kernel direction, hypervisor version and rootfs/kernel image; recorded requests replay with ', linkRun(firecrackerSnapshotUrl, 'drive overrides'), ' pointing at the same disk contents. ', linkRun(firecrackerCloneNetworkUrl, 'Networking is re-established, never preserved.'), ' Compute stays disposable; state stays anchored to block storage.'] },
        ]),
      ], undefined, 'database'),
      section('interruptible', 'Interruptible hosts', 'Reclaim is a pause, not a failure.', [
        prose('interruptible-prose', [
          { kind: 'p', runs: ['Spot and preemptible instances are the cheapest capacity precisely because the cloud may reclaim them. ', linkRun(awsSpotUrl, `AWS lists EC2 Spot at up to ${spotListDiscountPercent.aws}% off On-Demand`), ' and ', linkRun(gcpSpotUrl, `GCP lists Spot at up to ${spotListDiscountPercent.gcp}% off standard VMs`), ' for many machine types — compute list prices, before checkpoint, storage, replay and fallback costs, so the realized saving depends on pool, Region and workload. For most agents that reclaim is loss. For Merlin it is this page’s host loss, expected and warned: the resume point already sits on storage that outlives the host, so a replacement host restores the agent and the turn continues. No live migration is claimed or needed — the VM never moves; it is restored elsewhere from the snapshot.'] },
        ]),
        table('interruptible-table', 'Reclaim, by cloud', ['Host', 'Warning', 'State survives on', 'Resume'], [
          ['AWS EC2 Spot', { runs: [timeRun(120), ' ', linkRun(awsSpotTerminationUrl, 'termination notice'), ' — poll IMDS or EventBridge'] }, 'EBS volume or EBS snapshot — volume in the same AZ, snapshot in any AZ', 'Replacement host reattaches or restores the volume, then restores the VM'],
          ['GCP Spot', { runs: ['Configure a ', linkRun(gcpSpotUrl, `${formatTimeText({ kind: 'duration', seconds: 120 })} notice`), ' (', timeRun(0), ' is the default); shutdown after it is best-effort'] }, { runs: ['Persistent Disk or Hyperdisk; ', linkRun(gcpRegionalDiskUrl, 'Regional disk'), ' across its two replica zones'] }, 'New VM attaches the disk — the replica pair on Regional — then restores the VM; termination defaults to STOP, so the disk persists'],
        ]),
        prose('interruptible-nested', [
          { kind: 'p', runs: ['Nested virtualization is the gate, on both clouds: selected Intel virtual families on AWS (', linkRun(awsNestedVirtualizationUrl, 'verify the feature and /dev/kvm'), '), supported Linux types on GCP (', linkRun(gcpNestedVirtualizationUrl, 'verify the CPU flags'), '). Whether Spot plus nested is eligible for a given instance type and Region must be verified by launch test — this page does not assert it.'] },
          paragraph('Use the warning to pause, sync and snapshot. Miss it — no notice configured, or notice missed — and resume falls back to the last inference-boundary snapshot: work done in the guest since then is lost, and unrecorded external effects stay UNKNOWN (see Guarantees and limits).'),
        ]),
      ], undefined, 'arrow-clockwise'),
      section('limits', 'Guarantees and limits', 'No re-run, no re-decision. Not exactly-once.', [
        prose('limits-prose', [
          paragraph('Claimed: after a host crash, the agent resumes from its last inference-boundary snapshot and receives the recorded reply or a verbatim replay of the pending call. No completed tool re-runs. No decision is re-made with different inputs.'),
          paragraph('Not claimed: exactly-once external effects. If a tool called an outside service before the crash and the outcome was never recorded, that outcome is UNKNOWN — it may have happened, partially or in full. Restoring the guest cannot undo the outside world, and Merlin does not pretend otherwise. Idempotency belongs to the external service; Merlin guarantees the agent’s own state, not the world’s.'),
          paragraph('Interruptible hosts add no new guarantee. Reclaim uses this same resume point and the same limits: no live migration, no exactly-once external effects, and no resume past the last checkpoint. The warning only decides whether the pause is tidy or abrupt.')
        ]),
        callout('limits-callout', 'Waiting moves cost; it does not erase it.', [
          paragraph('Snapshots consume disk, and each restore takes work on a compatible host. Short waits may be cheaper to keep live. Storage tier, capacity and restore overhead decide how much durability a deployment actually buys.'),
        ]),
      ], undefined, 'shield-check'),
      section('next', 'Next: isolation', 'A complete resume point, sealed properly.', [
        prose('next-prose', [
          { kind: 'p', runs: ['Between turns, a reclaimed host loses nothing queued — the queue reassigns the turn-job (see Queueing). Durability needs the snapshot to be sealed, private and credential-free to be worth restoring anywhere — that boundary is ', linkRun('/runtime/isolation/', 'Isolation'), '. Freeze handles the planned deferred wait (', linkRun('/runtime/freeze-and-resume/', 'Freeze, resume'), '); routing policy applies your declared tier, model, and TTL (', linkRun('/runtime/routing/', 'Routing policy'), '); and the clocks a crash carries across a restore are owned by ', linkRun('/runtime/queueing/', 'Queueing'), '.'] },
        ]),
      ], undefined, 'arrow-right'),
    ],
  },
});

export default runtimeDurability;
