import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section } from '../runtime-helpers';

/* Queueing: owns the pull model, shards, triggers, and clocks — the
   mechanism behind the freeze page's resume contract. */

export const runtimeQueueing = defineNestedSurface({
  id: 'runtime-queueing',
  primaryAction: '/runtime/spawning/',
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
          eyebrow: 'Runtime · queueing',
          title: 'Capped at a time. The rest wait on disk.',
          lead: 'The queue, not a scheduler’s push, owns coordination. Idle workers pull; waiting agents cost a disk snapshot each and almost no RAM, however many there are.',
        },
        children: [],
      },
      section('queue', 'The queue', 'Idle workers pull the next turn-job.', [
        prose('queue-prose', [
          paragraph('The queue holds frozen agents on disk. Only live VMs hold real memory. External environments hold none of this accounting — they live outside Merlin, prepared by lifecycle hook before work that needs them is claimable (see Lifecycle hooks). A reply does not wake its agent directly: it puts the agent back in the shard queue as a turn-job, and replies wait their turn for a free slot.'),
        ]),
        { id: 'queue-figure', type: 'Diagram', props: { id: 'batch-queue' }, children: [] },
        {
          id: 'queue-steps',
          type: 'NumberedList',
          props: {
            label: 'How a slot turns over',
            items: [
              'Wait frozen. A paused agent sits on disk as one snapshot. The host keeps almost no RAM for it.',
              'A worker host goes idle. A running agent finishes, or freezes again to wait for its next deferred reply. Either way its host claims the next job.',
              'Next job is claimed and materialised locally. Peak RAM is capped — slots × VM size, fixed however long the queue grows. Disk grows instead: one snapshot, plus only the blocks actually written, per waiting agent. Each backend measures its own VM and snapshot sizes.',
            ],
          },
          children: [],
        },
      ], 'Waiting is cheap, running is capped per pool, and the queue absorbs the rest.'),
      section('scale', 'Scale', 'How scale happens: pull, shards, triggers.', [
        prose('queue-scale-prose', [
          paragraph('No live VM moves between machines. Work travels as a turn-job — workspace reference, home-delta digest, dependency conditions — on a commodity queue (SQS, Redis, Kafka; the product is configuration, not architecture). An idle worker host claims a job, materialises its VM locally from its cached read-only root plus the home delta fetched by digest, runs to the turn boundary, publishes the new delta, and acks. The queue is partitioned into shards by workspace and family, because shared state must never move: agents that share a workspace stay on one shard. Dependencies are desired-state records — root cached, credential minted, external environment prepared — and small reconcilers ensure them idempotently; a trigger is only a wakeup hint, so a lost or duplicated one is harmless. A job whose dependencies are unmet is simply not claimable yet. The queue owns all coordination state (leases, retries, dead-letter); workers coordinate nothing with each other. Hosts may join or leave as Spot or preemptible capacity: between turns, a reclaimed host loses nothing queued — the lease expires and another host claims the turn-job. Mid-turn reclaim is Durability’s resume point, not the queue’s (see Durability).'),
        ]),
        callout('queue-callout', 'The queue never moves peak RAM.', [
          { kind: 'p', runs: ['Queue depth moves disk, not RAM: peak RAM stays at the slot cap while frozen snapshots accumulate on disk. Sizing disk for a given load is a modelled quantity with stated assumptions — the ', linkRun('/runtime/routing/#queue-budget', 'Routing policy'), ' page exposes the load, the snapshot size, and the sizing rule.'] },
        ]),
      ]),
      section('clocks', 'Clocks', 'Monotonic sleeps, wall time steps.', [
        prose('queue-clocks-prose', [
          paragraph('Each VM keeps two clocks. The kernel monotonic clock freezes with the VM and resumes where it stopped — timers inside the guest never fire during a freeze, and deadlines measured on it stay suspend-aware. That is what stops the timeout: a harness deadline on monotonic time cannot expire while frozen, however long the deferred wait takes. Wall time cannot freeze: certificates, tokens and leases on other machines keep ageing in real time, so the host steps the guest wall clock to real time as part of restore, before any guest code runs. The host is the only time authority; the guest time daemon slews small drift while running and steps only at restore, signalled by VMGenID. Monotonic clocks are never shared between VMs. On resume an agent revalidates what the world did without it — leases, tokens, rollout state — because server-side expiry ran in real time while it slept.'),
        ]),
        prose('queueing-next', [
          { kind: 'p', runs: ['A frozen agent resumes here as a turn-job. But a child agent cannot share its parent’s freeze — ', linkRun('/runtime/spawning/', 'Spawning'), ' crosses that boundary.'] },
        ]),
      ]),
    ],
  },
});

export default runtimeQueueing;
