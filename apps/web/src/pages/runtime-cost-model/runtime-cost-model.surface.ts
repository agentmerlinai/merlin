import { linkRun } from '../../surfaces/inline';
import { defineNestedSurface } from '@merlin/surface/source';
import {
  COLD_COMPARISON,
  COLD_REPAIR_SHARE,
  COST_TOTALS,
  PRICES,
  PUBLISHED_BATCH,
  PUBLISHED_MIX,
  PUBLISHED_RUNS,
  WORKLOAD_RESULTS,
} from '../../data/batch-simulation.ts';
import { CATALOG_DATE, DEFAULT_PROFILE } from '../../data/batch-catalog';
import { formatNumber, formatPercent, formatUsd } from '../../data/batch-workloads';
import { paragraph, prose, section, table } from '../runtime-helpers';

/* Decision 6: the cost model. The calculator is one island with one state;
   it lives here whole. Method and rates sit in a disclosure so the page
   argument stays at decision level and the dated numbers stay auditable. */

const ESTIMATE = PUBLISHED_MIX;
const taskCount = PUBLISHED_RUNS.toLocaleString('en-US');

const COST_ROWS = WORKLOAD_RESULTS.map((row) => [
  row.label,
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

export const runtimeCostModel = defineNestedSurface({
  id: 'runtime-cost-model',
  primaryAction: '/runtime/tooling/',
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
          eyebrow: 'Runtime · cost model',
          title: 'Price waiting on your workload.',
          lead: 'Decision: the route choice is priced from measured signals, not defaults. This page exposes the pricing — the estimator, its dated rates, and every assumption it makes.',
        },
        children: [],
      },
      section('cost-results', 'Your workload', 'What waiting saves on your workload.', [
        prose('calculator-prose', [
          paragraph('Pick a workload to estimate cost and host use per workflow run. The reference mix and the table below use the same estimator. The estimates assume a steady arrival rate. They are not a quote or a completion guarantee.'),
        ]),
        { id: 'calculator-mount', type: 'Mount', props: { island: 'runtime-calculator' }, children: [] },
        {
          id: 'cost-assumptions',
          type: 'Disclosure',
          props: { label: 'How the numbers were modelled', meta: 'rates · caches · host bounds' },
          children: [
            table('cost-results-table', 'Cost per 1,000 jobs by reference workload', ['Workload', 'Live only', 'Batch only*', 'Auto (expected)', 'Saving vs live'], COST_ROWS),
            prose('cost-method', [
              paragraph(`For ${taskCount} runs of ${DEFAULT_PROFILE.model}, Auto costs ${formatUsd(COST_TOTALS.automatic)} versus ${formatUsd(COST_TOTALS.liveOnly)} for Live only (${formatPercent(COST_TOTALS.savingVsLive)} less). All three columns are expected costs including expiry/retry effects where they apply. Batch only is not screened for queue or deadline limits and may be infeasible.`),
              paragraph(`If both repair steps read only ${formatPercent(COLD_REPAIR_SHARE, 0)} of tokens from Live cache, those same routes save ${formatPercent(COLD_COMPARISON.savingVsLive)} versus the colder Live-only baseline. This comparison keeps the original routes rather than letting Auto adapt.`),
              { kind: 'p', runs: ['The workload steps are templates. Their tokens and tool time spread across model turns, but every frozen request incurs a full provider wait and snapshot cycle. The turn counts and new-token shares are planning assumptions informed by ', linkRun('https://arxiv.org/html/2606.30560v1', 'TraceLab'), '.'] },
              paragraph(`RAM over time falls from ${formatNumber(ESTIMATE.liveRamHoursPer1000, 2)} to ${formatNumber(ESTIMATE.autoRamHoursPer1000, 2)} GiB·h per 1,000 runs. A typical Batch request waits ${formatNumber(PUBLISHED_BATCH.typicalWaitSeconds / 60, 0)} minutes in the model. Batch expiry is ${formatNumber((PUBLISHED_BATCH.expirySeconds ?? 0) / 3600, 0)} hours on this endpoint. VM sizing excludes the host OS, file cache and private file changes. Frozen-disk sizing is modelled on snapshot size; private written blocks are measured per backend before they enter the numbers. External environments declared in a profile are the owner’s systems, driven by lifecycle hooks: their cost and RAM never enter this estimate (see Lifecycle hooks).`),
            ]),
            table('cost-rates-table', `Token rates (${DEFAULT_PROFILE.model})`, ['Per million tokens', 'Live', 'Batch'], RATE_ROWS),
            prose('provider-scope', [
              paragraph(`The catalog snapshot is dated ${CATALOG_DATE}. Open the calculator’s rate details to see the exact endpoint, supported modes, rate bands, cache rules and vendor sources. A completion target is not a hard expiry. Where expiry billing is not established, the calculator exposes the assumption.`),
            ]),
          ],
        },
        prose('cost-model-next', [
          { kind: 'p', runs: ['How the host keeps this state, and how any harness reaches it, is the last decision: ', linkRun('/runtime/tooling/', 'Tooling'), '.'] },
        ]),
      ]),
    ],
  },
});

export default runtimeCostModel;
