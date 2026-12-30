import { linkRun } from '../../surfaces/inline';
import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section, table } from '../runtime-helpers';

/* Isolation: assume-compromise threat model for unattended factory agents.
   The microVM freeze requires is also the security boundary: own kernel,
   one host-mediated exit, no live secret at rest or in a snapshot. Sole
   source for the threat model, the read-only root, the writable home,
   the networking topology, what a snapshot seals, and where
   credentials live; other pages link here, never restate. */

const BACKEND_ROWS = [
  ['Reference VMM', 'Firecracker — proven by AWS Lambda and Fargate. Cloud Hypervisor and QEMU are alternatives.', 'VZVirtualMachine through a native helper. libkrun-class VMMs sit below the same API.'],
  ['Guest', 'Linux, x86_64 or aarch64. Your OCI image runs as published, started by the in-guest OCI runtime.', 'Linux, arm64 to match the host. Image platform is picked at pull time.'],
  ['Freeze to disk', 'Snapshot of memory and device state, sealed with the private home disk: sync, pause, snapshot, seal.', 'saveMachineStateTo (macOS 14+) after the home disk syncs — then the same seal.'],
  ['Roots and home', 'One shared read-only root disk mapped into every VM; a sparse per-agent home disk beside it — written blocks only. Writable-root images add a reflink copy-on-write upper on a Btrfs or XFS store.', 'Same shared read-only root; per-agent home disk by APFS clonefile. Writable-root images add an APFS-cloned upper layer.'],
  ['Guest-to-host channel', 'vsock only — no NIC: fixed ports for the egress proxy, credential broker, and control. The host authenticates the VM instance from the channel binding.', 'Virtio socket: same ports, same services, no NIC.'],
];

type DetailEntry = NonNullable<SurfaceComponentProps['Diagram']['details']>[number];

/* One source for the threat model: each row feeds both the matrix table and
   the diagram panel bound to its boundary tile (node id === row id). */
const THREAT_ROWS = [
  {
    id: 'text',
    attack: 'Indirect injection — issue, repo file, tool output or peer message steers the agent',
    boundary: 'No ambient credential inside; deny-by-default egress; own kernel per agent',
    residual: 'Steering inside granted tools and allowed hosts still succeeds. Reach is bounded; intent is not policed',
    note: 'The attacker rarely reaches the agent; text does. Every control stays host-side because a guest-rooted policy can be disabled.',
  },
  {
    id: 'proxy',
    attack: 'Exfiltration to an attacker-controlled host',
    boundary: 'No NIC; all traffic exits via the host proxy; ungranted destinations are denied',
    residual: 'An allowed host is not an allowed account or payload: data can leave encoded inside a permitted call',
    note: 'Every request crosses the host. The in-guest shim terminates TLS; the host proxy grants declared services and denies the rest before traffic leaves the host.',
  },
  {
    id: 'kernel',
    attack: 'Kernel exploit or escape toward host or neighbour',
    boundary: 'Own kernel per agent; host reachable only via core-mediated channels',
    residual: 'The hypervisor and host services are the trusted base — their compromise defeats the boundary',
    note: 'Each agent owns its kernel; the host is reachable only through core-mediated channels.',
  },
  {
    id: 'image',
    attack: 'Malicious image or dependency',
    boundary: 'Digest-pinned pull onto a read-only root; private writable home',
    residual: 'The digest pins the image, not its intent; installs execute builder code inside the guest',
    note: 'The image runs as published, pulled by digest onto a read-only root; the private home is writable.',
  },
  {
    id: 'snapshot',
    attack: 'Persistence in frozen state',
    boundary: 'Real credentials excluded from the snapshot',
    residual: 'Hostile memory and home seal faithfully and resume intact — freeze preserves compromise, it does not cleanse it',
    note: 'Freeze seals memory and the private home. Real credentials never enter the guest or the snapshot.',
  },
  {
    id: 'api',
    attack: 'Cost abuse — looped or unbounded model calls',
    boundary: 'Every call passes the host proxy, authenticated by VM instance',
    residual: 'Visibility at the proxy is not a quota; spend bounds belong to routing and policy',
    note: 'Every model call passes the host proxy authenticated by VM instance; the core speaks the provider protocol.',
  },
];

const THREAT_TABLE_ROWS = THREAT_ROWS.map((row) => [row.attack, row.boundary, row.residual]);

