import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import type { NestedElement } from '@merlin/surface/source';
import { defineNestedSurface } from '@merlin/surface/source';
import {
  COLD_COMPARISON, COLD_REPAIR_SHARE, COST_TOTALS, PRICES, PUBLISHED_BATCH, PUBLISHED_MIX, PUBLISHED_RUNS, WORKLOAD_RESULTS,
} from '../../data/batch-simulation';
import { CATALOG_DATE, DEFAULT_PROFILE, profileById } from '../../data/batch-catalog';
import { STEPS, formatNumber, formatPercent, formatUsd } from '../../data/batch-workloads';
import { GAP_WINDOW, WIRE_TURN_BAND_EDGES } from '../../data/wire-router';
import { DEFAULT_WARMING_CONFIG as warming } from '../../data/wire-warming';
import calibration from '../../data/oxford-results/calibration.json';
import diagnosis from '../../data/oxford-results/diagnosis.json';
import { dateRun, formatTimeText, linkRun, timeRun, timeSeriesRuns } from '../../surfaces/inline';
import { callout, math, paragraph, prose, section, table, type TableRows } from '../runtime-helpers';
import { RUNTIME_ROUTING_SECTIONS } from '../runtime-meta';
import {
  ablations, approxCase, approxSample, benchmark, devSample, longestWait, pilot, reference, required, results, risks, worstRisk, worstSlice,
} from './wire-gap-benchmarks';

const chapter = (id: string, title: string, children: NestedElement[]) => {
  const meta = required(RUNTIME_ROUTING_SECTIONS.find(item => item.id === id), id);
  return section(id, meta.label, title, children);
};
const disclosure = (id: string, label: string, children: NestedElement[]): NestedElement => ({
  id, type: 'Disclosure', props: { label }, children,
});
const inspect = (key: string, text: string): NonNullable<SurfaceComponentProps['Diagram']['details']>[number] => ({
  key, nodes: [key], blocks: [paragraph(text)],
});
const { horizon } = benchmark.policy.planning;
const { byStartGap, oxford, live1h } = diagnosis.anthropic;
const expiryBand = byStartGap['5m–<1h user'].turns + byStartGap['5m–<1h tool'].turns;
const strict = diagnosis.macro;
const details = [
  inspect('wire', 'The model stays fixed. Each option pairs a route with a cache lifetime. Some Live options buy a longer lifetime for a stable prefix and a shorter one for the rest.'),
  inspect('feat', 'Estimate output size and duration from up to 32 completed responses in the session. Use the current request and its own conversation branch to predict the next pause and input change.'),
  inspect('pools', 'Copy the cache for each quote. Check prefix identity and expiry when execution starts, after the queue wait. A surviving prefix can be a partial hit. Price the rest as writes or ordinary input.'),
  inspect('path', `Each option repeats itself for up to ${horizon} future steps on its own cache copy and clock, with fixed output and duration estimates. Use the Live default if the budget disallows the next wait.`),
  inspect('gate', 'Compare estimated provider costs. If scores tie, prefer the shorter queue wait. The optional pool-switch charge and margin default to zero, are never billed, and affect selection only.'),
  inspect('stay', 'Keeping the pool does not require keeping the write lifetime. Apply only the current choice. Recalculate when the next request arrives.'),
  inspect('move', 'A move cannot transfer a cached prefix to another pool. Earlier entries can still serve a later return if the prefix stayed intact and the entry has not expired.'),
];

const count = (n: number) => n.toLocaleString('en-US');
const decimal = (n: number, digits = 2) => n.toFixed(n !== 0 && Math.abs(n) < 0.01 ? Math.max(digits, 4) : digits);
const pct = (n: number) => `${decimal(n)}%`;
const usd = (n: number | undefined) => required(n, 'bill').toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const hours = (n: number) => `${decimal(n)} h`;
const duration = (seconds: number) => formatTimeText({ kind: 'duration', seconds });
const identity = ({ model, wait }: { model: string; wait: number }) => `${model} · ${duration(wait)}`;
const gap = ({ deficitPp, deficit95 }: typeof worstSlice.test) =>
  `${decimal(deficitPp)} [${deficit95.map(n => decimal(n)).join(', ')}]`;
