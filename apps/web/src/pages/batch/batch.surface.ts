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

/* The batch-orchestration page. Visuals carry the argument in order — price
   metrics, routing diagram, architecture diagram, result metrics. Tables and
   disclosures hold the evidence underneath. Every figure comes from the
   simulation module; the closed catalog exposes no chart primitive. */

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
  ['Less RAM over time', 'Snapshots use disk and I/O', `Single host first; resume capped at ${HARDWARE.activeSlots} slots; snapshots resume only on compatible hosts (same architecture, same backend version); frozen VMs persist as one snapshot sealed with its cloned disk — only written blocks are private`],
  ['Sandboxed agents', 'Snapshot and restore add CPU and disk work; replies wait for slots when all are busy', 'CPU core count is unchanged'],
  ['Policy per VM', 'Auto needs measured cache hits', 'Multi-machine moves are a later phase'],
];

const BOUNDS_PARA: ProseBlocks = [
  paragraph('A VM can declare its desired route policy or leave the decision to auto detection. Keep interactive steps and warm-cache steps live. Send cache-cold steps with deadline slack to batch.'),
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

const routing = section('routing', '05 · The route', 'Trap it. Price it. Freeze only when waiting pays.', [
  { id: 'routing-figure', type: 'Diagram', props: { id: 'batch-routing' }, children: [] },
  {
    id: 'routing-steps',
    type: 'NumberedList',
    props: {
      label: 'How each call is routed',
      items: [
        'Trap. Every call arrives at the same local endpoint. The agent never learns which road ran.',
        'Bound, then price. Auto leaves both roads open; a declared VM policy can narrow them first. The core then prices each permitted road for this call — the clearly cheaper one wins, and a near-tie stays live.',
        'Freeze when the host can release the slot. The VM goes to disk while the call waits. The reply puts it back in the queue. A free slot wakes it.',
      ],
    },
    children: [],
  },
  callout('routing-callout', 'The cache is the main exception.', [
    paragraph('Waiting is cheaper per token, but a warm cache can beat the discount: a prompt the model has just read may cost less live than a cold prompt costs waiting. That is why auto re-prices every call instead of sending a workload wholesale to batch — and why it keeps re-measuring as cache warmth drifts.'),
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
], 'The agent sees one endpoint. Behind it, the core re-decides every call: auto prices each permitted road and takes the cheaper, unless the VM has declared its road.');

const architecture = section('architecture', '02 · Architecture', 'Your Docker image, unchanged. A sealed room around it.', [
  prose('architecture-prose', [
    { kind: 'h3', text: 'Unchanged image. Hard boundary.' },
    paragraph('Our signed guest OS runs your OCI image exactly as published — entrypoint, files, environment names — pulled by digest from your registry onto a per-VM clone of a read-only base, started by the in-guest OCI runtime. Each agent gets its own microVM and kernel: Firecracker/KVM on Linux, Virtualization.framework on macOS. The hypervisor is the boundary — host and neighbouring guests stay unreachable even if agent and tools are compromised — and the guest reaches the host only through core-mediated channels (vsock, virtio-socket). The host speaks containerd, so your Docker/Kubernetes tooling drives it. No new API.'),
    { kind: 'h3', text: 'Secrets by name. Credentials at the host.' },
    paragraph('Configure the overrides on the host: name → credential, allowed hosts — OPENAI_API_KEY, GITHUB_TOKEN. Your image ships a placeholder under each name, and tools use the names as normal. On the wire, the proxy swaps the placeholder for the real credential on every request to a configured host — the LLM endpoint, or configured HTTPS egress. Refresh stays host-side too: when an OAuth access token expires, the host refreshes it, and the guest only ever sees the placeholder. The core can also hold a call for batch, replaying the reply as a live stream. Only the placeholder freezes and resumes. No header, no swap: SSH and raw databases use Git-over-HTTPS or a host protocol proxy. Overrides are host configuration, not inspection: a name with no override passes through as the builder left it. The orchestrator enables secret-free guests; it does not police them.'),
  ]),
  { id: 'architecture-figure', type: 'Diagram', props: { id: 'batch-architecture' }, children: [] },
  {
    id: 'architecture-reasons',
    type: 'FeatureGroup',
    props: {
      label: 'Why a sealed room per agent',
      presentation: 'ruled',
      columns: 3,
      items: [
        { title: 'Security at scale.', icon: 'shield-check', body: `At most ${HARDWARE.activeSlots} agents run at once; hundreds more wait frozen on disk. Each runs in its own sandbox. If one goes wrong, its tools, files and mistakes stay sandboxed — they cannot reach the host or neighbouring sandboxes.` },
        { title: 'Freeze the whole setup.', icon: 'hard-drive', body: 'Not just the conversation: the VM captures the whole environment — guest memory, agent code, tools, configuration and work in progress — and freezes it to disk as one unit: a snapshot of memory and device state, sealed together with its cloned disk. Only blocks your tools actually wrote are private; the rest stays shared with the read-only base image. Waiting costs disk, not RAM. Resuming needs a free slot — then it restores that exact environment.' },
        { title: 'Any Docker image, unchanged.', icon: 'puzzle-piece', body: ['Pull a standard OCI image from any registry — Docker Hub, GHCR, a private registry — and it runs as published: entrypoint and files untouched, environment names intact — host-configured secret overrides swap placeholders for real credentials on the wire. No new registry, no re-push; the orchestrator pins the digest it pulled, so every freeze and resume uses that exact image. The one bound: the image must be Linux for the host architecture — an arm64 image on Apple Silicon. Sub-agents run as separate VMs through the host broker (§03). Best fit: one highly optimal loop — as in ', linkRun(freeHandUrl, 'FreeHand'), ' and ', linkRun('https://pi.dev/', 'Pi'), '.'] },
      ],
    },
    children: [],
  },
  table('architecture-backends-table', 'One backend per host OS', ['Capability', 'Linux · KVM', 'macOS · Virtualization.framework'], [
    ['Reference VMM', 'Firecracker — proven by AWS Lambda and Fargate. Cloud Hypervisor and QEMU are alternatives.', 'VZVirtualMachine through a native helper. libkrun-class VMMs sit below the same API.'],
    ['Guest', 'Linux, x86_64 or aarch64. Your OCI image runs as published, started by the in-guest OCI runtime.', 'Linux, arm64 to match the host. Image platform is picked at pull time.'],
    ['Freeze to disk', 'Snapshot of memory and device state, sealed with the cloned disk: sync, pause, snapshot, seal.', 'saveMachineStateTo (macOS 14+) after the disk syncs — then the same seal.'],
    ['Disk clone', 'Reflink of the read-only base disk on a Btrfs or XFS store: one syscall per VM, blocks diverge on write.', 'APFS clonefile of the read-only base disk: one syscall per VM, blocks diverge on write.'],
    ['Guest-to-host channel', 'vsock: one fixed port per service — model calls, credential substitution, control.', 'Virtio socket: same ports, same services.'],
    ['Credential attach', 'Host core: configured overrides — placeholders in guest, real credentials on the wire.', 'Host core: configured overrides — placeholders in guest, real credentials on the wire.'],
    ['Agent spawn', 'Host broker over the control port of the same channel: spawn / wait / cancel. Each child runs in its own VM (§03).', 'Host broker over the control port of the same channel: spawn / wait / cancel. Each child runs in its own VM (§03).'],
    ['Status', 'Production. Host requirement: a Btrfs or XFS disk store — ext4 has no reflink.', 'Viable, spike-gated: restore rules, save size and time at target VM size.'],
  ]),
  callout('architecture-callout', 'One stable endpoint.', [
    paragraph('Unconfigured names pass through as built. Configured names carry placeholders in the guest, real credentials only on the wire.'),
    paragraph(`The proxy traps calls; the core speaks the provider protocol. Freeze and restore take little time next to inference and tool time, at a derived cost of $${ESTIMATE.snapshotCostPerAttemptUsd.toFixed(5)} per suspend/restore cycle at default host and disk rates (freeze/restore seconds at the slot rate, plus snapshot write and storage) — provided the host releases each suspended VM's memory. When holding the slot resident through a short wait is cheaper, Auto holds instead of freezing.`),
  ]),
], 'Start on one machine, then spread out. A paused agent will later wake on any compatible host in the pool — same architecture, same backend version — so work grows across many machines, slot by slot, instead of stopping at one host\'s limit.');

const agents = section('agents', '03 · Agents spawning agents', 'One VM per agent. Agents still spawn agents.', [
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
  {
    id: 'agents-steps',
    type: 'NumberedList',
    props: {
      label: 'What the figure does not show',
      items: [
        'One channel. The in-guest proxy forwards the call over the control port (vsock; virtio-socket on macOS, one fixed port per service). Freeze resets the transport: the daemon reconnects and replays unacked calls under the same idempotency key. The host authenticates by VM instance.',
        'Budgets and deadlock. The broker caps depth, live nodes, parallel branches, and deadline; over budget, spawn rejects. A blocking wait freezes the parent and frees its slot (§04) \u2014 a parent holding the last slot while its child needs one would wait forever.',
        'The child. A fresh boot from the sealed image by default, or a fork of the parent snapshot and disk under a new identity where the profile says so. Its own VM, kernel, disk clone, and slot.',
        'Secrets and join. Secret names are inherited and narrow-only: a child may drop names, never widen them; the host still swaps on the wire. The broker stores the exit record before freeing the slot, then resumes the parent: status inline, large artifacts by reference.',
      ],
    },
    children: [],
  },
], 'Built-in sub-agents cannot freeze, migrate, or bill separately. Turn them off; every spawn becomes a VM the host schedules.');

const queue = section('queue', '04 · The queue', `${HARDWARE.activeSlots} at a time. The rest wait on disk.`, [
  prose('queue-prose', [
    paragraph('The queue holds frozen agents on disk. Work can be bigger than RAM: waiting agents cost a disk snapshot each and almost no RAM, however many there are. Only agents inside the slots hold real memory.'),
    paragraph('A reply does not wake its agent directly. The reply puts the agent back in the queue. It resumes when a slot frees — when a running agent finishes, or freezes again for its next batch step. Replies wait their turn.'),
  ]),
  { id: 'queue-figure', type: 'Diagram', props: { id: 'batch-queue' }, children: [] },
  {
    id: 'queue-steps',
    type: 'NumberedList',
    props: {
      label: 'How a slot turns over',
      items: [
        'Wait frozen. A paused agent sits on disk as one snapshot. The host keeps almost no RAM for it.',
        'A slot frees. A running agent finishes, or freezes again to wait for its next batch reply. Either way its slot opens.',
        `Next in queue resumes. At most ${HARDWARE.activeSlots} run at once, so peak RAM is capped at ${HARDWARE.activeSlots} × ${HARDWARE.activeVmMiB} MiB = ${gib(HARDWARE.activeSlots * HARDWARE.activeVmMiB / 1024)} — however long the queue grows. Disk use grows instead: one ${HARDWARE.snapshotMiB} MiB snapshot, plus only the disk blocks it actually wrote, per waiting agent. These are the modelled Linux reference-host sizes; each backend measures its own VM and snapshot sizes.`, 
      ],
    },
    children: [],
  },
  callout('queue-callout', 'The queue never moves peak RAM.', [
    paragraph(`At the modelled load of ${ESTIMATION_DEFAULTS.jobsPerHour.toLocaleString('en-US')} workflow runs an hour, about ${Math.round(frozenAvg)} agents sit frozen on average; sizing disk (mean + 3√mean) is ${snapshotGiB(ESTIMATE.sizingFrozenDiskGiB ?? 0)} while RAM stays at the ${gib(ESTIMATE.peakRamGiB)} cap. Sparse loads freeze less than this steady average suggests. Try other loads in §06.`),
  ]),
], 'Agents resume one slot at a time. Waiting is cheap, running is capped, and the queue absorbs the rest.');

const costResults = section('cost-results', '06 · Your workload', 'What waiting saves on your workload.', [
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
        paragraph(`RAM over time falls from ${formatNumber(ESTIMATE.liveRamHoursPer1000, 2)} to ${formatNumber(ESTIMATE.autoRamHoursPer1000, 2)} GiB·h per 1,000 runs. A typical Batch request waits ${formatNumber(PUBLISHED_BATCH.typicalWaitSeconds / 60, 0)} minutes in the model. Batch expiry is ${formatNumber((PUBLISHED_BATCH.expirySeconds ?? 0) / 3600, 0)} hours on this endpoint. VM sizing excludes the host OS, file cache and private file changes. Frozen-disk sizing is modelled on snapshot size; private written blocks are measured per backend before they enter the numbers.`),
      ]),
      table('cost-rates-table', `Token rates (${DEFAULT_PROFILE.model})`, RATE_COLUMNS, RATE_ROWS),
      prose('provider-scope', [
        paragraph(`The catalog snapshot is dated ${CATALOG_DATE}. Open the calculator’s rate details to see the exact endpoint, supported modes, rate bands, cache rules and vendor sources. A completion target is not a hard expiry. Where expiry billing is not established, the calculator exposes the assumption.`),
      ]),
    ],
  },
]);

const boundaries = section('boundaries', '07 · Boundaries', 'What you pay for the saving.', [
  prose('boundaries-prose', BOUNDS_PARA),
  table('boundaries-table', 'Gain, cost, and bound', BOUNDARY_COLUMNS, BOUNDARY_ROWS),
  callout('boundaries-callout', 'Measure cache hits before you scale.', [
    paragraph('The break-even depends on measured cache hits and misses per route, provider, model, and workflow step. Start with one workload on one host, prove the saving, then expand the pool.'),
  ]),
], 'Savings are real and bounded by cache loss, deadline slack, snapshot disk, queue depth and slot count, and single-host scope.');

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
          lead: 'Most agent work is not urgent. Each job follows the same instructions, waits for the model, and moves on. This system spots the jobs that can wait, sends them down a slower and cheaper road, then quietly brings agents back as slots free. Urgent work stays instant.',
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
      agents,
      queue,
      routing,
      costResults,
      boundaries,
    ],
  },
});

export default batch;