const THREAT_ROW_DETAILS: DetailEntry[] = THREAT_ROWS.map((row) => ({
  key: row.id,
  nodes: [row.id],
  blocks: [{ kind: 'p', runs: [row.note] }],
  fields: [
    { term: 'Attack path', detail: row.attack },
    { term: 'Boundary', detail: row.boundary },
    { term: 'Residual risk', detail: row.residual },
  ],
}));

/* Remaining batch-isolation tiles, grounded in The boundary and
   Credentials below: what runs, what is shared, what is private, and
   what the operator grants. */
const ISOLATION_TILE_DETAILS: DetailEntry[] = [
  {
    key: 'agent',
    nodes: ['agent'],
    blocks: [{ kind: 'p', runs: ['Your harness runs as published inside the microVM, started by the in-guest OCI runtime. It reads hostile text as work and executes it with the agent’s privileges — which is why the boundary, not the agent’s intent, carries the defence.'] }],
    fields: [
      { term: 'Runs', detail: 'Your OCI image, unchanged, behind its own kernel' },
      { term: 'Trust held', detail: 'No ambient credential inside — names and placeholders only' },
      { term: 'Exposure', detail: 'Issue, repository, tool and peer text are read as instruction and run as work' },
    ],
  },
  {
    key: 'root',
    nodes: ['root'],
    blocks: [{ kind: 'p', runs: ['The shared read-only root is pulled by digest and mapped into every VM on the host. The host enforces read-only at the block device; tools write caches, installs and session state to home instead.'] }],
    fields: [
      { term: 'Source', detail: 'Your image, pulled by digest onto one shared backing' },
      { term: 'Writes', detail: 'None — a writable-root image declares its private copy-on-write upper instead' },
      { term: 'On freeze', detail: 'Referenced, not copied — a fleet of frozen agents stores one root between them' },
    ],
  },
  {
    key: 'home',
    nodes: ['home'],
    blocks: [{ kind: 'p', runs: ['Each agent gets its own fully writable private home disk, beside the shared root. What is written here — caches, installs, session state — is what seals into the freeze snapshot, hostile state included.'] }],
    fields: [
      { term: 'Writes', detail: 'Tools write to home as usual, never to the root; temp space is capped' },
      { term: 'On freeze', detail: 'Sealed with memory and synced first — written blocks only' },
      { term: 'Residual risk', detail: 'Poisoned home state resumes exactly as sealed; freeze preserves compromise, it does not cleanse it' },
    ],
  },
  {
    key: 'services',
    nodes: ['services'],
    blocks: [{ kind: 'p', runs: ['Git hosts, registries and configured HTTPS egress are granted per agent profile. The host proxy grants only what the profile declares — and swaps a placeholder for the real credential only on a granted host.'] }],
    fields: [
      { term: 'Grant', detail: 'Declared services only: the model endpoint, a git host, registries, configured HTTPS egress' },
      { term: 'Credential', detail: 'Real credential swapped in on the wire, on the granted host only' },
      { term: 'Otherwise', detail: 'Ungranted destinations are denied before traffic leaves the host' },
    ],
  },
];

const THREAT_DETAILS: DetailEntry[] = [...THREAT_ROW_DETAILS, ...ISOLATION_TILE_DETAILS];

/* Networking topology details, keyed by node id in batch-networking: who
   holds trust, who decides, and what the in-guest shim may never hold. */
