import { freeHandUrl } from '../../data/project.ts';
import { linkRun } from '../../surfaces/inline';
import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface, type NestedElement } from '@merlin/surface/source';
import {
  BREAK_EVEN,
  COLD_COMPARISON,
  COLD_REPAIR_SHARE,
  COST_TOTALS,
  PRICES,
  PUBLISHED_BATCH,
  PUBLISHED_MIX,
  PUBLISHED_RUNS,
  WORKLOAD_RESULTS,
  breakEvenBatchCache,
} from '../../data/batch-simulation.ts';
import { CATALOG_DATE, DEFAULT_PROFILE } from '../../data/batch-catalog.ts';
import { ESTIMATION_DEFAULTS } from '../../data/batch-estimation.ts';
import { HARDWARE, SIMULATION, TIE_MARGIN, WORKLOADS, formatCoeff, formatNumber, formatPercent, formatUsd } from '../../data/batch-workloads.ts';

/* The batch-orchestration page — Merlin's product core. Why: the hero badge
   is the single status disclosure (estimator built, orchestrator roadmap).
   Sections argue the design on its merits; per-backend maturity stays in §03. */

type ProseBlocks = SurfaceComponentProps['Prose']['blocks'];
type TableColumns = SurfaceComponentProps['Table']['columns'];
type TableRows = SurfaceComponentProps['Table']['rows'];

const section = (id: string, eyebrow: string, title: string, children: readonly NestedElement[], lead?: string): NestedElement => ({
  id,
  type: 'Section',
  props: { id },
  children,
  slots: {
    header: [{
      id: `${id}-header`,
      type: 'Header',
      props: { level: 2, eyebrow, title, ...(lead === undefined ? {} : { lead }) },
      children: [],
    }],
  },
});

const prose = (id: string, blocks: ProseBlocks): NestedElement => ({
  id,
  type: 'Prose',
  props: { blocks },
  children: [],
});

const table = (id: string, label: string, columns: TableColumns, rows: TableRows): NestedElement => ({
  id,
  type: 'Table',
  props: { label, columns, rows, surface: 'none' },
  children: [],
});

type CalloutVariant = NonNullable<SurfaceComponentProps['Callout']['variant']>;

const callout = (id: string, title: string, blocks: ProseBlocks, variant: CalloutVariant = 'note'): NestedElement => ({
  id,
  type: 'Callout',
  props: { variant, title, blocks },
  children: [],
});

const paragraph = (text: string): ProseBlocks[number] => ({ kind: 'p', runs: [text] });

const gib = (value: number): string => `${value.toFixed(2)} GiB`;
const snapshotGiB = (value: number): string => `${value.toFixed(0)} GiB`;

const ESTIMATE = PUBLISHED_MIX;
const frozenAvg = ESTIMATE.meanFrozenJobs ?? 0;

const batchRate = formatPercent(PRICES.batch.input / PRICES.live.input, 0);
const cacheReadRate = formatPercent(PRICES.live.cacheRead / PRICES.live.input, 0);

const taskCount = PUBLISHED_RUNS.toLocaleString('en-US');

/* Numbers sit in Card titles (the kit's largest title role); the eyebrow
   names the measure and the body stays one plain sentence. */
type MetricCardData = { readonly eyebrow: string; readonly title: string; readonly body: string };

const ECONOMICS_METRICS: readonly MetricCardData[] = [
  { eyebrow: 'Batch price', title: batchRate, body: 'Waiting costs half of live — input, cache reads and writes, and output.' },
  { eyebrow: 'Reuse from cache', title: cacheReadRate, body: `Known instructions re-read at ${cacheReadRate} of the fresh price on the named Sonnet 5.6 profile (other models vary).` },
  { eyebrow: 'Jobs modelled', title: taskCount, body: `${WORKLOADS.length} workflows, ${SIMULATION.tasksPerWorkload.toLocaleString('en-US')} independent workflow runs each.` },
];

const metricCards = (prefix: string, metrics: readonly MetricCardData[], titleSize: 'lg' | 'xl'): NestedElement => ({
  id: `${prefix}-metrics`,
  type: 'Grid',
  props: { columns: 3 },
  children: metrics.map((metric, index) => ({
    id: `${prefix}-metric-${index + 1}`,
    type: 'Card' as const,
    props: { title: metric.title, eyebrow: metric.eyebrow, titleSize },
    children: [prose(`${prefix}-metric-${index + 1}-body`, [paragraph(metric.body)])],
  })),
});

