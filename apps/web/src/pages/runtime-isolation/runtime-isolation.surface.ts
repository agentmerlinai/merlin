import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section, table } from '../runtime-helpers';

/* Decision 2: isolation. Sole source for the read-only root, the writable
   home, and where credentials live; other pages link here, never restate. */

const BACKEND_ROWS = [
  ['Reference VMM', 'Firecracker — proven by AWS Lambda and Fargate. Cloud Hypervisor and QEMU are alternatives.', 'VZVirtualMachine through a native helper. libkrun-class VMMs sit below the same API.'],
  ['Guest', 'Linux, x86_64 or aarch64. Your OCI image runs as published, started by the in-guest OCI runtime.', 'Linux, arm64 to match the host. Image platform is picked at pull time.'],
  ['Freeze to disk', 'Snapshot of memory and device state, sealed with the private home disk: sync, pause, snapshot, seal.', 'saveMachineStateTo (macOS 14+) after the home disk syncs — then the same seal.'],
  ['Roots and home', 'One shared read-only root disk mapped into every VM; a sparse per-agent home disk beside it — written blocks only. Writable-root images add a reflink copy-on-write upper on a Btrfs or XFS store.', 'Same shared read-only root; per-agent home disk by APFS clonefile. Writable-root images add an APFS-cloned upper layer.'],
  ['Guest-to-host channel', 'vsock: one fixed port per service — model calls, credential substitution, control.', 'Virtio socket: same ports, same services.'],
  ['Credential attach', 'Host core: configured overrides — placeholders in guest, real credentials on the wire.', 'Host core: configured overrides — placeholders in guest, real credentials on the wire.'],
  ['Clock at restore', 'Monotonic frozen with the VM; wall stepped to host time before vCPUs start (clock_realtime — host kernel ≥ 5.16, TSC clocksource).', 'Same contract; restore behaviour is recorded per backend.'],
  ['Agent spawn', 'Host broker over the control port of the same channel: spawn / wait / cancel. Each child runs in its own VM.', 'Host broker over the control port of the same channel: spawn / wait / cancel. Each child runs in its own VM.'],
];

export const runtimeIsolation = defineNestedSurface({
  id: 'runtime-isolation',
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
          eyebrow: 'Runtime · isolation',
          title: 'Read-only root. Writable home. Secrets at the host.',
          lead: 'Decision: the hypervisor is the boundary. Inside it, the image may touch almost nothing shared, and it never holds a real credential.',
        },
        children: [],
      },
      section('sealed-room', 'The boundary', 'What the image may touch.', [
        prose('sealed-room-prose', [
          { kind: 'h3', text: 'Read-only root. Writable home. Hard boundary.' },
          paragraph('Our signed guest OS runs your OCI image — entrypoint, files, environment names — pulled by digest from your registry onto a shared read-only root, started by the in-guest OCI runtime. The root stays read-only, enforced by the host at the block device; every agent on the host maps the same backing. Each agent gets its own fully writable private home disk and capped temp space: tools write caches, installs and session state to home as usual, never to the root. An image that genuinely needs a writable root declares it in its profile and gets a private copy-on-write upper layer instead — the exception, not the default. Each agent gets its own microVM and kernel: Firecracker/KVM on Linux, Virtualization.framework on macOS. The hypervisor is the boundary — host and neighbouring guests stay unreachable even if agent and tools are compromised — and the guest reaches the host only through core-mediated channels (vsock, virtio-socket). The host speaks containerd. External environments are never hosted here: the profile declares them, the API server drives them by lifecycle hooks, and Merlin knows nothing of what they run (see Lifecycle hooks). No new API inside the guest.'),
        ]),
        { id: 'sealed-room-figure', type: 'Diagram', props: { id: 'batch-isolation' }, children: [] },
      ]),
      section('secrets', 'Credentials', 'Secrets by name. Credentials at the host.', [
        prose('secrets-prose', [
          paragraph('Configure the overrides on the host: name → credential, allowed hosts — OPENAI_API_KEY, GITHUB_TOKEN. Your image ships a placeholder under each name, and tools use the names as normal. On the wire, the proxy swaps the placeholder for the real credential on every request to a configured host — the LLM endpoint, or configured HTTPS egress. Refresh stays host-side too: when an OAuth access token expires, the host refreshes it, and the guest only ever sees the placeholder. Only the placeholder freezes and resumes, so a snapshot never carries a live secret onto disk.'),
          paragraph('Credentials that must be minted or signed where they are used — cloud IAM authenticators, short-lived cluster tokens — take a second road: a thin exec plugin in the guest asks a host broker over vsock, and the broker returns a short-lived, narrowly scoped credential. The core can also hold a call for batch, replaying the reply as a live stream. No header, no swap: SSH and raw databases use Git-over-HTTPS or a host protocol proxy. Overrides are host configuration, not inspection: a name with no override passes through as the builder left it. The orchestrator enables secret-free guests; it does not police them.'),
        ]),
        callout('secrets-callout', 'One stable endpoint.', [
          paragraph('Unconfigured names pass through as built. Configured names carry placeholders in the guest, real credentials only on the wire. The proxy traps calls; the core speaks the provider protocol. Freeze and restore take little time next to inference and tool time — their cost is derived, not measured, and the Cost model exposes it per cycle. When holding the slot resident through a short wait is cheaper, Auto holds instead of freezing.'),
        ]),
      ]),
      section('backends', 'Backends', 'One backend per host OS.', [
        prose('backends-prose', [
          paragraph('The contract above is host-OS neutral; each backend meets it with its own VMM. The Linux row carries one host requirement: a Btrfs or XFS disk store — ext4 has no reflink, so copy-on-write uppers and snapshot sealing need one of the two.'),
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
          { kind: 'p', runs: ['How an agent spawns another inside this boundary is the next decision: ', linkRun('/runtime/spawning/', 'Spawning'), '.'] },
        ]),
      ]),
    ],
  },
});

export default runtimeIsolation;
