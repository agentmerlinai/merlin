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
} from '../../data/batch-simulation';
import { CATALOG_DATE, DEFAULT_PROFILE } from '../../data/batch-catalog';
import { STEPS, TIE_MARGIN, formatCoeff, formatNumber, formatPercent, formatUsd } from '../../data/batch-workloads';
import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { paragraph, prose, section, table } from '../runtime-helpers';

/* Routing and cost as one argument: a recurring agent scenario (the TTL
   story) states the decision once; the route mechanism follows; the dated
   rates and calculator then prove it. Every figure is computed from the
   batch data modules — no number is hard-coded in this surface. */

const ESTIMATE = PUBLISHED_MIX;
const taskCount = PUBLISHED_RUNS.toLocaleString('en-US');
const example = BREAK_EVEN.example;

const stepById = (id: string) => {
  const step = STEPS.find((candidate) => candidate.id === id);
  if (!step) throw new Error(`runtime-routing: no workload step "${id}"`);
  return step;
};
const repair = stepById('repair-tests');
const review = stepById('code-review');
const docs = stepById('documentation');

const range = (values: readonly number[], format: (value: number) => string): string => {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? format(min) : `${format(min)}–${format(max)}`;
};
const patternFor = (workloadId: string): string => {
  const steps = STEPS.filter((step) => step.workload === workloadId);
  const tool = range(steps.map((step) => step.toolSeconds), (value) => `${value}s`);
  const cache = range(steps.map((step) => step.liveCache), (value) => formatPercent(value, 0));
  return `tool ${tool} · live cache ${cache}`;
};

const SCENARIO_ROWS = [
  [
    'Fast loop',
    `Tool returns quickly. Next turn re-reads the prefix: ${formatPercent(review.liveCache, 0)}–${formatPercent(repair.liveCache, 0)} live cache, measured.`,
    'Live',
    'A cache read costs less than a cold batch input. Warmth beats the discount.',
  ],
  [
    'Long test suite',
    `The suite runs past the TTL. The prefix expires; cold test logs are paid in full. Modelled stress: live cache share falls ${formatPercent(repair.liveCache, 0)} → ${formatPercent(COLD_REPAIR_SHARE, 0)}.`,
    'Batch',
    'Discounted cold tokens beat full live input plus a rewrite — and nothing warm survives to lose.',
  ],
  [
    'Cold, large, output-heavy',
    `${docs.label}: ${formatNumber(docs.inputTokens / 1000, 0)}k input tokens per turn, ${formatPercent(docs.liveCache, 0)} live cache. Little reuse to lose.`,
    'Batch',
    'The discount applies to every token, output included.',
  ],
  [
    'Tight deadline',
    'Cache state is irrelevant — price is never considered.',
    'Live',
    'Batch waits for size or time limits. No slack, no freeze, whatever the saving.',
  ],
];

const COST_ROWS = WORKLOAD_RESULTS.map((row) => [
  row.label,
  patternFor(row.id),
  formatUsd(row.liveOnly),
  formatUsd(row.batchOnly),
  formatUsd(row.automatic),
  formatPercent(row.savingVsLive),
]);

const RATE_ROWS = [
  ['Ordinary input', formatUsd(PRICES.live.input), formatUsd(PRICES.batch.input)],
  ['Cache read', formatUsd(PRICES.live.cacheRead), formatUsd(PRICES.batch.cacheRead)],
  ['Short cache write', formatUsd(PRICES.live.cacheWrite), formatUsd(PRICES.batch.cacheWrite)],
  ['Output', formatUsd(PRICES.live.output), formatUsd(PRICES.batch.output)],
];

const BREAK_EVEN_CODE = `C_live  = (1 - h_live) × P_i + h_live × P_r + (O/I) × P_o
C_batch = ${formatCoeff(PRICES.batch.input / PRICES.live.input)} × ((1 - h_batch) × P_i + h_batch × P_r) + (O/I) × ${formatCoeff(PRICES.batch.output / PRICES.live.output)} × P_o

Batch is cheaper when:
h_live < ${formatCoeff(BREAK_EVEN.intercept)} + ${formatCoeff(BREAK_EVEN.batchCache)} × h_batch + ${formatCoeff(BREAK_EVEN.output)} × O/I`;