const COST_COLUMNS: TableColumns = ['Workload', 'Live only', 'Batch only*', 'Auto (expected)', 'Saving vs live'];

const COST_ROWS: TableRows = WORKLOAD_RESULTS.map((row) => [
  row.label,
  formatUsd(row.liveOnly),
  formatUsd(row.batchOnly),
  formatUsd(row.automatic),
  formatPercent(row.savingVsLive),
]);

const RATE_COLUMNS: TableColumns = ['Per million tokens', 'Live', 'Batch'];

const RATE_ROWS: TableRows = [
  ['Ordinary input', formatUsd(PRICES.live.input), formatUsd(PRICES.batch.input)],
  ['Cache read', formatUsd(PRICES.live.cacheRead), formatUsd(PRICES.batch.cacheRead)],
  ['Short cache write', formatUsd(PRICES.live.cacheWrite), formatUsd(PRICES.batch.cacheWrite)],
  ['Output', formatUsd(PRICES.live.output), formatUsd(PRICES.batch.output)],
];

const BOUNDARY_COLUMNS: TableColumns = ['Gain', 'Cost', 'Bound'];

const BOUNDARY_ROWS: TableRows = [
  ['Lower inference cost', 'Batch waits for its size or time limit', 'Cache loss can erase the saving'],
  ['Less RAM over time', 'Snapshots use disk and I/O', `Fleet first, sharded by workspace and family; at most ${HARDWARE.activeSlots} slots run per pool; a claimed turn-job materialises on the claiming host from its cached root plus the home delta — no live VM moves between hosts; frozen state persists as one snapshot sealed with its private home disk, the read-only root stays shared and unduplicated`],
  ['Sandboxed agents', 'Snapshot and restore add CPU and disk work; replies wait for slots when all are busy', 'CPU core count is unchanged'],
  ['Policy per VM', 'Auto needs measured cache hits', 'The fleet grows by adding idle worker hosts; shards bound placement, never moves'],
  ['Shared cluster for a family', 'One service VM per run holds RAM while live; the first tool call after an idle freeze waits for its restore', 'Per-run cost, independent of fan-out; resident mode trades RAM for zero wake latency'],
  ['Time across freezes', 'Wall clock steps at restore; guest-held tokens and certificates may lapse while the VM sleeps', 'Host re-mints credentials; agents revalidate leases and state on resume'],
];

const BOUNDS_PARA: ProseBlocks = [
  paragraph('A VM can declare its desired route policy or leave the decision to auto detection. Keep interactive steps and warm-cache steps live. Send cache-cold steps with deadline slack to batch. A family that shares a cluster pays for one service VM per run.'),
];

const BREAK_EVEN_CODE = `C_live  = (1 - h_live) × P_i + h_live × P_r + (O/I) × P_o
C_batch = ${formatCoeff(PRICES.batch.input / PRICES.live.input)} × ((1 - h_batch) × P_i + h_batch × P_r) + (O/I) × ${formatCoeff(PRICES.batch.output / PRICES.live.output)} × P_o

Batch is cheaper when:
h_live < ${formatCoeff(BREAK_EVEN.intercept)} + ${formatCoeff(BREAK_EVEN.batchCache)} × h_batch + ${formatCoeff(BREAK_EVEN.output)} × O/I`;

const example = BREAK_EVEN.example;

const costGap = section('cost-gap', '01 · The wait', 'A thousand copies of the same job. None needs an instant answer.', [
  {
    id: 'cost-gap-steps',
    type: 'NumberedList',
    props: {
      label: 'Why waiting works here',
      items: [
        'Same work, many times. Each unit runs the same workflow on its own. Each run can make several model requests.',
        'Nobody waits. No person is blocked on the result. The result must arrive before its deadline — not now.',
        `Waiting is cheaper. Batch is slower than live, and charges ${batchRate} of the live price.`,
      ],
    },
    children: [],
  },
  metricCards('cost-gap', ECONOMICS_METRICS, 'xl'),
  callout('cost-gap-callout', 'One catch: reuse can beat waiting.', [
    paragraph(`Instructions the model has just read can be reused from cache for ${cacheReadRate} on this profile — sometimes cheaper than waiting earns. So the system does not batch everything. Each request is priced on its own, and kept live when reuse wins.`),
  ], 'warning'),
], 'A software factory runs one short workflow — a migration, test generation, a review sweep — on hundreds or thousands of separate units. Each unit can wait minutes or hours.');