const savings = (r: typeof results[number] | typeof worstSlice) => `${pct(r.all.oxford.savingPct)} / ${pct(r.test.oxford.savingPct)}`;
const { all, test } = required(results[0], 'session counts');
const ties = results.filter(r => r.test.deficitPp === 0).length;
const macroRows = results.map(r => [identity(r), savings(r), r.test.winners, pct(r.test.best.savingPct), gap(r.test), hours(r.test.oxford.wallHours)]);
const pooledRows = results.map(({ pooled: r }) => [
  identity(r), usd(r.test.live.usd), usd(r.test.oxford.usd), pct(r.test.oxford.savingPct),
  `${r.test.winners} · ${usd(r.test.best.usd)}`, gap(r.test),
]);
const sliceRows = results.flatMap(cell => cell.slices.map(r => [
  `${identity(r)} · ${r.label}`, savings(r), `${r.test.winners} · ${pct(r.test.best.savingPct)}`, gap(r.test),
  formatPercent(r.test.oxford.hitRate, 2), `${hours(r.test.live.wallHours)} / ${hours(r.test.oxford.wallHours)}`,
]));
const fixedRows = results.flatMap(r => r.test.fixed.map(f => [
  identity(r), f.label, pct(f.savingPct), formatPercent(f.hitRate, 2), hours(f.wallHours),
]));
const queues = Object.values(benchmark.queues);
const providers = Object.keys(benchmark.fixed).map(profileById);
const waitRows = providers.map(profile => {
  const routes = profile.tiers.filter(t => t.id.startsWith('background') || t.id === 'flex');
  const cache = required(profile.tiers.find(t => t.id === 'live'), profile.id).cache;
  const name = profile.model.startsWith(profile.provider) ? profile.model : `${profile.provider} · ${profile.model}`;
  return [name, count(cache.minTokens), duration(required(cache.writes[0], profile.id).ttlSeconds),
    routes.map(t => `${t.id === 'flex' ? t.label : 'Background'}: ${duration(t.typicalWaitSeconds)}`).join(' · ') || 'None'];
});
const calibrationRows = ['fi16', 'pi-local'] as const;
const calibrationMetrics = calibrationRows.flatMap(source => {
  const { exit, expiry } = calibration[source];
  return [exit, ...expiry].map((m, i) => [source === 'fi16' ? 'FI16' : 'Local Pi',
    i ? `Gap ≥ ${count(required(calibration.lifetimesSec[i - 1], source))} s` : 'Exit', count(m.n), formatPercent(m.predicted, 4),
    formatPercent(m.actual, 4), m.brier.toFixed(6)]);
});
const calibrationLabel = (source: string) => source === 'fi16' ? 'FI16' : 'Local Pi';
const tailRows = calibrationRows.map(source => {
  const { n, empiricalBrier, exponentialBrier } = calibration[source].tail.test;
  return [calibrationLabel(source), count(n), empiricalBrier.toFixed(5), exponentialBrier.toFixed(5)];
});
const devCase = required(ablations[0], 'development baseline');
const grid = (paths: number) => `${paths} × ${paths}`;
const devRows = ablations.map(({ label, policy, deficitPp, deltaPp }) => [
  label, String(policy.planning.horizon), grid(policy.planning.paths),
  `${policy.kappa} / ${formatPercent(policy.margin, 0)}`, decimal(deficitPp, 4), decimal(deltaPp, 4),
]);
const referenceRows = reference.map(({ label, policy, deficitPp, disagreementPct, us }) => [
  label, String(policy.planning.horizon), grid(policy.planning.paths),
  decimal(deficitPp, 4), `${decimal(disagreementPct, 4)}%`, decimal(us, 1),
]);
const refByVariant = (variant: string) => required(reference.find(r => r.variant === variant), variant);
const [refBase, refDense, refFull] = ['baseline', 'dense', 'reference'].map(refByVariant);
const riskRows = risks.map(r => [identity(r), r.label, pct(r.arms.oxford.savingPct), r.winner, decimal(r.deficitPp), pct(r.disagreementPct)]);
const warmRows = results.map(r => [identity(r), `${decimal(r.netAllPp)} / ${decimal(r.netPp)}`,
  count(r.warm.warmPings), usd(r.warm.warmCostUsd), usd(r.pooled.netUsd), gap(r.warm)]);