export const runtimeRouting = defineNestedSurface({
  id: 'runtime-routing',
  primaryAction: '/runtime/queueing/',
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
          eyebrow: 'Runtime · routing & cost',
          title: 'Trap it. Price it. Freeze only when waiting pays.',
          lead: 'Batch tokens cost less, but waiting can cost more than it saves. Finish a call and start the next within seconds, and the prompt is still cached — re-reading it live beats the batch discount. Let a long test run outlive that cache, and the next call pays full price for a cold prompt plus a rewrite — then batch wins. Which case you are in changes turn by turn, so Merlin prices it turn by turn.',
        },
        children: [],
      },
      section('same-agent', 'Runtime · the workload', 'Same agent, two afternoons.', [
        prose('same-agent-prose', [
          paragraph('The provider keeps a read prompt prefix in cache for a limited time — the TTL of the cache write the host chose, minutes to hours depending on the write (the calculator rate details list each one). A later turn that re-reads the prefix pays the cache-read price; a turn that arrives after expiry pays full ordinary input, plus a fresh write. Batch has its own separate cache, and hits there are best-effort — batch never preserves live warmth. It wins or loses on cold tokens alone.'),
        ]),
        table('same-agent-table', 'One agent, four afternoons', ['Pattern', 'Cache on the next turn', 'Path', 'Why'], SCENARIO_ROWS),
        prose('same-agent-dynamic', [
          paragraph(`Watch one agent across a day. Morning: a fast repair loop, warm prefix, live. Afternoon: it launches long test suites; each suite outlives the TTL, the log comes back cold, and the measured pattern — sustained, and cheaper by more than the ${formatPercent(TIE_MARGIN, 0)} tie margin — moves that agent to batch on its own schedule. Evening: the loop shortens again and it returns live. One slow tool call does not move it; the pattern does. A freeze happens only at that agent's own turn boundary; siblings and async branches stay live.`),
        ]),
      ], 'Which upstream API serves the next call is not a property of the agent. It depends on how the agent behaved since its last turn.'),
      section('routing', 'The route', 'The agent sees one endpoint.', [
        { id: 'routing-figure', type: 'Diagram', props: { id: 'batch-routing' }, children: [] },
        {
          id: 'routing-steps',
          type: 'NumberedList',
          props: {
            label: 'How each agent is routed',
            items: [
              'Trap. Every call arrives at the same local endpoint. The agent never learns which upstream API served the call — format and timing match live either way.',
              `Bound, then price the agent. Auto leaves both upstream paths (live and batch) open; a declared per-agent policy can narrow them first. The core measures each agent separately — cache reads, writes, expiry, tool time against the TTL (see Same agent, above) — then prices that agent's own next call. The clearly cheaper path wins for that agent; a near-tie stays live.`,
              'Freeze one agent at its own turn boundary when waiting pays. Its VM goes to disk while the call waits; siblings and async branches stay live. A parent blocked in a synchronous delegation freezes with its child; an async parent does not. The reply puts the frozen agent back in the queue as a turn-job (see Queueing).',
            ],
          },
          children: [],
        },
        {
          id: 'routing-detail',
          type: 'Disclosure',
          props: { label: 'Signals and break-even, in detail', meta: 'signals · formula' },
          children: [
            table('routing-table', 'Route decision signals', ['Signal', 'Why it moves the route'], [
              ['Tool time vs TTL', 'The turn returns before the prefix expires: warm, live. It returns after: cold, batch. Often decisive.'],
              ['Context length', 'Input cost scales linearly; a longer prompt makes the batch discount larger in dollars.'],
              ['Cache warmth', 'A live cache hit can outweigh the batch discount for repeated prefixes.'],
              ['Deadline', 'Batch waits for size or time limits; a request with no slack stays live.'],
              ['Policy and limits', 'The VM can declare its route; provider quotas and batch windows bound what the core may choose.'],
              ['Cache TTL', 'A prefix that expires before the next turn is paid again as ordinary input, plus a rewrite.'],
            ]),
            prose('routing-detail-prose', [
              paragraph('Read the formula as a sentence. h is the share of input read from cache (live or batch), P_i the ordinary input price, P_r the cache-read price, P_o the output price, and O/I the output tokens per input token. Batch wins when live warmth h_live falls below the threshold the formula gives — which is why a long suite, by driving h_live down, moves the same agent to batch.'),
              paragraph(`Auto screens mean completion and host capacity before it shows a saving. It keeps Live on near ties (less than ${formatPercent(TIE_MARGIN, 0)} cheaper). The token-only break-even excludes writes, storage, fees, snapshot cycles and retries; those enter the price separately below.`),
              paragraph(`Worked example: at ${example.inputTokens.toLocaleString('en-US')} input tokens, ${example.outputTokens.toLocaleString('en-US')} output tokens, and a ${formatPercent(example.liveCache, 0)} live cache fraction, batch wins only when its cache fraction exceeds ${formatPercent(breakEvenBatchCache())}.`),
            ]),
            { id: 'routing-formula-code', type: 'CodeBlock', props: { code: BREAK_EVEN_CODE, language: 'text', surface: 'none' }, children: [] },
          ],
        },
      ], 'Behind the one endpoint, the core decides per agent: auto prices each permitted upstream path for that agent and takes the cheaper, unless the agent has declared its path.'),
      section('cost-results', 'Your workload', 'What deadline slack saves on your workload.', [
        prose('calculator-prose', [
          paragraph('Auto can beat both pure strategies — live-only and batch-only — because it picks per turn, not per workload. The table at the end of this section shows that per workload; the calculator lets you test your own.'),
          paragraph(`Live and batch price the same token differently. On ${DEFAULT_PROFILE.model}, batch ordinary input costs ${formatCoeff(PRICES.batch.input / PRICES.live.input)}× the live rate and batch output ${formatCoeff(PRICES.batch.output / PRICES.live.output)}× — yet a warm live cache read is priced far below cold batch input (${formatUsd(PRICES.live.cacheRead)} vs ${formatUsd(PRICES.batch.input)} per million). That gap is the whole decision above.`),
        ]),
        table('cost-rates-table', `Token rates (${DEFAULT_PROFILE.model})`, ['Per million tokens', 'Live', 'Batch'], RATE_ROWS),
        prose('calculator-experiment', [
          paragraph('Try the flip yourself. Pick any workload preset, switch the cache model to Forecast, then raise Tool time per turn past the cache TTL (the calculator rate details list each write TTL). TTL survival falls, the cache shares drop, and the chosen route moves — the long-test-suite row above, reproduced live. It is a modelled stress case: no measured trace step runs that long.'),
          paragraph('Pick a workload to estimate cost and host use per workflow run. The reference mix and the cost table use the same estimator. The estimates assume a steady arrival rate. They are not a quote or a completion guarantee.'),
        ]),
        { id: 'calculator-mount', type: 'Mount', props: { island: 'runtime-calculator' }, children: [] },
        {
          id: 'cost-assumptions',
          type: 'Disclosure',
          props: { label: 'How the numbers were modelled', meta: 'rates · caches · host bounds' },
          children: [
            table('cost-results-table', 'Cost per 1,000 jobs by reference workload', ['Workload', 'Measured pattern', 'Live only', 'Batch only*', 'Auto (expected)', 'Saving vs live'], COST_ROWS),
            prose('cost-method', [
              paragraph(`For ${taskCount} runs of ${DEFAULT_PROFILE.model}, Auto costs ${formatUsd(COST_TOTALS.automatic)} versus ${formatUsd(COST_TOTALS.liveOnly)} for Live only (${formatPercent(COST_TOTALS.savingVsLive)} less). All three columns are expected costs including expiry/retry effects where they apply. Batch only is not screened for queue or deadline limits and may be infeasible.`),
              paragraph(`Stress case — when warmth dies. If both repair steps read only ${formatPercent(COLD_REPAIR_SHARE, 0)} of tokens from live cache (down from ${formatPercent(repair.liveCache, 0)} measured), those same fixed routes save ${formatPercent(COLD_COMPARISON.savingVsLive)} versus the colder live-only baseline. This comparison deliberately keeps the original routes to isolate cache loss; Auto would do better by moving those turns to batch, as in Same agent, above.`),
              paragraph(`Host bounds. RAM over time falls from ${formatNumber(ESTIMATE.liveRamHoursPer1000, 2)} to ${formatNumber(ESTIMATE.autoRamHoursPer1000, 2)} GiB·h per 1,000 runs. A typical Batch request waits ${formatNumber(PUBLISHED_BATCH.typicalWaitSeconds / 60, 0)} minutes in the model. Batch expiry is ${formatNumber((PUBLISHED_BATCH.expirySeconds ?? 0) / 3600, 0)} hours on this endpoint. VM sizing excludes the host OS, file cache and private file changes. Frozen-disk sizing is modelled on snapshot size; private written blocks are measured per backend before they enter the numbers.`),
              paragraph('External environments declared in a profile are the owner’s systems, driven by lifecycle hooks: their cost and RAM never enter this estimate (see Lifecycle hooks).'),
              { kind: 'p', runs: ['The workload steps are templates. Their tokens and tool time spread across model turns, but every frozen request incurs a full provider wait and snapshot cycle. The turn counts and new-token shares are planning assumptions informed by ', linkRun('https://arxiv.org/html/2606.30560v1', 'TraceLab'), '.'] },
            ]),
            prose('provider-scope', [
              paragraph(`The catalog snapshot is dated ${CATALOG_DATE}. Open the calculator’s rate details to see the exact endpoint, supported modes, rate bands, cache rules and vendor sources. A completion target is not a hard expiry. Where expiry billing is not established, the calculator exposes the assumption.`),
            ]),
          ],
        },
        prose('cost-model-next', [
          { kind: 'p', runs: ['Thousands of frozen agents still need somewhere to wait. ', linkRun('/runtime/queueing/', 'Queueing'), ' shows the slots, the pull, and the disk they cost.'] },
        ]),
      ]),


    ],
  },
});

export default runtimeRouting;

