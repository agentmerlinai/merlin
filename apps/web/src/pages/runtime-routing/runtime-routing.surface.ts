import { BREAK_EVEN, PRICES, breakEvenBatchCache } from '../../data/batch-simulation';
import { TIE_MARGIN, formatCoeff, formatPercent } from '../../data/batch-workloads';
import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import { callout, paragraph, prose, section, table } from '../runtime-helpers';

/* Routing: the per-agent route choice, owned here alone: the
   cache exception is stated once, in this callout, and the break-even
   formula lives in its disclosure. */

const example = BREAK_EVEN.example;

const BREAK_EVEN_CODE = `C_live  = (1 - h_live) × P_i + h_live × P_r + (O/I) × P_o
C_batch = ${formatCoeff(PRICES.batch.input / PRICES.live.input)} × ((1 - h_batch) × P_i + h_batch × P_r) + (O/I) × ${formatCoeff(PRICES.batch.output / PRICES.live.output)} × P_o

Batch is cheaper when:
h_live < ${formatCoeff(BREAK_EVEN.intercept)} + ${formatCoeff(BREAK_EVEN.batchCache)} × h_batch + ${formatCoeff(BREAK_EVEN.output)} × O/I`;

export const runtimeRouting = defineNestedSurface({
  id: 'runtime-routing',
  primaryAction: '/runtime/cost-model/',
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
          eyebrow: 'Runtime · routing',
          title: 'Trap it. Price it. Freeze only when waiting pays.',
          lead: 'The route is chosen per agent, per call — never per workload. One agent’s cold traffic never moves another agent off its road.',
        },
        children: [],
      },
      section('routing', 'The route', 'The agent sees one endpoint.', [
        { id: 'routing-figure', type: 'Diagram', props: { id: 'batch-routing' }, children: [] },
        {
          id: 'routing-steps',
          type: 'NumberedList',
          props: {
            label: 'How each agent is routed',
            items: [
              'Trap. Every call arrives at the same local endpoint. The agent never learns which road ran — format and timing match live either way.',
              'Bound, then price the agent. Auto leaves both roads open; a declared per-agent policy can narrow them first. The core measures each agent separately — cache reads, writes, expiry, tool time — then prices that agent’s own next call. The clearly cheaper road wins for that agent; a near-tie stays live.',
              'Freeze one agent at its own turn boundary when waiting pays. Its VM goes to disk while the call waits; siblings and async branches stay live. A parent blocked in a synchronous delegation freezes with its child; an async parent does not. The reply puts the frozen agent back in the queue as a turn-job (see Queueing).',
            ],
          },
          children: [],
        },
        callout('routing-callout', 'The cache is the main exception.', [
          paragraph('Waiting is cheaper per token, but a warm cache can beat the discount: a prompt the model has just read may cost less live than a cold prompt costs waiting. That is why auto re-prices each agent instead of sending a workload wholesale to batch — and why it keeps re-measuring that agent as its cache warmth drifts. An agent whose members keep running long test suites loses warmth to TTL expiry and cold log tokens; sustained for that agent, that pattern moves it to batch on its own schedule.'),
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
              paragraph(`Auto screens mean completion and host capacity before it shows a saving. It keeps Live on near ties (less than ${formatPercent(TIE_MARGIN, 0)} cheaper). The token-only break-even excludes writes, storage, fees, snapshot cycles and retries; those enter the price separately in the Cost model.`),
              paragraph(`Worked example: at ${example.inputTokens.toLocaleString('en-US')} input tokens, ${example.outputTokens.toLocaleString('en-US')} output tokens, and a ${formatPercent(example.liveCache, 0)} live cache fraction, batch wins only when its cache fraction exceeds ${formatPercent(breakEvenBatchCache())}.`),
            ]),
            { id: 'routing-formula-code', type: 'CodeBlock', props: { code: BREAK_EVEN_CODE, language: 'text', surface: 'none' }, children: [] },
          ],
        },
        prose('routing-next', [
          { kind: 'p', runs: ['What does waiting actually save on your workload? ', linkRun('/runtime/cost-model/', 'Cost model'), ' prices it end to end, with every assumption open.'] },
        ]),
      ], 'Behind the one endpoint, the core decides per agent: auto prices each permitted road for that agent and takes the cheaper, unless the agent has declared its road.'),
    ],
  },
});

export default runtimeRouting;