const warmSliceRows = results.flatMap(r => r.slices.filter(s => s.warmAll.warmPings).map(s => [
  `${identity(r)} · ${s.label}`, pct(s.test.oxford.savingPct), pct(s.warm.oxford.savingPct), decimal(s.netPp),
  count(s.warm.warmPings), usd(s.warm.warmCostUsd),
]));

const repair = required(STEPS.find(s => s.id === 'repair-tests'), 'repair-tests');
const ESTIMATE = PUBLISHED_MIX;
const taskCount = count(PUBLISHED_RUNS);
const COST_ROWS = WORKLOAD_RESULTS.map((row) => {
  const steps = STEPS.filter((step) => step.workload === row.id);
  const tool = `${Math.min(...steps.map((s) => s.toolSeconds))}–${Math.max(...steps.map((s) => s.toolSeconds))}s`;
  const cache = `${formatPercent(Math.min(...steps.map((s) => s.liveCache)), 0)}–${formatPercent(Math.max(...steps.map((s) => s.liveCache)), 0)}`;
  return [row.label, `tool ${tool} · live cache ${cache}`, formatUsd(row.liveOnly), formatUsd(row.batchOnly), formatUsd(row.automatic), formatPercent(row.savingVsLive)];
});
const RATE_ROWS: TableRows = [
  ['Ordinary input', formatUsd(PRICES.live.input), formatUsd(PRICES.batch.input)],
  ['Cache read', formatUsd(PRICES.live.cacheRead), formatUsd(PRICES.batch.cacheRead)],
  ['Short cache write', formatUsd(PRICES.live.cacheWrite), formatUsd(PRICES.batch.cacheWrite)],
  ['Output', formatUsd(PRICES.live.output), formatUsd(PRICES.batch.output)],
];

