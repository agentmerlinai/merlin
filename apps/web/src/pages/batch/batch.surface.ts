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
  ['Less RAM over time', 'Snapshots use disk and I/O', `Single host first; resume capped at ${HARDWARE.activeSlots} slots; no persisted filesystem yet`],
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

const routing = section('routing', '04 · The route', 'Trap it. Price it. Freeze only when waiting pays.', [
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

const architecture = section('architecture', '02 · Architecture', 'A sealed room for every agent.', [
  prose('architecture-prose', [
    paragraph('Each agent runs alone in a Firecracker microVM: a KVM guest with its own kernel and a minimal set of virtual devices. The boundary is the hypervisor, not a container namespace — the host kernel and neighbouring guests stay unreachable even if the agent or its tools are compromised. Tools and files live inside the guest; the host is reachable only through channels the core mediates.'),
    paragraph('Inside the guest, a proxy bound to the loopback interface presents the standard OpenAI/Anthropic-compatible endpoint the agent is already configured for, so no harness changes. It forwards each call over vsock, the VM-to-host channel, to the Rust core. Provider credentials stay in the core, never in the guest. The core holds the provider connection itself, so it can answer at once, hold the call for batch while the guest is frozen, then restore the guest and replay the reply through the proxy as a stream indistinguishable from a live one.'),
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
        { title: 'Freeze the whole setup.', icon: 'hard-drive', body: 'Not just the conversation: the VM captures the whole environment — guest memory, agent code, tools, configuration and work in progress — and freezes it to disk as a single moment. Waiting costs disk, not RAM. Resuming needs a free slot — then it restores that exact environment.' },
        { title: 'Any harness, unchanged.', icon: 'puzzle-piece', body: ['Existing harnesses run in the sandbox unchanged, and any future harness that fits a microVM will too. Best fit: one highly optimal loop with no sub-agents — as in ', linkRun(freeHandUrl, 'FreeHand'), ' and ', linkRun('https://pi.dev/', 'Pi'), '.'] },
      ],
    },
    children: [],
  },
  callout('architecture-callout', 'One stable endpoint.', [
    paragraph(`The proxy traps calls; the core speaks the provider protocol. Freeze and restore take little time next to inference and tool time, at a derived cost of $${ESTIMATE.snapshotCostPerAttemptUsd.toFixed(5)} per suspend/restore cycle at default host and disk rates (freeze/restore seconds at the slot rate, plus snapshot write and storage) — provided the host releases each suspended VM's memory. When holding the slot resident through a short wait is cheaper, Auto holds instead of freezing.`),
  ]),
], 'Start on one machine, then spread out. A paused agent will later wake on any host in the pool, so work grows across many machines, slot by slot, instead of stopping at one host\'s limit.');

const queue = section('queue', '03 · The queue', `${HARDWARE.activeSlots} at a time. The rest wait on disk.`, [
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
        `Next in queue resumes. At most ${HARDWARE.activeSlots} run at once, so peak RAM is capped at ${HARDWARE.activeSlots} × ${HARDWARE.activeVmMiB} MiB = ${gib(HARDWARE.activeSlots * HARDWARE.activeVmMiB / 1024)} — however long the queue grows. Disk use grows instead: one ${HARDWARE.snapshotMiB} MiB snapshot per waiting agent.`,
      ],
    },
    children: [],
  },
  callout('queue-callout', 'The queue never moves peak RAM.', [
    paragraph(`At the modelled load of ${ESTIMATION_DEFAULTS.jobsPerHour.toLocaleString('en-US')} workflow runs an hour, about ${Math.round(frozenAvg)} agents sit frozen on average; sizing disk (mean + 3√mean) is ${snapshotGiB(ESTIMATE.sizingFrozenDiskGiB ?? 0)} while RAM stays at the ${gib(ESTIMATE.peakRamGiB)} cap. Sparse loads freeze less than this steady average suggests. Try other loads in §05.`),
  ]),
], 'Agents resume one slot at a time. Waiting is cheap, running is capped, and the queue absorbs the rest.');

const costResults = section('cost-results', '05 · Your workload', 'What waiting saves on your workload.', [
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
        paragraph(`RAM over time falls from ${formatNumber(ESTIMATE.liveRamHoursPer1000, 2)} to ${formatNumber(ESTIMATE.autoRamHoursPer1000, 2)} GiB·h per 1,000 runs. A typical Batch request waits ${formatNumber(PUBLISHED_BATCH.typicalWaitSeconds / 60, 0)} minutes in the model. Batch expiry is ${formatNumber((PUBLISHED_BATCH.expirySeconds ?? 0) / 3600, 0)} hours on this endpoint. VM sizing excludes the host OS, file cache and private file changes.`),
      ]),
      table('cost-rates-table', `Token rates (${DEFAULT_PROFILE.model})`, RATE_COLUMNS, RATE_ROWS),
      prose('provider-scope', [
        paragraph(`The catalog snapshot is dated ${CATALOG_DATE}. Open the calculator’s rate details to see the exact endpoint, supported modes, rate bands, cache rules and vendor sources. A completion target is not a hard expiry. Where expiry billing is not established, the calculator exposes the assumption.`),
      ]),
    ],
  },
]);

const boundaries = section('boundaries', '06 · Boundaries', 'What you pay for the saving.', [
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
      queue,
      routing,
      costResults,
      boundaries,
    ],
  },
});

export default batch;