const routing = section('routing', '06 · The route', 'Trap it. Price it. Freeze only when waiting pays.', [
  { id: 'routing-figure', type: 'Diagram', props: { id: 'batch-routing' }, children: [] },
  {
    id: 'routing-steps',
    type: 'NumberedList',
    props: {
      label: 'How each agent is routed',
      items: [
        'Trap. Every call arrives at the same local endpoint. The agent never learns which road ran.',
        'Bound, then price the agent. Auto leaves both roads open; a declared per-agent policy can narrow them first. The core measures each agent separately — cache reads, writes, expiry, tool time — then prices that agent’s own next call. The clearly cheaper road wins for that agent; a near-tie stays live. One agent’s cold traffic never moves another agent.',
        'Freeze one agent at its own turn boundary when waiting pays. Its VM goes to disk while the call waits; siblings and async branches stay live. A parent blocked in a synchronous delegation freezes with its child; an async parent does not. The reply puts the frozen agent back in the queue as a turn-job. Any idle worker host in its shard claims it and materialises it locally — no gang resume, no lockstep freeze.',
      ],
    },
    children: [],
  },
  callout('routing-callout', 'The cache is the main exception.', [
    paragraph('Waiting is cheaper per token, but a warm cache can beat the discount: a prompt the model has just read may cost less live than a cold prompt costs waiting. That is why auto re-prices each agent instead of sending a workload wholesale to batch — and why it keeps re-measuring that agent as its cache warmth drifts. An agent whose members keep running long test suites loses warmth to TTL expiry and cold log tokens; sustained for that agent, that pattern moves it to batch on its own schedule. The calculator models this with a fan-out choice (1:0 solo, 1:1, 1:3, 1:10): independent agents per run scale turns, frozen visits, snapshot disk and slot load, while per-turn tool time stays the per-agent cache driver.'),
  ]),
  {
    id: 'routing-detail',
    type: 'Disclosure',
    props: { label: 'Signals and break-even, in detail', meta: 'signals · formula' },
    children: [
      table('routing-table', 'Route decision signals', ['Signal', 'Why it moves the route'], [
        ['Context length', 'Input cost scales linearly; a longer prompt makes the batch discount larger in dollars.'],
        ['Cache warmth', 'A live cache hit can outweigh the batch discount for repeated prefixes.'],
        ['Deadline', 'Batch waits for size or time limits; a request with no slack stays live.'],
        ['Policy and limits', 'The VM can declare its route; provider quotas and batch windows bound what the core may choose.'],
        ['Cache TTL', 'A prefix that expires before batch inference starts is paid again as ordinary input.'],
      ]),
      prose('routing-detail-prose', [
        paragraph(`Auto screens mean completion and host capacity before it shows a saving. It keeps Live on near ties (less than ${formatPercent(TIE_MARGIN, 0)} cheaper). The token-only break-even below excludes writes, storage, fees, snapshot cycles and retries. The calculator prices these separately where applicable.`),
        paragraph(`Worked example: at ${example.inputTokens.toLocaleString('en-US')} input tokens, ${example.outputTokens.toLocaleString('en-US')} output tokens, and a ${formatPercent(example.liveCache, 0)} live cache fraction, batch wins only when its cache fraction exceeds ${formatPercent(breakEvenBatchCache())}.`),
      ]),
      { id: 'routing-formula-code', type: 'CodeBlock', props: { code: BREAK_EVEN_CODE, language: 'text', surface: 'none' }, children: [] },
    ],
  },
], 'The agent sees one endpoint. Behind it, the core decides per agent: auto prices each permitted road for that agent and takes the cheaper, unless the agent has declared its road.');