const NETWORK_DETAILS: DetailEntry[] = [
  {
    key: 'guest-proxy',
    nodes: ['guest-proxy'],
    blocks: [{ kind: 'p', runs: ['Compatibility shim inside the untrusted guest. Terminates TLS and forwards plaintext; holds no policy and no real credential. A steered guest can bypass it — and lands on the same host proxy.'] }],
    fields: [
      { term: 'Trust held', detail: 'None — tamperable by guest root' },
      { term: 'Responsibility', detail: 'Terminate TLS, forward target identity over vsock' },
    ],
  },
  {
    key: 'vsock',
    nodes: ['vsock'],
    blocks: [{ kind: 'p', runs: ['Core-mediated channel, one fixed port per service. The hypervisor binds it to one VM instance; the host derives identity from the channel, never from guest claims.'] }],
    fields: [
      { term: 'Identity', detail: 'VM instance, from the channel binding' },
      { term: 'Guest network', detail: 'None — no NIC, no route out' },
    ],
  },
  {
    key: 'host-proxy',
    nodes: ['host-proxy'],
    blocks: [{ kind: 'p', runs: ['The single decision point, in the trusted base. Resolves names, grants declared services, swaps placeholders for real credentials on granted hosts only, denies everything else.'] }],
    fields: [
      { term: 'Trust held', detail: 'Real credentials, CA private key, allowlists' },
      { term: 'Failure mode', detail: 'Fail closed — denied before bytes leave the host' },
    ],
  },
  {
    key: 'workload',
    nodes: ['workload'],
    blocks: [{ kind: 'p', runs: ['Your OCI image, running inside the untrusted guest with no network interface card. It works unchanged — no proxy configuration, no cooperation from tools that never heard of a proxy — and it has no route out except through the channels above.'] }],
    fields: [
      { term: 'Runs', detail: 'Any OCI image, unchanged, in the workload network namespace' },
      { term: 'Network', detail: 'No NIC — no route to the internet, neighbouring VMs, a metadata service, or host loopback' },
      { term: 'Trust held', detail: 'None — the guest is the untrusted side of every channel' },
    ],
  },
  {
    key: 'capture',
    nodes: ['capture'],
    blocks: [{ kind: 'p', runs: ['Before the container starts, the guest OS redirects every TCP connection from the workload namespace to the localhost proxy. Proxy-unaware tools cannot bypass it — but a guest-rooted agent can, and lands on the same vsock channel and host proxy.'] }],
    fields: [
      { term: 'What', detail: 'All workload TCP redirected to guest localhost, before container start' },
      { term: 'Why', detail: 'Any image works unchanged; proxy-unaware tools cannot sidestep the shim' },
      { term: 'Limit', detail: 'A compatibility mechanism, not a control — bypassing it changes nothing downstream' },
    ],
  },
  {
    key: 'services',
    nodes: ['services'],
    blocks: [{ kind: 'p', runs: ['The destinations the agent profile declares. The host proxy resolves the name itself, checks it against the declared services, and only then swaps in the real credential and opens the upstream connection.'] }],
    fields: [
      { term: 'Grant', detail: 'Destinations declared in the agent profile only' },
      { term: 'Decision', detail: 'Host-side name resolution, matched against SNI and Host' },
      { term: 'Credential', detail: 'Placeholder swapped for the real credential on the granted host only' },
    ],
  },
  {
    key: 'denied',
    nodes: ['denied'],
    blocks: [{ kind: 'p', runs: ['Everything not granted. Private, link-local, loopback and metadata targets are rejected outright, and ungranted destinations fail closed before any byte leaves the host. Guest DNS answers play no part.'] }],
    fields: [
      { term: 'Denied', detail: 'Ungranted, private, link-local, loopback and metadata destinations' },
      { term: 'When', detail: 'Before any byte leaves the host — fail closed' },
      { term: 'Resolution', detail: 'Decided where the host resolves the name; guest resolution has no path out' },
    ],
  },
];

/* Work-product tiles, grounded in Limits: kernels isolate execution,
   not trust in artifacts, once a reader outside the VM picks one up. */
