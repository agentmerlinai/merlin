import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section, table } from '../runtime-helpers';

/* Isolation: the bonus of the microVM that freeze requires. Only a VM
   freezes clocks, timers and execution state reliably enough that a batch
   reply looks live; its hard boundary then isolates each agent. Sole source
   for the read-only root, the writable home, what a snapshot seals, and
   where credentials live; other pages link here, never restate. */

const BACKEND_ROWS = [
  ['Reference VMM', 'Firecracker — proven by AWS Lambda and Fargate. Cloud Hypervisor and QEMU are alternatives.', 'VZVirtualMachine through a native helper. libkrun-class VMMs sit below the same API.'],
  ['Guest', 'Linux, x86_64 or aarch64. Your OCI image runs as published, started by the in-guest OCI runtime.', 'Linux, arm64 to match the host. Image platform is picked at pull time.'],
  ['Freeze to disk', 'Snapshot of memory and device state, sealed with the private home disk: sync, pause, snapshot, seal.', 'saveMachineStateTo (macOS 14+) after the home disk syncs — then the same seal.'],
  ['Roots and home', 'One shared read-only root disk mapped into every VM; a sparse per-agent home disk beside it — written blocks only. Writable-root images add a reflink copy-on-write upper on a Btrfs or XFS store.', 'Same shared read-only root; per-agent home disk by APFS clonefile. Writable-root images add an APFS-cloned upper layer.'],
  ['Guest-to-host channel', 'vsock: one fixed port per service — model calls, credential substitution, control.', 'Virtio socket: same ports, same services.'],
];

export const runtimeIsolation = defineNestedSurface({
  id: 'runtime-isolation',
  primaryAction: '/runtime/routing/',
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
          eyebrow: 'Runtime · isolation',
          title: 'Required to freeze time. Bonus: a hard boundary.',
          lead: 'Freeze requires a whole microVM: only a VM freezes clocks, timers and execution state reliably enough that a batch reply looks live. Isolation is that VM’s bonus. Each agent already runs behind its own kernel — a shared read-only root it references rather than copies, a private home it seals, and no real credential inside it.',
        },
        children: [],
      },
      section('sealed-room', 'The boundary', 'What the image may touch.', [
        { id: 'sealed-room-figure', type: 'Diagram', props: { id: 'batch-isolation' }, children: [] },
        {
          id: 'sealed-room-steps',
          type: 'NumberedList',
          props: {
            label: 'From registry image to sealed room',
            items: [
              'Pull by digest. Our signed guest OS runs your OCI image — entrypoint, files, environment names — pulled by digest from your registry onto a shared read-only root, started by the in-guest OCI runtime. The host speaks containerd; no new API inside the guest.',
              'Read-only root, writable home. The root stays read-only, enforced by the host at the block device; every agent on the host maps the same backing. Each agent gets its own fully writable private home disk and capped temp space: tools write caches, installs and session state to home as usual, never to the root.',
              'The writable-root exception. An image that genuinely needs a writable root declares it in its profile and gets a private copy-on-write upper layer instead — the exception, not the default.',
              'Own kernel, hard boundary. Each agent gets its own microVM and kernel: Firecracker/KVM on Linux, Virtualization.framework on macOS. The hypervisor is the boundary — host and neighbouring guests stay unreachable even if agent and tools are compromised — and the guest reaches the host only through core-mediated channels (vsock, virtio-socket).',
            ],
          },
          children: [],
        },
        prose('sealed-room-prose', [
          paragraph('External environments are never hosted here: the profile declares them, the API server drives them by lifecycle hooks, and Merlin knows nothing of what they run (see Lifecycle hooks).'),
        ]),
      ]),
      section('sealed-snapshot', 'What freezes', 'Sealed, referenced, excluded.', [
        prose('sealed-snapshot-prose', [
          paragraph('Freeze seals guest memory and device state together with the agent’s private home disk: sync, pause, snapshot, seal. The shared read-only root is referenced, not copied — a fleet of frozen agents stores one root between them, plus each agent’s written home blocks. A writable-root image seals its private copy-on-write upper layer the same way.'),
          paragraph('What never enters the snapshot matters as much: neighbouring guests and the host are outside the VM by construction, and — as the next section shows — the guest holds placeholder credentials only, so no live secret is sealed to disk with every frozen agent.'),
        ]),
        table('sealed-snapshot-table', 'What a snapshot holds', ['Element', 'Disposition'], [
          ['Memory and device state', 'Sealed — the frozen execution state'],
          ['Private home disk (and CoW upper, if declared)', 'Sealed — written blocks only'],
          ['Read-only root', 'Referenced — mapped from one shared backing, never duplicated'],
          ['Real credentials', 'Excluded — placeholders only (next section)'],
        ]),
        prose('sealed-snapshot-next', [
          { kind: 'p', runs: ['The freeze cycle itself — when it runs and what resume restores: ', linkRun('/runtime/freeze-and-resume/', 'Freeze, resume'), '.'] },
        ]),
      ]),
      section('secrets', 'Credentials', 'Secrets by name. Credentials at the host.', [
        prose('secrets-prose', [
          { kind: 'h3', text: 'Tools use names. The host uses credentials.' },
          paragraph('Configure the overrides on the host: name → credential, allowed hosts — OPENAI_API_KEY, GITHUB_TOKEN. Your image ships a placeholder under each name, and tools use the names as normal. On the wire, the proxy swaps the placeholder for the real credential on every request to a configured host — the LLM endpoint, or configured HTTPS egress. Refresh stays host-side too: when an OAuth access token expires, the host refreshes it, and the guest only ever sees the placeholder. Only the placeholder freezes and resumes, so a snapshot never carries a live secret onto disk.'),
          { kind: 'h3', text: 'Credentials minted where they are used' },
          paragraph('Some credentials must be minted or signed where they are used — cloud IAM authenticators, short-lived cluster tokens. Those take a second road: a thin exec plugin in the guest asks a host broker over vsock, and the broker returns a short-lived, narrowly scoped credential. Batch holding and the live-form reply are owned by Freeze, resume. No header, no swap: SSH and raw databases use Git-over-HTTPS or a host protocol proxy. Overrides are host configuration, not inspection: a name with no override passes through as the builder left it. The orchestrator enables secret-free guests; it does not police them.'),
        ]),
        callout('secrets-callout', 'One stable endpoint.', [
          paragraph('Unconfigured names pass through as built. Configured names carry placeholders in the guest, real credentials only on the wire. The proxy traps calls; the core speaks the provider protocol. When waiting pays is a pricing question — see Routing and the Cost model.'),
        ]),
      ]),
      section('backends', 'Backends', 'One backend per host OS.', [
        prose('backends-prose', [
          paragraph('The backend contract is host-OS neutral; each backend meets it with its own VMM. The Linux row carries one host requirement: a Btrfs or XFS disk store — ext4 has no reflink, so copy-on-write uppers and snapshot sealing need one of the two. The two clocks a freeze carries across restore are owned by Queueing.'),
        ]),
        {
          id: 'sealed-room-backends',
          type: 'Disclosure',
          props: { label: 'Backend capabilities, in detail', meta: 'Linux · macOS · freeze · channels' },
          children: [
            table('sealed-room-backends-table', 'One backend per host OS', ['Capability', 'Linux · KVM', 'macOS · Virtualization.framework'], BACKEND_ROWS),
          ],
        },
        prose('backends-next', [
          { kind: 'p', runs: ['The VM freeze requires also isolates. When is batch chosen? ', linkRun('/runtime/routing/', 'Routing'), '.'] },
        ]),
      ]),
    ],
  },
});

export default runtimeIsolation;