const architecture = section('architecture', '02 · Architecture', 'Freeze the whole agent. Resume it anywhere.', [
  prose('architecture-prose', [
    paragraph('Start from your existing OCI image. Run it unchanged in its own microVM and kernel, on a shared read-only root. Give the agent one private, writable home disk: caches, installs and session state go there, never to the root. The hypervisor is the hard boundary — host and neighbouring guests stay unreachable even if agent and tools are compromised. The guest reaches the host only through core-mediated channels (vsock, virtio-socket), and holds secret placeholders by name; real credentials stay at the host (§03).'),
    paragraph('Now make waiting cheap. Freeze guest memory, device state and the private home disk as one snapshot; the shared root stays out of it. A frozen agent costs disk, not RAM. Scale is then a queue problem, not a migration problem: an idle host claims a turn-job, fetches the home delta by digest, materialises the agent on its cached root, runs to the turn boundary, publishes the new delta, and acks. No live VM moves. A family that shares a cluster gets one service VM per run (§04).'),
  ]),
  { id: 'architecture-figure', type: 'Diagram', props: { id: 'batch-architecture' }, children: [] },
  {
    id: 'architecture-reasons',
    type: 'FeatureGroup',
    props: {
      label: 'Three bets in this design',
      presentation: 'ruled',
      columns: 3,
      items: [
        { title: 'Bet 1: the hypervisor is the boundary.', icon: 'shield-check', body: `At most ${HARDWARE.activeSlots} agents run at once; hundreds more wait frozen on disk. Each runs in its own sandbox. If one goes wrong, its tools, files and mistakes stay sandboxed — they cannot reach the host or neighbouring sandboxes.` },
        { title: 'Bet 2: freeze everything, wait on disk.', icon: 'hard-drive', body: 'Not just the conversation: the VM captures the whole environment — guest memory, agent code, tools, configuration, home directory and work in progress — and freezes it to disk as one unit: a snapshot of memory and device state, sealed together with its private home disk. The shared read-only root is never duplicated into the snapshot; only an image that opted into a writable root adds its private upper-layer divergence. Waiting costs disk, not RAM. An idle host claims the turn-job and materialises it locally — never by moving a live VM.' },
        { title: 'Bet 3: keep the image unchanged.', icon: 'puzzle-piece', body: ['Pull a standard OCI image from any registry — Docker Hub, GHCR, a private registry — onto the shared read-only root: entrypoint and files untouched, environment names intact, home fully writable for caches, installs and session state, temp capped. An image that needs a writable root declares it in its profile and gets a private copy-on-write upper layer. Host-configured secret overrides swap placeholders for real credentials on the wire. No new registry, no re-push; the orchestrator pins the digest it pulled, so every freeze and resume uses that exact image. The one bound: the image must be Linux for the host architecture — an arm64 image on Apple Silicon. Sub-agents run as separate VMs through the host broker (§04). Best fit: one highly optimal loop — as in ', linkRun(freeHandUrl, 'FreeHand'), ' and ', linkRun('https://pi.dev/', 'Pi'), '.'] },
      ],
    },
    children: [],
  },
  callout('architecture-callout', 'Pressure-test this design.', [
    paragraph('Three claims carry the design, and each can fail. (1) Materialise: fetching the delta and restoring the snapshot must cost less than the turn earns. Short turns may break this. (2) Shard: workspace and family keys keep shared state local, but one hot shard can still saturate while other hosts idle. (3) Atomicity: publish-delta, ack, and lease expiry must agree after a crash mid-turn, or the same turn runs twice. §03–§05 give the mechanisms. The numbers decide whether you believe them.'),
  ], 'warning'),
], 'Run your image in a sealed room, freeze the whole agent to disk, and let any idle host in the shard resume it. No live migration. Add hosts; do not move running work. The open questions are in §03–§05: boundary, spawn, queue.');

