import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section } from '../runtime-helpers';

/* This page connects the pause mechanism to the runtime's benefits. The
   linked pages own routing, isolation, queueing, and their detailed contracts. */
export const runtimeFreezeAndResume = defineNestedSurface({
  id: 'runtime-freeze-and-resume',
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
          eyebrow: 'Runtime · freeze and resume',
          title: 'Freeze the agent, not the work.',
          lead: 'Merlin is designed to pause an agent’s whole microVM while it waits, then resume it on the same machine. The agent keeps its environment; the host can reclaim its memory. That simple cycle makes waiting practical without asking the agent to manage it.',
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
              'Wait: when batch is selected, Merlin can freeze the waiting VM to disk and release its RAM while the provider processes the request.',
              'Resume: when the response is ready and a slot is available, Merlin restores the VM on the same machine and delivers the response. The agent continues its work.',
            ],
          },
          children: [],
        },
      ]),
      section('benefits', 'Why it matters', 'One pause enables more than cheap waiting.', [
        prose('benefits-prose', [
          { kind: 'h3', text: 'Switch between live and batch' },
          paragraph('The host handles the provider protocols; freeze and resume lets an ordinary agent wait for a batch response without holding a VM in RAM. The router can keep a call live when its deadline or expected cost makes that the better choice.'),
          { kind: 'h3', text: 'Run more agents than fit in RAM' },
          paragraph('Only running VMs need their live memory. Waiting agents occupy snapshot storage instead, so the machine can keep more agents in progress than it could run at once. Available RAM still limits concurrent work; disk capacity and restore time limit the waiting population.'),
          { kind: 'h3', text: 'Keep your harness and image' },
          paragraph('Merlin preserves the execution environment rather than requiring the harness to save and rebuild its own state for each wait. It is designed to run existing harnesses and OCI container images, subject to image profiles, platform and integration requirements.'),
          { kind: 'h3', text: 'Manage traffic and credentials outside the agent' },
          paragraph('The microVM boundary and host-mediated network path give Merlin a place to observe and modify supported traffic. For configured services, the host can replace a guest placeholder with a credential on the wire. This interception is a companion to freezing, not a result of freezing itself; unconfigured credentials may still be present in the guest.'),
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
      section('next', 'Go deeper', 'Follow each part of the design.', [
        prose('next-prose', [
          { kind: 'p', runs: ['See ', linkRun('/runtime/routing/', 'Routing'), ' for the live and batch choice, ', linkRun('/runtime/queueing/', 'Queueing'), ' for slots and waiting, ', linkRun('/runtime/isolation/', 'Isolation'), ' for images and credentials, and the ', linkRun('/runtime/cost-model/', 'Cost model'), ' for the cost of a freeze cycle.'] },
        ]),
      ]),
    ],
  },
});

export default runtimeFreezeAndResume;