export const runtimeRouting = defineNestedSurface({
  id: 'runtime-routing', primaryAction: '/runtime/queueing/', frame: 'document',
  root: {
    id: 'page', type: 'PageFrame', props: {}, children: [
      {
        id: 'top', type: 'PageHeader', children: [], props: {
          id: 'top', level: 1, spacing: 'hero', eyebrow: 'Runtime · automatic routing policy 01',
          title: 'Oxford: what does it cost to wait?',
          lead: 'A cheaper API route can cost more if the cache expires in the queue. Oxford keeps the model fixed and chooses a route and cache write lifetime for each request. It minimizes estimated provider spend, not elapsed time.',
        },
      },
      chapter('calculator', 'Replay one conversation.', [
        prose('calculator-mount-intro', [
          paragraph('The starting example has the lower median turn count, not the largest saving. Change a wait or write assumption and compare the bill with Live and the best fixed option. The calculator pools both datasets for its forecasts. The benchmark below keeps the target dataset out.'),
        ]),
        { id: 'calculator-mount', type: 'Mount', props: { island: 'runtime-calculator' }, children: [] },
      ]),
      chapter('same-agent', 'A discount can disappear before execution starts.', [
        prose('queue-logic', [
          paragraph('A cache read requires a matching prefix in the right pool. The provider must start the request before that entry expires. A longer write can survive a queue that defeats the default write, but it costs more up front.'),
          { kind: 'p', runs: ['Only the Batch wait changes between scenarios: ', ...timeSeriesRuns(queues), '. Other routes keep their catalog waits. These are fixed planning inputs, not service guarantees. We assume successful requests, separate pools for each route and no reuse across conversation branches.'] },
        ]),
        table('queue-model', 'Cache and queue assumptions by model', ['Model', 'Minimum tokens', 'Default cache life', 'Other deferred waits'], waitRows),
        callout('time-trade', 'Check wall time before choosing a route.', [
          paragraph(`At ${identity(longestWait)}, the held-out mean saving was ${pct(longestWait.test.oxford.savingPct)} against Live. Mean session time rose from ${hours(longestWait.test.live.wallHours)} to ${hours(longestWait.test.oxford.wallHours)}. The optional session budget limits cumulative frozen waits, not total time. These benchmarks use no cap.`),
        ], 'warning'),
      ]),
      chapter('routing', 'Price the next request and the cache it leaves.', [
        { id: 'routing-figure', type: 'Diagram', props: { id: 'batch-routing', details }, children: [] },
        prose('forecast', [
          paragraph(`Oxford prices the current request on a separate cache copy for each eligible option. It then repeats that option for up to ${horizon} forecast requests. By default (paths = 1) each step takes the pause at quantile 0.5 and the request change at quantile 0.5 for the preceding simulated trigger. Each option sees the same steps per path but has its own cloned cache and clock.`),
          paragraph(`Non-default planning can set horizon and paths from 1 to 64. Paths form a paths × paths grid of strata, each with weight 1/paths², crossing pause and request-change ranks. follow: 'greedy' re-quotes every allowed option at each simulated step instead of repeating the quoted option. tail:true rescales the weight of the last step only. progress:false holds the initial pause law and exit trigger fixed; branch age and simulated requests still advance.`),
          paragraph('The forecast updates the user or tool trigger, input growth, prefix coverage and expiry. The model includes edits and compactions, but the default single median path can miss them and long pauses entirely.'),
        ]),
        math('finite-score', String.raw`Q_i = C_{i,0} + \sum_{r=1}^{${horizon}} C_{i,r}\prod_{k=0}^{r-1}(1-h_k)`, 'Default score in provider dollars'),
        prose('score-reading', [
          paragraph(`C is the estimated bill for one request. The product is the chance of reaching turn r: each h is the probability that the branch ends after that step. No costs beyond the ${horizon}-step horizon enter the score. The lowest score wins; earlier completion breaks a tie. Only the current choice runs.`),
          paragraph('When a response completes, replay charges the recorded output instead of the estimate. The next request gets a new decision. The optional switch penalty and margin affect selection only and are off by default.'),
        ]),
      ]),
      chapter('cost-results', `Oxford matched the best fixed cost in ${ties} of ${results.length} test averages.`, [
        prose('benchmark-scope', [
          { kind: 'p', runs: ['These are simulated provider bills at ', dateRun(benchmark.defaults.pricingDate), ` list prices, not vendor invoices. We replayed ${count(all.turns)} requests in ${count(all.sessions)} sessions. A session hash assigns 80% to training and 20% to test. The test set contains ${count(test.turns)} requests in ${count(test.sessions)} sessions. “All” includes both sets.`] },
          paragraph('FreeInference-16w (FI16) contributes Claude Code, Codex and Pi. A local Pi installation contributes the fourth slice. For each dataset, the gap model and request forecast use all sessions and harnesses from the other dataset only. This is leave-one-dataset-out replay, not proof of generalization.'),
          paragraph('Savings equal one minus the policy bill divided by the Live default bill. Negative savings mean higher cost. Each mean gives the four slice percentages equal weight. We choose one fixed route and write policy for that mean, not a different winner for each conversation. The gap is fixed savings minus Oxford savings in percentage points (pp). Positive gaps are losses.'),
        ]),
        table('lodo-mean-table', 'Equal-weight results against Live default. Fixed results, gap and time use test sessions.',
          ['Model · Batch wait', 'Oxford all / test', 'Best fixed', 'Fixed saving', 'Gap pp [95% interval]', 'Mean time'], macroRows),
        callout('slice-loss', 'A small mean gap hides a larger loss.', [
          paragraph(`${identity(worstSlice)}, ${worstSlice.label}: Oxford cost ${usd(worstSlice.test.oxford.usd)} on test, versus ${usd(worstSlice.test.best.usd)} for fixed ${worstSlice.test.winners}. The gap was ${gap(worstSlice.test)} pp. The fixed policy read ${formatPercent(worstSlice.test.best.hitRate, 2)} of input from cache versus ${formatPercent(worstSlice.test.oxford.hitRate, 2)} for Oxford. The one-point target applies to model and queue means, not every slice.`),
          paragraph(`On FI16 Pi at the 3-hour Anthropic queue, only ${count(expiryBand)} of ${count(oxford.turns)} test requests started between five minutes and one hour after the previous Live start. The median-path forecast missed that risk. Across the slice, Live 1h cut write costs by ${usd(oxford.writeUsd - live1h.writeUsd)} versus Oxford, more than the increase in read and output costs.`),
        ], 'warning'),
        prose('intervals', [
          paragraph(`The 95% percentile intervals use ${count(benchmark.bootstrap.draws)} paired bootstrap draws. Each draw resamples whole sessions within slices, keeps the priors fixed and selects the best fixed policy again. Related sessions can cross the split. These are not family-level intervals and do not measure uncertainty about provider behavior or prefix identity.`),
          paragraph('Wall time runs from the first submission to the last real response. Branches start at their recorded times. Each later request follows the preceding response on its branch by the recorded idle gap, with overlaps set to zero. Completed responses enter history before simultaneous submissions. Queue time ages the cache even while the VM is frozen.'),
        ]),
        disclosure('lodo-full-disclosure', 'Pooled bills, all traffic slices and fixed alternatives', [
          prose('pooled-explanation', [paragraph('Pooled savings divide total bills, so high-spend slices count more. The best pooled option can differ from the best mean option. All comparisons use the same queue assumptions and eligibility rules.')]),
          table('pooled', 'Pooled test bills and savings', ['Model · Batch wait', 'Live', 'Oxford', 'Saving', 'Best fixed · bill', 'Gap pp [95% interval]'], pooledRows),
          table('lodo-slice-table', 'Slice results. Hit share is the fraction of real input tokens read from cache. Only Oxford savings show both splits.',
            ['Model · wait · slice', 'Oxford all / test', 'Best fixed · test', 'Gap pp [95% interval]', 'Hit share', 'Live / Oxford time'], sliceRows),
          table('fixed', 'Every eligible fixed policy, test means. Mixed writes list the static prefix first and the tail second.',
            ['Model · Batch wait', 'Route and lifetime', 'Saving', 'Hit share', 'Mean time'], fixedRows),
        ]),
      ]),
      chapter('gap-model', 'How often does a branch stop or pause?', [
        prose('gap-features', [
          paragraph(`The first pause uses the trigger alone. Later predictions use the trigger, last pause and the median of up to ${GAP_WINDOW} pauses before the last pause (cadence). Sparse groups borrow observations from broader groups. Exit probability uses the actual branch age in turns, 0-based, with bands at turns ${WIRE_TURN_BAND_EDGES.join(', ')}. Age does not stop when the pause window fills.`),
          paragraph('For a continuing branch, a pause equal to the remaining lifetime already misses. The distribution keeps exact boundary values, including zero, spreads other observations within each interval and represents gaps beyond one week by their pooled mean. Expiry measures time only. A pause shorter than the remaining life is not a cache read: the prefix must also match.'),
          paragraph('On held-out sessions the model overpredicts exits on FI16 and underpredicts them on local Pi. Brier scores measure mean squared probability error; lower is better. The table reports this model only.'),
        ]),
        table('calibration', 'Test exit (all test pauses) and expiry (Gap ≥ t, conditional on a continuing branch).',
          ['Target', 'Event', 'Count', 'Predicted', 'Observed', 'Brier score'], calibrationMetrics),
        disclosure('long-gaps', 'How much evidence supports long pauses?', [
          prose('tail-caveat', [paragraph(`Only pauses of at least ${duration(calibration.tail.conditionalAtSec)} enter this check. We compare conditional expiry predictions at ${calibration.tail.probeHours.length} later times. The exponential fit is the pooled maximum-likelihood fit on excess over 12 hours, averaged over probes and pauses. Neither tail estimate has much test data.`)]),
          table('tail-check', 'Average conditional Brier score on test pauses', ['Target', 'Pauses', 'Empirical', 'Exponential fit'], tailRows),
        ]),
      ]),
      chapter('sensitivity', 'Prefix evidence can reverse the result.', [
        prose('evidence', [
          paragraph('FI16 records common prefixes in blocks of 16 tokens. Replay scales those counts to the previous input size. For an append matching every prior whole block, it credits the full prior input, including up to 15 unobserved tokens. Strict blocks omit that remainder. Losing even a few tokens can put a cache breakpoint out of reach.'),
          paragraph('Local Pi supplies an adjacent-prefix estimate, not verified message identity. Replay resets it on shrinkage or compaction. Adjacent evidence can miss a prefix that returns after an edit. No prompt text was used to verify these matches.'),
          paragraph(`The assumption sample covers ${count(pilot.turns)} test turns in ${count(pilot.sessions)} whole sessions. Gap and request forecasts for the assumption sample and the development checks use training sessions from the opposite dataset only. Each non-baseline assumption reprices Oxford and the fixed options together. These checks are not a second full benchmark.`),
        ]),
        callout('pilot-loss', 'The strict-block assumption sample missed the target.', [
          paragraph(`${identity(worstRisk)}: under ${worstRisk.label}, Oxford’s savings against Live were ${pct(worstRisk.arms.oxford.savingPct)}. Fixed ${worstRisk.winner} beat it by ${decimal(worstRisk.deficitPp)} pp. The action sequence did not change: the forecast still assumed full appends, while replay credited only observed blocks. Verify actual cache hits before using these estimates.`),
          paragraph(`The full-test OpenAI 3-hour mean (equal weight over the four slices) with strict blocks and the same opposite-dataset priors showed the same risk. Mean read share fell from ${pct(strict.baseReadPct)} to ${pct(strict.strictReadPct)}. Against strict Live, Oxford saved ${pct(strict.strictSavingPct)} and mixed Live saved ${pct(strict.strictMixedSavingPct)}. This measures missing evidence, not observed vendor misses.`),
        ], 'warning'),
        disclosure('pilot-comparison', 'Pool sharing, prefix matching, write renewal and implicit retention', [
          prose('pilot-key', [
            paragraph('Baseline isolates routes (current defaults). Catalog allows the catalog’s shared pools. By default an OpenAI suffix write renews the covered prefix; suffixOnly limits renewal to the earlier dependency expiry. By default a long read extends life only to the short retention floor; the full-refresh variant restarts the 12-hour timer.'),
            paragraph('Gemini uses an assumed sliding lifetime, not a guaranteed lease. Implicit fixed expiry gives no refresh on read and caps expiry at the earlier dependency; implicit refresh refreshes expiry on use. Gap pp is the strongest fixed saving minus the Oxford saving (equal-weight means). Changed is the share of decisions whose candidate key differs from the baseline at the same submission ordinal.'),
          ]),
          table('risk-matrix', 'Assumption-sample test means, repriced for each assumption', ['Model · Batch wait', 'Assumption', 'Oxford saving', 'Best fixed', 'Gap pp', 'Changed'], riskRows),
        ]),
        disclosure('development', 'Why four steps? Planning options and development checks', [
          prose('development-scope', [
            paragraph(`Settings were selected on ${count(devSample.turns)} training turns in ${count(devSample.sessions)} sessions. The table shows ${identity(devCase)}. It is the only macro cell where the default trailed a fixed policy, by ${decimal(devCase.deficitPp, 4)} pp; the other macro cells are 0 pp. Two paths tie the default exactly (0 pp cost change, 0% changed). Denser paths and horizons 3, 6 and 8 move cost by only 0.003–0.006 pp; tail:true moves it by 0.0133 pp. All variants change under 0.06% of decisions.`),
            paragraph('Steps is the planning horizon. Grid is paths × paths, crossing pause and request-change ranks. κ/margin are unbilled decision settings and are 0 except in the labelled non-default rows. Gap pp is the strongest fixed saving minus the Oxford saving. Cost change pp is 100 × (variant Oxford bill − baseline Oxford bill) ÷ baseline Live bill, averaged over slices; positive means more expensive. progress:false holds the pause law and exit trigger fixed while age and simulated requests advance. tail:true rescales only the last step weight.'),
          ]),
          table('dev-ablation', 'Development training-sample means at the largest baseline-deficit cell', ['Setting', 'Steps', 'Grid', 'κ/margin', 'Gap pp', 'Cost change pp'], devRows),
          prose('reference-scope', [
            paragraph(`The approximation check uses ${count(approxSample.turns)} test turns at ${identity(approxCase)}. Gap is ${decimal(refBase.deficitPp, 4)} pp for the 4-step × 1×1 default, ${decimal(refDense.deficitPp, 4)} pp for the 4-step × 4×4 grid and ${decimal(refFull.deficitPp, 4)} pp for the 16-step × 4×4 reference, at ${decimal(refBase.us, 1)}, ${decimal(refDense.us, 1)} and ${decimal(refFull.us, 1)} µs per decision. Replay time includes action logging, not browser latency.`),
          ]),
          table('reference', `${identity(approxCase)} approximation sample (${count(approxSample.turns)} turns).`,
            ['Setting', 'Steps', 'Grid', 'Gap pp', 'Changed', 'µs per decision'], referenceRows),
          prose('provenance', [paragraph('The publication reads `b4.json` (default Oxford) and `b5.json` (Oxford Warm, the --warm run) in `apps/web/src/data/oxford-results/`. They include split results, source and fold hashes, rates date and configuration from `scripts/oxford-benchmark.ts`. Diagnosis, calibration and assumption checks use `scripts/diagnose-oxford.ts`, `scripts/calibrate-wire-model.ts` and `scripts/routing-experiments.ts`; development and approximation tables are `development.json`, `sensitivity.json` and `approximation.json` from the same experiments.'),]),
        ]),
      ]),
      chapter('cache-warming', 'Does a paid refresh pay for itself?', [
        prose('warming', [
          paragraph('Default Oxford sends no extra requests. Oxford Warm can refresh a fully readable Anthropic Live prefix. Given silence so far, it estimates the chance of reuse between the original expiry and the extended expiry. The denominator counts ended branches as silence, so exit mass cannot be read as reuse.'),
          { kind: 'p', runs: [`The estimate assumes the same prompt returns on Live. A ping must save at least ${usd(warming.minExpectedSavingsUsd)} after its own cost. The idle cap is `, timeRun(warming.maxIdleWarmAgeSec), '. A real arrival wins a timer tie. If the ping has started, that branch waits for it to finish. Every fired ping counts, even after the last real request.'] },
          paragraph('Positive net values mean Warm cost less than default Oxford, including ping charges. The interval compares Warm with the best fixed policy, not with unwarmed Oxford. Gains here are specific to the traffic and queue where pings fired.'),
        ]),
        table('warming-lodo-table', 'Oxford Warm versus default Oxford. Net pp equal-weight; Net saved pooled test difference; pings test totals.',
          ['Model · Batch wait', 'Net pp all / test', 'Pings', 'Ping cost', 'Net saved', 'Fixed gap pp [95% interval]'], warmRows),
        disclosure('warm-details', 'Slices with paid refreshes', [
          table('warm-slices', 'Test savings after ping costs', ['Model · wait · slice', 'Default', 'Warm', 'Net pp', 'Pings', 'Ping cost'], warmSliceRows),
        ]),
      ]),
      chapter('fleet', 'The fleet queue estimator is a separate model.', [
        prose('cost-model-next', [
          paragraph('The workload planner weighs queue waits, measured cache shares, deadline slack and a near-tie margin. Its Auto option does not run Oxford.'),
          { kind: 'p', runs: ['For slots and disk, see ', linkRun('/runtime/queueing/', 'Queueing'), '. For the suspended VM, see ', linkRun('/runtime/freeze-and-resume/', 'Freeze and resume'), '.'] },
        ]),
        table('cost-rates-table', `Token rates used by the workload estimator (${DEFAULT_PROFILE.model})`, ['Per million tokens', 'Live', 'Batch'], RATE_ROWS),
        disclosure('cost-assumptions', 'Workload queue planner: reference mix and modelling assumptions', [
          table('cost-results-table', 'Cost per 1,000 jobs by reference workload (queue estimator)', ['Workload', 'Measured pattern', 'Live only', 'Batch only*', 'Auto (expected)', 'Saving vs live'], COST_ROWS),
          prose('cost-method', [
            paragraph(`For ${taskCount} runs of ${DEFAULT_PROFILE.model}, the queue planner's Auto route costs ${formatUsd(COST_TOTALS.automatic)} versus ${formatUsd(COST_TOTALS.liveOnly)} for Live only (${formatPercent(COST_TOTALS.savingVsLive)} less). These are expected costs from the queue estimator, not Oxford replay results. Batch-only is not screened for queue or deadline limits and may be infeasible.`),
            paragraph(`Stress case in the queue estimator — when warmth dies: if repair steps read only ${formatPercent(COLD_REPAIR_SHARE, 0)} of tokens from live cache instead of measured ${formatPercent(repair.liveCache, 0)}, fixed routes save ${formatPercent(COLD_COMPARISON.savingVsLive)} versus that colder live-only baseline.`),
            paragraph(`Host bounds from the queue model: RAM over time falls from ${formatNumber(ESTIMATE.liveRamHoursPer1000, 2)} to ${formatNumber(ESTIMATE.autoRamHoursPer1000, 2)} GiB·h per 1,000 runs. A typical Batch request waits ${formatNumber(PUBLISHED_BATCH.typicalWaitSeconds / 60, 0)} minutes in the model; Batch expiry is ${formatNumber((PUBLISHED_BATCH.expirySeconds ?? 0) / 3600, 0)} hours on this endpoint. VM sizing excludes the host OS, file cache and private file changes. External environments declared in a profile are driven by lifecycle hooks; their cost and RAM never enter this estimate.`),
            { kind: 'p', runs: ['The workload steps are templates. Their tokens and tool time spread across model turns, but every frozen request incurs a full provider wait and snapshot cycle. Turn counts and new-token shares are planning assumptions informed by ', linkRun('https://arxiv.org/html/2606.30560v1', 'TraceLab'), '. Catalog snapshot dated ', dateRun(CATALOG_DATE), '; exact endpoints, rate bands, cache rules and vendor sources are in the calculator rate details at the top of this page.'] },
          ]),
        ]),
      ]),
    ],
  },
});

export default runtimeRouting;