const sealedRoom = section('sealed-room', '03 · The sealed room', 'Read-only root. Writable home. Secrets at the host.', [
  prose('sealed-room-prose', [
    { kind: 'h3', text: 'Read-only root. Writable home. Hard boundary.' },
    paragraph('Our signed guest OS runs your OCI image — entrypoint, files, environment names — pulled by digest from your registry onto a shared read-only root, started by the in-guest OCI runtime. The root stays read-only, enforced by the host at the block device; every agent on the host maps the same backing. Each agent gets its own fully writable private home disk and capped temp space: tools write caches, installs and session state to home as usual, never to the root. An image that genuinely needs a writable root declares it in its profile and gets a private copy-on-write upper layer instead — the exception, not the default. Each agent gets its own microVM and kernel: Firecracker/KVM on Linux, Virtualization.framework on macOS. The hypervisor is the boundary — host and neighbouring guests stay unreachable even if agent and tools are compromised — and the guest reaches the host only through core-mediated channels (vsock, virtio-socket). The host speaks containerd; an agent’s kubectl or helm talks through the host to your cluster — or to the family’s own service VM (§04). No new API.'),
    { kind: 'h3', text: 'Secrets by name. Credentials at the host.' },
    paragraph('Configure the overrides on the host: name → credential, allowed hosts — OPENAI_API_KEY, GITHUB_TOKEN. Your image ships a placeholder under each name, and tools use the names as normal. On the wire, the proxy swaps the placeholder for the real credential on every request to a configured host — the LLM endpoint, or configured HTTPS egress. Refresh stays host-side too: when an OAuth access token expires, the host refreshes it, and the guest only ever sees the placeholder. Credentials that must be minted or signed where they are used — cloud IAM authenticators, short-lived cluster tokens — take a second road: a thin exec plugin in the guest asks a host broker over vsock, and the broker returns a short-lived, narrowly scoped credential. The core can also hold a call for batch, replaying the reply as a live stream. Only the placeholder freezes and resumes. No header, no swap: SSH and raw databases use Git-over-HTTPS or a host protocol proxy. Overrides are host configuration, not inspection: a name with no override passes through as the builder left it. The orchestrator enables secret-free guests; it does not police them.'),
  ]),
  { id: 'sealed-room-figure', type: 'Diagram', props: { id: 'batch-isolation' }, children: [] },
  callout('sealed-room-callout', 'One stable endpoint.', [
    paragraph('Unconfigured names pass through as built. Configured names carry placeholders in the guest, real credentials only on the wire.'),
    paragraph(`The proxy traps calls; the core speaks the provider protocol. Freeze and restore take little time next to inference and tool time, at a derived cost of $${ESTIMATE.snapshotCostPerAttemptUsd.toFixed(5)} per suspend/restore cycle at default host and disk rates (freeze/restore seconds at the slot rate, plus snapshot write and storage) — provided the host releases each suspended VM's memory. When holding the slot resident through a short wait is cheaper, Auto holds instead of freezing.`),
  ]),
  {
    id: 'sealed-room-backends',
    type: 'Disclosure',
    props: { label: 'One backend per host OS, in detail', meta: 'Linux · macOS · freeze · channels' },
    children: [
      table('sealed-room-backends-table', 'One backend per host OS', ['Capability', 'Linux · KVM', 'macOS · Virtualization.framework'], [
      ['Reference VMM', 'Firecracker — proven by AWS Lambda and Fargate. Cloud Hypervisor and QEMU are alternatives.', 'VZVirtualMachine through a native helper. libkrun-class VMMs sit below the same API.'],
      ['Guest', 'Linux, x86_64 or aarch64. Your OCI image runs as published, started by the in-guest OCI runtime.', 'Linux, arm64 to match the host. Image platform is picked at pull time.'],
      ['Freeze to disk', 'Snapshot of memory and device state, sealed with the private home disk: sync, pause, snapshot, seal.', 'saveMachineStateTo (macOS 14+) after the home disk syncs — then the same seal.'],
      ['Roots and home', 'One shared read-only root disk mapped into every VM; a sparse per-agent home disk beside it — written blocks only. Writable-root images add a reflink copy-on-write upper on a Btrfs or XFS store.', 'Same shared read-only root; per-agent home disk by APFS clonefile. Writable-root images add an APFS-cloned upper layer.'],
      ['Guest-to-host channel', 'vsock: one fixed port per service — model calls, credential substitution, control.', 'Virtio socket: same ports, same services.'],
      ['Credential attach', 'Host core: configured overrides — placeholders in guest, real credentials on the wire.', 'Host core: configured overrides — placeholders in guest, real credentials on the wire.'],
      ['Clock at restore', 'Monotonic frozen with the VM; wall stepped to host time before vCPUs start (clock_realtime — host kernel ≥ 5.16, TSC clocksource).', 'Same contract; exact restore behaviour spike-gated with the backend.'],
      ['Shared cluster service VM', 'One k3s VM per family run; an ensure job brings it up and agents claim work only once it reports ready; frozen only when no family agent is live.', 'Same; same shard as the family it serves.'],
      ['Agent spawn', 'Host broker over the control port of the same channel: spawn / wait / cancel. Each child runs in its own VM (§04).', 'Host broker over the control port of the same channel: spawn / wait / cancel. Each child runs in its own VM (§04).'],
      ['Status', 'Roadmap design target — not yet built. Host requirement: a Btrfs or XFS disk store — ext4 has no reflink.', 'Roadmap design target — spike-gated, not yet built: restore rules, save size and time at target VM size.'],
      ]),
    ],
  },
], 'Inside the boundary: what the image may touch, and where credentials live.');

