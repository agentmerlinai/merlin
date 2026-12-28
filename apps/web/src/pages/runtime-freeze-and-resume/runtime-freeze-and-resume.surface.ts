import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section } from '../runtime-helpers';

/* The freeze cycle and its benefits — the primitive batch processing rests
   on. Harnesses assume live timing and would time out on a batch wait, so
   time-freeze makes batch look live; only a VM freezes reliably. Isolation
   owns what a snapshot seals (the boundary the required VM carries); queueing
   owns the clocks; routing and the cost model own the choice and price. */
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
          lead: 'Harnesses are built for the live API — deadlines and timers assume a reply in seconds. A batch reply can take hours; sent as-is, the harness times it out. Merlin does not redesign the harness. It freezes the whole microVM, clocks included, while batch runs, then resumes and delivers the reply as if live. Format and timing match live; the harness never learns. Only a VM freezes this cleanly — so microVMs are required, and isolation comes with them.',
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
              'Route: Merlin selects live or batch according to policy, urgency and expected cost. A live request need not freeze for a batch wait.',
              'Wait: when batch is selected, Merlin freezes the whole VM to disk — execution state, guest clocks and timers included — while the provider processes the request. To the guest, no time passes.',
              'Resume: when the response is ready and a slot is available, Merlin restores the VM on the same machine and delivers the response in live form. The agent continues; it never learned a batch ran.',
            ],
          },
          children: [],
        },
      ]),
      section('benefits', 'Why it matters', 'One pause enables more than cheap waiting.', [
        prose('benefits-prose', [
          { kind: 'h3', text: 'Keep your harness and image' },
          { kind: 'p', runs: ['Merlin preserves the execution environment rather than requiring the harness to save and rebuild its own state for each wait. Frozen clocks hide the wait, and the batch reply arrives in live format and live timing — so existing harnesses and OCI container images run unchanged, subject to image profiles, platform and integration requirements. No per-harness batch adapter. Clock mechanics: ', linkRun('/runtime/queueing/#clocks', 'Queueing'), '.'] },
          { kind: 'h3', text: 'Switch between live and batch' },
          paragraph('The host handles the provider protocols; freeze and resume lets an ordinary agent wait for a batch response and continue as if it were live. The router can keep a call live when its deadline or expected cost makes that the better choice.'),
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
          { kind: 'p', runs: ['Freeze needs a whole VM, and that VM brings a hard boundary with it. ', linkRun('/runtime/isolation/', 'Isolation'), ' shows what a snapshot seals, what it excludes, and where credentials live. When batch is chosen, and what it costs, is decided in ', linkRun('/runtime/routing/', 'Routing & cost'), '. A host crash is not a freeze: ', linkRun('/runtime/durability/', 'Durability'), ' owns resume after loss, where freeze owns the planned batch wait.'] },
        ]),
      ]),
    ],
  },
});

export default runtimeFreezeAndResume;