const LIMIT_DETAILS: DetailEntry[] = [
  {
    key: 'agent',
    nodes: ['agent'],
    blocks: [{ kind: 'p', runs: ['The producing agent runs behind its own kernel, but a steered agent still works inside its granted tools. What it writes leaves that protection behind: inside the VM the artifact is inert data, outside it can be read as instruction.'] }],
    fields: [
      { term: 'Isolation', detail: 'Own kernel isolates execution — not trust in what the agent writes' },
      { term: 'Limit', detail: 'A steered agent can misuse granted tools and allowed hosts exactly as instructed' },
    ],
  },
  {
    key: 'product',
    nodes: ['product'],
    blocks: [{ kind: 'p', runs: ['A diff, test report or session summary: inert data inside its VM, and an instruction the moment a reviewer, merger or peer agent reads it. The artifact carries no kernel boundary with it.'] }],
    fields: [
      { term: 'Form', detail: 'Diff, test report, session summary' },
      { term: 'Inside the VM', detail: 'Inert data' },
      { term: 'Outside', detail: 'An instruction to whoever reads it — trust is the reader’s decision, not the kernel’s' },
    ],
  },
  {
    key: 'reviewer',
    nodes: ['reviewer'],
    blocks: [{ kind: 'p', runs: ['The human gate outside the producing VM. Isolation does not make the work product trustworthy; the reviewer must treat it as untrusted input, by the same rule as tool output.'] }],
    fields: [
      { term: 'Role', detail: 'Human reviewer or merger, outside the producer’s VM' },
      { term: 'Rule', detail: 'Treat the work product as untrusted input, by the same rule as tool output' },
    ],
  },
  {
    key: 'peer',
    nodes: ['peer'],
    blocks: [{ kind: 'p', runs: ['A downstream agent in another microVM. Its own kernel isolates its execution, but the artifact it reads arrives as instruction — so downstream agents must treat peer output as untrusted input.'] }],
    fields: [
      { term: 'Role', detail: 'Peer agent in a separate microVM, reading another agent’s output' },
      { term: 'Rule', detail: 'Peer output is untrusted input, by the same rule as tool output' },
      { term: 'Limit', detail: 'Per-agent kernels isolate execution, not trust in artifacts' },
    ],
  },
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
          title: 'Each agent behind its own kernel. No live secret at rest.',
          lead: 'Assume the repository, its dependencies, tool output and peer agents are hostile, and that a factory agent will be steered sometimes. Isolation does not make the agent trustworthy; it bounds what a steered agent can reach. Each agent runs behind its own kernel in a microVM, exits only through the host proxy to granted services, and holds no live credential — placeholders inside, real credentials swapped on the wire outside. The same VM freezes clocks, timers and execution state reliably enough that a deferred reply looks live.',
        },
        children: [],
      },
      section('threat-model', 'Threat model', 'Assume breach. Bound the reach.', [
        prose('threat-model-prose', [
          paragraph('The attacker rarely reaches the agent directly. Text does: an issue body, a repository file, a dependency readme, a tool result, a peer agent’s artifact. The model reads it as instruction, the harness executes it as work, and the guest runs it with the agent’s privileges. So the defended assets are not the model’s intentions but its reach — credentials it can present, hosts it can call, state that persists, and neighbours it can touch. Every control below is host-side, because any policy a guest-rooted agent can reach is a policy it can disable.'),
        ]),
        { id: 'threat-model-figure', type: 'Diagram', props: { id: 'batch-isolation', details: THREAT_DETAILS }, children: [] },
        table('threat-model-table', 'Attack paths, boundaries, residuals', ['Attack path', 'Boundary', 'Residual risk'], THREAT_TABLE_ROWS),
        prose('threat-model-pillars', [
          paragraph('Four invariants carry the posture: an own kernel per agent; one exit, through the host proxy, denied by default; no live secret at rest in the guest or sealed in a snapshot; and brokered exceptions that are short-lived and narrowly scoped. The proxy and host are therefore the trusted base. Nothing enforced inside the guest counts as a control, and no claim below reaches further than its row in the table.'),
        ]),
      ]),
      section('sealed-room', 'The boundary', 'What the image may touch.', [
        {
          id: 'sealed-room-steps',
          type: 'NumberedList',
          props: {
            label: 'From registry image to sealed room',
            items: [
              'Pull by digest. Our signed guest OS runs your OCI image — entrypoint, files, environment names — pulled by digest from your registry onto a shared read-only root, started by the in-guest OCI runtime. The host speaks containerd; no new API inside the guest.',
              'Read-only root, writable home. The root stays read-only, enforced by the host at the block device; every agent on the host maps the same backing. Each agent gets its own fully writable private home disk and capped temp space: tools write caches, installs and session state to home as usual, never to the root.',
              'The writable-root exception. An image that genuinely needs a writable root declares it in its profile and gets a private copy-on-write upper layer instead — the exception, not the default.',
              'Own kernel, one exit. Each agent gets its own microVM and kernel: Firecracker/KVM on Linux, Virtualization.framework on macOS. The hypervisor is the boundary for escape — host and neighbouring guests stay unreachable even if agent and tools are compromised. For traffic the boundary is narrower and stronger: the VM has no network interface card at all. The only channels out are fixed vsock ports (virtio-socket on macOS) — proxy, broker, control — each bound to this VM instance, and the host authenticates the calling VM from the channel. Guest traffic reaches the host proxy through an in-guest TLS-terminating shim (see Networking). A guest cannot route around the proxy because it cannot route at all.',
            ],
          },
          children: [],
        },
        prose('sealed-room-prose', [
          paragraph('External environments are never hosted here: the profile declares them, the API server drives them by lifecycle hooks, and Merlin knows nothing of what they run (see Lifecycle hooks).'),
        ]),
      ]),
      section('networking', 'Networking', 'No NIC. One decision point.', [
        { id: 'networking-figure', type: 'Diagram', props: { id: 'batch-networking', details: NETWORK_DETAILS }, children: [] },
        prose('networking-prose', [
          { kind: 'h3', text: 'No NIC. No route around.' },
          paragraph('The VM has no network interface card. Guest code has no route to the internet, to neighbouring VMs, to a metadata service, or to host loopback — not a firewall rule to evade, an absence to work around. The only channels out of the guest are fixed vsock ports: the proxy port below, plus broker and control. Each channel is bound to one VM instance by the hypervisor; the host authenticates the calling VM from the channel, never from bytes the guest sends about itself.'),
          { kind: 'h3', text: 'The in-guest proxy is a shim, not a control.' },
          paragraph('Before your container starts, Merlin’s guest OS redirects every TCP connection from the workload network namespace to a proxy on guest localhost, terminates TLS there, and forwards the plaintext request with its intended target over vsock. Any OCI image works unchanged: no proxy configuration, no cooperation from tools that never heard of a proxy. But a guest-rooted agent can bypass or kill this shim. That is accepted by design — bypassing it lands on the same vsock channel and the same host proxy, because there is no other way out. Nothing enforced inside the guest counts as a control; the shim exists for compatibility, the host exists for policy.'),
          { kind: 'h3', text: 'Trust is installed before the workload starts.' },
          paragraph('Because Merlin edits the boot image before launch, trust needs no cooperation from your image. At boot the host provisions a per-VM ephemeral CA and installs its public certificate into the guest trust stores — system bundles, Java, and the environment names runtimes honour (SSL_CERT_FILE, NODE_EXTRA_CA_CERTS and their kin) — over bind mounts on the read-only root, before the container starts. The in-guest proxy generates its own key; the host CA signs its leaf. The CA private key never enters the guest and never seals into a snapshot, so a frozen VM carries no signing authority with it. Tools that pin certificates or ship an embedded trust store refuse the shim and fail closed; see Limits.'),
          { kind: 'h3', text: 'The host decides.' },
          paragraph('The host egress proxy resolves names itself, checks the destination against the services your profile declares, and rejects private, link-local, loopback and metadata targets outright. It matches the intended host against the request’s SNI and Host, swaps a placeholder for the real credential only on a granted host, and runs the upstream TLS connection itself — on host time, with host-side token refresh. Guest DNS answers play no part: the grant is decided where the name is resolved, and guest resolution has no path out. Ungranted destinations fail closed before any byte leaves the host. Guest clock behaviour across a freeze is owned by Queueing; this boundary only assumes upstream TLS and refresh run on host time.'),
        ]),
        table('networking-table', 'Networking choices and their costs', ['Choice', 'Why', 'Cost'], [
          ['No NIC, vsock only', 'No route to learn, probe or abuse; smallest device surface', 'No UDP or raw sockets; channel continuity across freeze is future work'],
          ['In-guest TLS termination', 'Host sees the raw request; any image works unchanged', 'The shim is tamperable — bounded, because policy is host-side'],
          ['Redirect all TCP', 'Proxy-unaware tools cannot bypass', 'A guest-OS dependency, applied before container start'],
          ['Ephemeral per-VM CA', 'Trust without image cooperation', 'Pinning and embedded trust stores fail closed'],
        ]),
      ]),
      section('sealed-snapshot', 'What freezes', 'Sealed, referenced, excluded.', [
        prose('sealed-snapshot-prose', [
          paragraph('Freeze seals guest memory and device state together with the agent’s private home disk: sync, pause, snapshot, seal. The shared read-only root is referenced, not copied — a fleet of frozen agents stores one root between them, plus each agent’s written home blocks. A writable-root image seals its private copy-on-write upper layer the same way.'),
          paragraph('What never enters the snapshot matters as much: neighbouring guests and the host are outside the VM by construction, and — as the next section shows — the guest holds placeholder credentials only, so no live secret is sealed to disk with every frozen agent. The honest converse: freeze seals hostile state as faithfully as honest state. Poisoned memory, session files and caches resume exactly as sealed, so a steered session does not reset by waiting; discarding or rolling back its snapshot is an operator decision, not a property of freeze.'),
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
          { kind: 'h3', text: 'The only exit. Deny by default.' },
          paragraph('Every request in or out crosses the host. The in-guest proxy forwards each terminated request over vsock to the host egress proxy, which grants only the services the agent profile declares — the model endpoint, a git host, registries, configured HTTPS egress — and denies everything else before it leaves the host. There is no NIC and no direct route to learn from, tunnel through or resolve around: ungranted destinations, metadata endpoints and private ranges have no path, and name resolution that matters happens where the grant is decided, not in the guest.'),
          { kind: 'h3', text: 'Tools use names. The host uses credentials.' },
          paragraph('Configure the overrides on the host: name → credential, allowed hosts — OPENAI_API_KEY, GITHUB_TOKEN. Your image ships a placeholder under each name, and tools use the names as normal. On the wire — after the in-guest proxy terminates TLS and the host proxy confirms the destination is granted — the host proxy swaps the placeholder for the real credential; the same placeholder sent anywhere else is worthless. Refresh stays host-side too: when an OAuth access token expires, the host refreshes it, and the guest only ever sees the placeholder. Only the placeholder freezes and resumes, so a snapshot never carries a live secret onto disk. Scope by destination is the point: stealing the placeholder yields nothing usable off-host, and a steered guest cannot aim a swapped credential at a new target.'),
          { kind: 'h3', text: 'Credentials minted where they are used — the bounded exception' },
          paragraph('Some credentials must be minted or signed where they are used — cloud IAM authenticators, short-lived cluster tokens. Those take a second path, and it is an exception to “no live secret inside”: a thin exec plugin in the guest asks a host broker over vsock, and the broker returns a short-lived, narrowly scoped credential. That credential is inside the guest and a steered guest can steal and spend it; scope and lifetime are what bound its value. Deferred holding and the live-form reply are owned by Freeze, resume. No header, no swap: SSH and raw databases use Git-over-HTTPS or a host protocol proxy.'),
        ]),
        callout('secrets-callout', 'Configured is protected. Unconfigured is the builder’s risk.', [
          paragraph('A name with a host override carries a placeholder in the guest and a real credential only on a granted wire. A name without one passes through exactly as the builder left it — if the image ships a live key under an unconfigured name, no proxy swap protects it, because no swap was configured. Overrides are host configuration, not inspection: the orchestrator enables secret-free guests; it does not police them. The proxy traps calls; the core speaks the provider protocol. When waiting pays is a pricing question — see Routing and the Cost model.'),
        ]),
      ]),
      section('limits', 'Limits', 'What this does not stop.', [
        prose('limits-prose', [
          paragraph('Prompt injection itself. A steered agent still reasons inside its granted tools and allowed hosts, and can misuse them exactly as instructed — read the wrong repository on the allowed git host, push to the wrong branch, encode secrets into a permitted model call. The boundary converts a hijack from a factory compromise into a contained incident; it does not prevent the hijack.'),
          paragraph('Attacks that travel as work products. A compromised agent’s diff, test report or session summary is inert data inside its VM and an instruction the moment a reviewer, merger or peer agent reads it. Per-agent kernels isolate execution, not trust in artifacts — downstream agents must treat peer output as untrusted input, by the same rule as tool output.'),
          paragraph('Protocols the shim cannot see. Certificate pinning, embedded trust stores and encrypted ClientHello refuse the in-guest proxy and fail closed; QUIC and UDP have no path at all; raw SSH and database protocols carry no header to swap and no TLS to terminate, so they take Git-over-HTTPS or the broker exception in Credentials, never a tunnel. An image that truly needs one declares it in its profile — the exception, priced and audited, not the default.'),
        ]),
        { id: 'limits-figure', type: 'Diagram', props: { id: 'work-product-trust', details: LIMIT_DETAILS }, children: [] },
        prose('limits-trusted-base', [
          paragraph('Compromise of the host, proxy or hypervisor, and misuse by whoever holds host configuration. These are the trusted base and its operators; the guest boundary offers no defence there, by construction.'),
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
          { kind: 'p', runs: ['The VM freeze requires also isolates. When is a call deferred? ', linkRun('/runtime/routing/', 'Routing & cost'), '.'] },
        ]),
      ]),
    ],
  },
});

export default runtimeIsolation;