const agents = section('agents', '04 · Agents spawning agents', 'One VM per agent. Agents still spawn agents.', [
  prose('agents-prose', [
    { kind: 'h3', text: 'Built-in spawner off. Orchestrator tools on.' },
    paragraph('A built-in sub-agent is a thread in the parent loop: one memory space, one freeze unit, no slot of its own. The image disables that spawner and registers the orchestrator\u2019s MCP tools instead, allowed by name. Same entrypoint. Only delegation leaves the process.'),
  ]),
  table('agents-harness-table', 'Harness compatibility: built-in spawner off, orchestrator tools in', ['Harness', 'Built-in spawner off', 'Orchestrator tools in'], [
    ['Claude Code', 'A deny rule removes the Agent tool from the model\u2019s context in every permission mode; a depth setting stops nesting.', 'Image-side MCP registration, loaded exclusively in headless runs; orchestrator tools allowed by name.'],
    ['Codex', 'agents.enabled off, both multi_agent features off, pinned where a repo config cannot re-enable them.', '[mcp_servers] entry in the image config, required \u2014 a missing broker fails startup closed.'],
    ['Pi and shell harnesses', 'No core spawner to remove: ship no sub-agent package, exclude the tool if one was installed.', 'mcp.json registration \u2014 or the CLI twin over the same guest socket.'],
  ]),
  prose('agents-prose-2', [
    paragraph('Fail-closed: if the orchestrator tools cannot load, the harness stops at startup \u2014 no fallback to built-in threads. The image build proves the tool list: no built-in spawner, orchestrator tools answer. Presentation is profile-chosen per image (server and tool names; spawn / wait or one sync delegate); broker verbs never change, and there is one spawn surface, never two.'),
  ]),
  { id: 'agents-spawn', type: 'Mount', props: { island: 'batch-spawn-illustration' }, children: [] },
  prose('agents-service-vm-prose', [
    { kind: 'h3', text: 'A service VM when the family shares a cluster.' },
    paragraph('When every agent in a family must reach the same Kubernetes cluster, the cluster gets its own VM — a service VM, not an agent VM. It runs k3s as a guest service under a small supervisor: no agent loop, no model calls routed to it, no per-agent pricing. It lives for one run and dies with it. Each agent reaches the API only through the host: the guest talks vsock to the host fabric, the host routes to the service VM. A child agent inherits the endpoint and may only narrow its role — the same narrow-only rule as secrets. The parent’s VM never hosts the cluster: a blocked parent freezes with its child, and the cluster would freeze exactly while the child works.'),
    paragraph('The service VM freezes only when no agent in the family is live — every agent frozen at its turn boundary, or finished. It then waits on disk with them and costs no RAM. The cluster is wanted state, not wake order: an ensure job brings the service VM up (one atomic claim, so concurrent needs single-flight), and an agent turn-job is claimable only once the cluster reports ready. A profile may instead keep it resident and pay its RAM continuously. Either way the family pays for one cluster VM per run, whatever the fan-out.'),
  ]),
  {
    id: 'agents-steps',
    type: 'NumberedList',
    props: {
      label: 'What the figure does not show',
      items: [
        'One channel. The in-guest proxy forwards the call over the control port (vsock; virtio-socket on macOS, one fixed port per service). Freeze resets the transport: the daemon reconnects and replays unacked calls under the same idempotency key. The host authenticates by VM instance.',
        'Budgets and deadlock. The broker caps depth, live nodes, parallel branches, and deadline; over budget, spawn rejects. A blocking wait freezes the parent and frees its slot (§05) \u2014 a parent holding the last slot while its child needs one would wait forever.',
        'The child. A fresh boot from the sealed image by default, or a fork of the parent snapshot and home disk under a new identity where the profile says so. Its own VM, kernel, private home disk, and slot; the read-only root stays shared.',
        'Secrets and join. Secret names are inherited and narrow-only: a child may drop names, never widen them; the host still swaps on the wire. The broker stores the exit record before freeing the slot, then resumes the parent: status inline, large artifacts by reference.',
      ],
    },
    children: [],
  },
], 'Built-in sub-agents cannot freeze or bill separately. Turn them off; every spawn becomes a turn-job an idle worker host pulls.');

