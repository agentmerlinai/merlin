import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section } from '../runtime-helpers';

/* The freeze cycle and its benefits — the primitive batch processing rests
   on. Harnesses assume live timing and would time out on a batch wait, so
   time-freeze makes batch look live; only a VM freezes reliably. Isolation
   owns what a snapshot seals (the boundary the required VM carries); queueing
   owns the clocks; routing policy declares the target and budget. */
export const runtimeFreezeAndResume = defineNestedSurface({
  id: 'runtime-freeze-and-resume',
  primaryAction: '/runtime/durability/',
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
          eyebrow: 'Runtime · freeze and resume',
          title: 'Freeze the agent, not the work.',
          lead: 'Harnesses assume replies in seconds. A deferred reply takes hours — sent raw, it times out. When waiting pays, Merlin freezes the whole VM, clocks included, and delivers the reply as if live. Harness unchanged. Freeze hides the wait; it is not the discount.',
        },
        children: [],
      },
      section('cycle', 'The cycle', 'One request. Two possible routes.', [
        prose('cycle-intro', [
          paragraph('The agent runs in its own microVM with its harness, tools and container image. Its model requests pass through the host, where Merlin can choose a permitted route without changing the agent’s normal request flow.'),
        ]),
        {
          id: 'cycle-steps',
          type: 'NumberedList',
          props: {
            label: 'From request to response',
            items: [
              'Request: the agent calls its model endpoint. Merlin intercepts the request at the host boundary.',
              'Route: the target your policy declares — provider, model, API tier, cache lifetime. Fallbacks fire only on listed triggers. Live calls never freeze.',
              'Wait: deferral selected → VM to disk, clocks and timers frozen. To the guest, no time passes.',
              'Resume: reply back, VM restored on the same host, answer in live form. The agent never knew.',
            ],
          },
          children: [],
        },
      ]),
      section('benefits', 'Why it matters', 'One pause enables more than cheap waiting.', [
        prose('benefits-prose', [
          { kind: 'h3', text: 'Keep your harness and image' },
          { kind: 'p', runs: ['Merlin preserves the execution environment rather than requiring the harness to save and rebuild its own state for each wait. Frozen clocks hide the wait; the reply arrives in live format and timing. Harnesses and images run unchanged — no per-harness adapter. Clock mechanics: ', linkRun('/runtime/queueing/#clocks', 'Queueing'), '.'] },
          { kind: 'h3', text: 'Live or deferred, per turn' },
          paragraph('Freeze and resume lets an agent wait out a deferred reply, then continue as if live. When deadline or cost says stay live, the call stays live.'),
          { kind: 'h3', text: 'Manage traffic and credentials outside the agent' },
          { kind: 'p', runs: ['The microVM boundary that freeze requires also gives Merlin a place to manage traffic and credentials outside the agent — part of the security posture, not a result of freezing. ', linkRun('/runtime/isolation/', 'Isolation'), ' owns that contract.'] },
        ]),
      ]),
      section('snapshot', 'The snapshot', 'Preserve the environment, not just the conversation.', [
        prose('snapshot-prose', [
          paragraph('The planned snapshot seals guest memory and device state with the agent’s private writable home disk. The shared read-only image root is not duplicated; an image configured for a writable root also has a private upper layer. Restoring the VM brings back local execution state without requiring the agent to reconstruct it from a transcript.'),
          paragraph('The outside world does not freeze with the VM. Connections can close, credentials and leases can expire, and wall time advances. Resume must account for those changes; it does not guarantee uninterrupted network connections or exactly-once external effects.'),
        ]),
        callout('limits', 'Waiting moves cost; it does not erase it.', [
          paragraph('Snapshots consume disk, and each freeze and restore takes work. Short waits may be cheaper to keep live. Snapshot sizes, storage capacity, available slots and restore overhead determine how much work a machine can support.'),
        ]),
      ]),
      section('next', 'Next: isolation', 'The required VM also isolates.', [
        prose('next-prose', [
          { kind: 'p', runs: ['Freeze needs a whole VM, and that VM brings a hard boundary with it. ', linkRun('/runtime/isolation/', 'Isolation'), ' shows what a snapshot seals, what it excludes, and where credentials live. Which deferred targets and budgets apply is declared in ', linkRun('/runtime/routing/', 'Routing policy'), '. A host crash is not a freeze: ', linkRun('/runtime/durability/', 'Durability'), ' owns resume after loss, where freeze owns the planned deferred wait.'] },
        ]),
      ]),
    ],
  },
});

export default runtimeFreezeAndResume;