const queue = section('queue', '05 · The queue', `${HARDWARE.activeSlots} at a time. The rest wait on disk.`, [
  prose('queue-prose', [
    paragraph('The queue holds frozen agents on disk. Work can be bigger than RAM: waiting agents cost a disk snapshot each and almost no RAM, however many there are. Only live VMs hold real memory — including a family’s shared cluster VM while it stays resident; idle-frozen, it waits on disk with its agents and costs no RAM.'),
    paragraph('A reply does not wake its agent directly. It puts the agent back in the shard queue as a turn-job, and replies wait their turn for a free slot.'),
  ]),
  { id: 'queue-figure', type: 'Diagram', props: { id: 'batch-queue' }, children: [] },
  {
    id: 'queue-steps',
    type: 'NumberedList',
    props: {
      label: 'How a slot turns over',
      items: [
        'Wait frozen. A paused agent sits on disk as one snapshot. The host keeps almost no RAM for it.',
        'A worker host goes idle. A running agent finishes, or freezes again to wait for its next batch reply. Either way its host claims the next job.',
        `Next job is claimed and materialised locally. At most ${HARDWARE.activeSlots} run at once per pool, so agent peak RAM is capped at ${HARDWARE.activeSlots} × ${HARDWARE.activeVmMiB} MiB = ${gib(HARDWARE.activeSlots * HARDWARE.activeVmMiB / 1024)}, plus any resident shared cluster VM — however long the queue grows. Disk use grows instead: one ${HARDWARE.snapshotMiB} MiB snapshot, plus only the disk blocks it actually wrote, per waiting agent. These are the modelled Linux reference-host sizes; each backend measures its own VM and snapshot sizes.`, 
      ],
    },
    children: [],
  },
  prose('queue-scale-prose', [
    { kind: 'h3', text: 'How scale happens: pull, shards, triggers.' },
    paragraph('No live VM moves between machines. Work travels as a turn-job — workspace reference, home-delta digest, dependency conditions — on a commodity queue (SQS, Redis, Kafka; the product is configuration, not architecture). An idle worker host claims a job, materialises its VM locally from its cached read-only root plus the home delta fetched by digest, runs to the turn boundary, publishes the new delta, and acks. The queue is partitioned into shards by workspace and family, because shared state must never move: agents that share a workspace stay on one shard. Dependencies are desired-state records — cluster up, root cached, credential minted — and small reconcilers ensure them idempotently; a trigger is only a wakeup hint, so a lost or duplicated one is harmless. A job whose dependencies are unmet is simply not claimable yet. The queue owns all coordination state (leases, retries, dead-letter); workers coordinate nothing with each other.'),
    { kind: 'h3', text: 'Clocks: monotonic sleeps, wall time steps.' },
    paragraph('Each VM keeps two clocks. The kernel monotonic clock freezes with the VM and resumes where it stopped — timers inside the guest never fire during a freeze, and deadlines measured on it stay suspend-aware. Wall time cannot freeze: certificates, tokens and leases on other machines keep ageing in real time, so the host steps the guest wall clock to real time as part of restore, before any guest code runs. The host is the only time authority; the guest time daemon slews small drift while running and steps only at restore, signalled by VMGenID. Monotonic clocks are never shared between VMs. On resume an agent revalidates what the world did without it — leases, tokens, rollout state — because server-side expiry ran in real time while it slept.'),
  ]),
  callout('queue-callout', 'The queue never moves peak RAM.', [
    paragraph(`At the modelled load of ${ESTIMATION_DEFAULTS.jobsPerHour.toLocaleString('en-US')} workflow runs an hour, about ${Math.round(frozenAvg)} agents sit frozen on average; sizing disk (mean + 3√mean) is ${snapshotGiB(ESTIMATE.sizingFrozenDiskGiB ?? 0)} while RAM stays at the ${gib(ESTIMATE.peakRamGiB)} cap. Sparse loads freeze less than this steady average suggests. Try other loads in §07.`),
  ]),
], 'Idle workers pull the next turn-job. Waiting is cheap, running is capped per shard, and the queue absorbs the rest.');

const costResults = section('cost-results', '07 · Your workload', 'What waiting saves on your workload.', [
  prose('calculator-prose', [
    paragraph('Pick a workload to estimate cost and host use per workflow run. The default mix and the table below use the same estimator. The estimates assume a steady arrival rate. They are not a quote or a completion guarantee.'),
  ]),
  { id: 'calculator-mount', type: 'Mount', props: { island: 'batch-calculator' }, children: [] },
  {
    id: 'cost-assumptions',
    type: 'Disclosure',
    props: { label: 'How the numbers were modelled', meta: 'rates · caches · host bounds' },
    children: [
      table('cost-results-table', 'Cost per 1,000 jobs by published workload', COST_COLUMNS, COST_ROWS),
      prose('cost-method', [
        paragraph(`For ${taskCount} runs of ${DEFAULT_PROFILE.model}, Auto costs ${formatUsd(COST_TOTALS.automatic)} versus ${formatUsd(COST_TOTALS.liveOnly)} for Live only (${formatPercent(COST_TOTALS.savingVsLive)} less). All three columns are expected costs including expiry/retry effects where they apply. Batch only is not screened for queue or deadline limits and may be infeasible.`),
        paragraph(`If both repair steps read only ${formatPercent(COLD_REPAIR_SHARE, 0)} of tokens from Live cache, those same routes save ${formatPercent(COLD_COMPARISON.savingVsLive)} versus the colder Live-only baseline. This comparison keeps the original routes rather than letting Auto adapt.`),
        { kind: 'p', runs: ['The workload steps are templates. Their tokens and tool time spread across model turns, but every frozen request incurs a full provider wait and snapshot cycle. The turn counts and new-token shares are planning assumptions informed by ', linkRun('https://arxiv.org/html/2606.30560v1', 'TraceLab'), '.'] },
        paragraph(`RAM over time falls from ${formatNumber(ESTIMATE.liveRamHoursPer1000, 2)} to ${formatNumber(ESTIMATE.autoRamHoursPer1000, 2)} GiB·h per 1,000 runs. A typical Batch request waits ${formatNumber(PUBLISHED_BATCH.typicalWaitSeconds / 60, 0)} minutes in the model. Batch expiry is ${formatNumber((PUBLISHED_BATCH.expirySeconds ?? 0) / 3600, 0)} hours on this endpoint. VM sizing excludes the host OS, file cache and private file changes. Frozen-disk sizing is modelled on snapshot size; private written blocks are measured per backend before they enter the numbers. A family that shares a cluster pays for one service VM per run, priced by the calculator’s advanced cluster mode.`),
      ]),
      table('cost-rates-table', `Token rates (${DEFAULT_PROFILE.model})`, RATE_COLUMNS, RATE_ROWS),
      prose('provider-scope', [
        paragraph(`The catalog snapshot is dated ${CATALOG_DATE}. Open the calculator’s rate details to see the exact endpoint, supported modes, rate bands, cache rules and vendor sources. A completion target is not a hard expiry. Where expiry billing is not established, the calculator exposes the assumption.`),
      ]),
    ],
  },
]);

const boundaries = section('boundaries', '08 · Boundaries', 'What you pay for the saving.', [
  prose('boundaries-prose', BOUNDS_PARA),
  table('boundaries-table', 'Gain, cost, and bound', BOUNDARY_COLUMNS, BOUNDARY_ROWS),
  callout('boundaries-callout', 'Measure cache hits before you scale.', [
    paragraph('The break-even depends on measured cache hits and misses per route, provider, model, and workflow step. Start with one workload on one shard, prove the saving, then add worker hosts to the fleet.'),
  ]),
], 'Savings are real and bounded by cache loss, deadline slack, snapshot disk, queue depth, slot count, and shard scope.');

export const batch = defineNestedSurface({
  id: 'batch',
  primaryAction: '/batch/#cost-results',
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
          eyebrow: 'Batch orchestration · work that can wait',
          title: 'Work that can wait should not pay to be instant.',
          lead: 'Most agent work is not urgent. Each job follows the same instructions, waits for the model, and moves on. This system spots the jobs that can wait, sends them down a slower and cheaper road, then hands each waiting agent\u2019s next turn to whichever worker host is idle. Urgent work stays instant. The estimator on this page is built; the orchestrator machinery it prices is roadmap design, not yet built.',
        },
        children: [
          {
            id: 'top-badges',
            type: 'Cluster',
            props: { gap: 'tight' },
            children: [
              { id: 'badge-saving', type: 'Badge', props: { label: 'Lower cost for patient work', variant: 'accent', dot: true }, children: [] },
              { id: 'badge-batch', type: 'Badge', props: { label: 'Priced for waiting, not urgency', variant: 'primary' }, children: [] },
              { id: 'badge-policy', type: 'Badge', props: { label: 'Hands-free, or under your control', variant: 'plate' }, children: [] },
              { id: 'badge-roadmap', type: 'Badge', props: { label: 'Orchestrator: roadmap — not yet built', variant: 'accent', dot: true }, children: [] },
            ],
          },
          {
            id: 'top-cta',
            type: 'CTAGroup',
            props: {
              primary: { label: 'How it works', href: '/batch/#routing' },
              secondary: { label: 'See the modelled numbers', href: '/batch/#cost-results' },
            },
            children: [],
          },
        ],
      },
      costGap,
      architecture,
      sealedRoom,
      agents,
      queue,
      routing,
      costResults,
      boundaries,
    ],
  },
});

export default batch;
