import type { NestedElement } from '@merlin/surface/source';
import {
  CATALOG_DATE, DEFAULT_PROFILE, OPENROUTER_FEES, priceFor, profileById, tierById,
} from '../../data/batch-catalog';
import { ESTIMATION_DEFAULTS, estimateQueue } from '../../data/batch-estimation';
import {
  COLD_COMPARISON, COLD_REPAIR_SHARE, COST_TOTALS, OPERATOR_WORKLOAD_ROUTES, PUBLISHED_BATCH,
  PUBLISHED_RUNS, WORKLOAD_RESULTS,
} from '../../data/batch-simulation';
import {
  HARDWARE, STEPS, formatNumber, formatPercent, formatUsd, sizingJobs, suspendCostFor,
} from '../../data/batch-workloads';
import {
  CROSS_PROVIDER_REVIEW_TARGETS, LEVER_RATIOS, PR_REVIEW_RUNS, ROLE_YAML, SWITCH_COSTS,
} from '../../data/pr-review-levers';
import {
  CC_GATEWAY_HEADERS_URL, CC_GATEWAY_HINTS_URL, TRACELAB_URL,
} from '../../data/claude-code-sources';
import { agentgatewayCacheIssueUrl, litellmAliasIssueUrl, litellmFallbackIssueUrl } from '../../data/project';
import { dateRun, linkRun, timeRun, timeSeriesRuns } from '../../surfaces/inline';
import { math, paragraph, prose, table } from '../runtime-helpers';
import {
  bullets, chapter, codeBlock, count, disclosure, inspect, money, p, rateLine, times, usd2, usd4,
  type ProseBlocks, type TableRows,
} from './routing-surface-blocks';

const TUNED = PR_REVIEW_RUNS.tuned;
const TUNED_TOTAL = TUNED.total;

/* ── Lever 4: providers and suppliers ─────────────────────────────── */

const OR_TAGS = { live: 'morph/fp8', priority: 'morph/fast', ultrafast: 'fireworks/ultrafast', batch: 'morph/fp8' } as const;
const OR_DEEPSEEK = profileById('openrouter-deepseek-v4.1-flash-1214');
const DEEPSEEK = profileById('deepseek-flash');
const TERRA = profileById('openai-gpt-6.1-terra');

const supplierRow = (route: 'live' | 'priority' | 'ultrafast' | 'batch'): TableRows[number] => {
  const tier = tierById(OR_DEEPSEEK, route);
  const price = priceFor(OR_DEEPSEEK, route, 102_000);
  return [tier.label, OR_TAGS[route], rateLine(price), money(price.cacheRead), timeRun(tier.typicalWaitSeconds)];
};
const SUPPLIER_ROWS: TableRows = (['live', 'priority', 'ultrafast', 'batch'] as const).map(supplierRow);

const orLive = priceFor(OR_DEEPSEEK, 'live', 102_000);
const orPriority = priceFor(OR_DEEPSEEK, 'priority', 102_000);
const orUltra = priceFor(OR_DEEPSEEK, 'ultrafast', 102_000);
const orBatch = priceFor(OR_DEEPSEEK, 'batch', 102_000);
const directPeak = priceFor(DEEPSEEK, 'live', 102_000);

const pfIntroBlocks: ProseBlocks = [
  p(
    `The tuned default policy keeps Anthropic first-party on all four roles: it changes the tuned list-price total of ${usd4(TUNED_TOTAL)} by ${usd2(TUNED_TOTAL - PR_REVIEW_RUNS.tuned.total)}. Staying on one provider preserves cache locality and OAuth anthropic-beta continuity and avoids another gateway fee layer. Provider optimization here means pinning the exact supplier, moving cross-provider variants only to fresh task boundaries, and declaring fallback providers safely.`,
  ),
];

const pfSupplierBlocks: ProseBlocks = [
  p(
    'Pinning ',
    { code: 'provider.only' },
    ' selects a supplier tag, not just a model name. On OpenRouter DeepSeek, ',
    { code: 'morph/fast' },
    ' (priority tier) costs ',
    times(orPriority.input / orLive.input, 2),
    ' the input and ',
    times(orPriority.output / orLive.output, 2),
    ' the output rate of pinned ',
    { code: 'morph/fp8' },
    '. ',
    { code: 'fireworks/ultrafast' },
    ' at ',
    money(orUltra.input),
    ' input is a different company and a separate cache. The OpenRouter batch tag prices ',
    formatPercent(1 - orBatch.input / directPeak.input, 2),
    ' below DeepSeek direct peak input (',
    money(directPeak.input),
    ' per M).',
  ),
  p(
    'OpenRouter tool calls silently trigger Exacto sorting unless ',
    { code: 'sort' },
    ' or ',
    { code: 'order' },
    ' is set explicitly, and its price-weighted default lets the gateway choose the supplier (',
    linkRun('https://openrouter.ai/blog/insights/model-routing/', 'OpenRouter model routing'),
    '). Avoid vendor auto-blend endpoints that hide which model served the call. OpenRouter purchase fees also stack outside token rates: card ',
    formatPercent(OPENROUTER_FEES.cardRate, 1),
    ` with a $${String(OPENROUTER_FEES.cardMinimum)} minimum, crypto ${formatPercent(OPENROUTER_FEES.cryptoRate, 0)} (`,
    linkRun(OPENROUTER_FEES.source, 'OpenRouter fees'),
    '). Sticky routing of ',
    timeRun(3600),
    ' is a routing hint, not a cache lifetime.',
  ),
];

const pfSwitchBlocks: ProseBlocks = [
  p(
    'Switching models mid-session abandons the warm prefix. A cold cross-profile switch loses the cached read and pays a write premium: Sonnet to Terra costs ',
    usd4(SWITCH_COSTS.sonnetToTerra40k),
    ' on a ',
    count(40_000),
    '-token prefix and ',
    usd4(SWITCH_COSTS.sonnetToTerra100k),
    ' on ',
    count(100_000),
    ' tokens; Sonnet to Sol costs ',
    usd4(SWITCH_COSTS.sonnetToSol40k),
    ' and ',
    usd4(SWITCH_COSTS.sonnetToSol100k),
    '. Session affinity binds pins per session and model (',
    linkRun('https://vercel.com/docs/ai-gateway/models-and-providers/session-affinity', 'Vercel session affinity'),
    '), and gateway caches are namespaced by provider, credential, and model (',
    linkRun(agentgatewayCacheIssueUrl, 'agentgateway cache namespace issue'),
    ').',
  ),
  p(
    'Cross-provider replay also breaks signed reasoning: Gemini thought signatures fail on another provider with a corrupted thought signature error (',
    linkRun('https://docs.llmgateway.io/features/routing', 'LLMGateway routing'),
    '), and tool schemas differ across providers (',
    linkRun('https://therouter.ai/blog/llm-function-calling-tool-use-cross-provider-comparison/', 'cross-provider tool comparison'),
    '). That is why ',
    { code: 'task_boundary_only: true' },
    ' is the policy default and cross-provider review variants belong at fresh job boundaries.',
  ),
];

const terraWrites = tierById(TERRA, 'batch').cache.writes.map(write => write.ttlSeconds).sort((a, b) => a - b);

const crossTtlId = CROSS_PROVIDER_REVIEW_TARGETS.batch.cache_write ?? '30m';

const pfCrossProviderBlocks: ProseBlocks = [
  p(
    `Cross-provider review sensitivity (NOT the tuned default): running review on ${TERRA.model} Batch with ${crossTtlId} cache writes prices the review role at ${usd4(PR_REVIEW_RUNS.crossProviderReview.roles.batch.usd)} against Sonnet Batch at ${usd4(TUNED.roles.batch.usd)} — ${formatPercent(-LEVER_RATIOS.crossProviderBatchChangeRatio)} lower — and drops the combined variant total to ${usd4(PR_REVIEW_RUNS.crossProviderReview.total)} (${formatPercent(LEVER_RATIOS.crossProviderTotalChangeVsSub)} against subscription defaults of ${usd4(PR_REVIEW_RUNS.subBaseline.total)}). The default tuned policy stays at ${usd4(TUNED_TOTAL)}.`,
  ),
  p(
    'Caveats before adopting that variant: the proxy must translate Messages requests to OpenAI’s Batch endpoint ',
    { code: 'https://api.openai.com/v1/batches' },
    ', caches live in a separate ',
    { code: 'openai-batch' },
    ' pool, and OpenAI cache writes run on ',
    ...timeSeriesRuns(terraWrites),
    ' lifetimes rather than Anthropic’s 1h. Typical Terra Batch queue wait is ',
    timeRun(LEVER_RATIOS.crossProviderBatchWaitSeconds),
    '. Gate any cross-provider review move on passing your own review-quality evals.',
  ),
];

const RETIREMENT_ROWS: TableRows = [
  ['OpenAI GPT-5 family and o3', '11 Dec 2026 (passed)', 'GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna; reasoning mode shape changed'],
  ['GPT-4o and 4.1 remaining snapshots', '14 Jan 2027', 'Pin a dated snapshot now and audit before the date'],
  ['Gemini 3.6 and 3.7 Flash', '28 Jan 2027', 'Gemini 4 Hydrogen'],
];

const pfResilienceDisclosure = disclosure('pf-resilience', 'Resilience, fallbacks, and dated retirements', [
  prose('pf-resilience-prose', [
    bullets(
      [
        'Fallbacks fire only on declared ', { code: 'on' }, ' triggers (', { code: 'rate_limit' }, ', ', { code: 'provider_5xx' }, ', ', { code: 'timeout' }, ') in ', { code: 'fallbacks' }, ' list order. A client retry and a gateway fallback list competing for the same failure make accounting ambiguous — keep one owner (', linkRun('https://open-techstack.com/blog/multi-provider-ai-gateways-fallback-routing/', 'gateway fallback routing'), ', ', linkRun('https://blog.codercops.com/blog/llm-routing-openrouter-litellm-2026', 'routing comparison'), ').',
      ],
      [
        'On 3 September 2026 ChatGPT, Claude, and Grok degraded together while Gemini on Google Cloud stayed up (', linkRun('https://www.devopsness.com/blog/azure-outage-llm-providers-september-2026', 'outage report'), '). Brand diversity is not substrate diversity, and availability multiplication holds only under independent failures (', linkRun('https://www.axontick.com/resources/blogs/ai-rate-limits-vendor-redundancy', 'vendor redundancy analysis'), ').',
      ],
      [
        'A fallback target must pass four tests: technically independent, commercially permitted, operationally ready, and task-equivalent under your evals (', linkRun('https://www.matchpoint-partners.com/our-insights/multi-provider-llm-resilience-counterparty-latency-model-change-risk.html', 'Matchpoint resilience framework'), ').',
      ],
      [
        'Dated retirements as of ', dateRun('2027-01-01'), ' come from vendor deprecation pages (', linkRun('https://developers.openai.com/api/docs/deprecations', 'OpenAI deprecations'), '; ', linkRun('https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/model-versions', 'Gemini model versions'), '). Pin dated snapshots over latest tags and audit candidates before retirement dates.',
      ],
    ),
  ]),
  table('pf-retirement-table', 'Dated model retirements checked against vendor pages on 1 January 2027', ['Model family', 'Retires', 'Replacement in catalog'], RETIREMENT_ROWS),
]);

export const providerFitChapter = (): NestedElement => chapter('provider-fit', 'Pin providers and suppliers.', [
  prose('pf-intro', pfIntroBlocks),
  table('pf-supplier-table', 'OpenRouter DeepSeek profile by pinned supplier tag at catalog rates per million tokens', ['Tier', 'Pinned supplier', 'Input · output per M', 'Cache read per M', 'Wait'], SUPPLIER_ROWS),
  prose('pf-supplier-notes', pfSupplierBlocks),
  prose('pf-switch-costs', pfSwitchBlocks),
  prose('pf-cross-provider', pfCrossProviderBlocks),
  pfResilienceDisclosure,
]);

/* ── Chapter 6: policy contract ───────────────────────────────────── */

const pcIntroBlocks: ProseBlocks = [
  p(
    'One versioned YAML file declares one policy target set: ',
    { code: 'version: 1' },
    ', ',
    { code: 'primary' },
    ' with ',
    { code: 'profile' },
    ', ',
    { code: 'tier' },
    ', and ',
    { code: 'cache_write' },
    ', optional weighted ',
    { code: 'split' },
    ', ordered ',
    { code: 'fallbacks' },
    ' with allowed ',
    { code: 'on' },
    ' triggers, and ',
    { code: 'timeout_seconds' },
    ', ',
    { code: 'max_frozen_wait_seconds' },
    ', and ',
    { code: 'task_boundary_only' },
    ' limits. Load-time policy validation rejects unknown catalog ids, split weights that do not sum to 100, and non-positive limits with field paths.',
  ),
  p(
    'Scope and implementation status: today one policy file declares one primary target — not header-match rules inside a single file. Four per-role policy files bind to requests at the host proxy using Claude Code gateway headers ',
    { code: 'x-claude-code-request-class' },
    ', ',
    { code: 'x-claude-code-agent-type' },
    ' (user-named reviewers report ',
    { code: 'custom' },
    '), and ',
    { code: 'x-claude-code-agent-id' },
    ', with ',
    { code: 'CLAUDE_CODE_GATEWAY_HINT_HEADERS=1' },
    ' set on custom ',
    { code: 'ANTHROPIC_BASE_URL' },
    ' and ',
    { code: 'anthropic-beta' },
    ' forwarded intact (',
    linkRun(CC_GATEWAY_HEADERS_URL, 'gateway request headers'),
    ', ',
    linkRun(CC_GATEWAY_HINTS_URL, 'gateway hint headers'),
    '). Policy validation and route resolution run today and power the sandbox on this page; the Merlin host proxy runtime is under construction.',
  ),
];

const ROUTE_DETAILS = [
  inspect('policy', 'The YAML file names a primary provider profile, API tier, and cache write lifetime, an optional weighted split, an ordered fallback list, and the triggers that permit a fallback.'),
  inspect('validate', 'Load-time validation checks every profile, tier, and write id against the pinned catalog, plus weights, limits, and triggers. Hard gates run before any weighted choice: frozen-wait budget and task-boundary rules.'),
  inspect('trigger', 'Only a listed trigger — rate limit, provider 5xx, timeout — enters the fallback list in declared order. An unlisted trigger never falls back, and a retry stays a retry.'),
  inspect('primary', 'The declared target carries the model, tier, and TTL the policy names. With a weighted split, the request slot from 0 to 99 picks one weight bucket; the chosen bucket must be eligible, with no silent re-roll.'),
  inspect('fallback', 'Fallbacks fire only for a listed trigger, in YAML order, and only when the target fits the frozen-wait budget and task boundary. An exhausted list throws an explicit policy error; Merlin never returns Live on its own.'),
  inspect('proxy', 'The host localhost proxy sets the request model to the exact provider model id of your declared profile and pins the supplier. It applies the tier and cache TTL. Guests never hold provider credentials.'),
  inspect('served', 'Merlin logs the requested profile and the served response model with usage, so a rewrite, fallback, or tier downgrade stays visible after the fact.'),
];

const pcGateBlocks: ProseBlocks = [
  p(
    'Hard gates run before any weighted choice. A deferred target needs its frozen wait plus the tier’s typical wait to fit inside ',
    { code: 'max_frozen_wait_seconds' },
    ' (the deferred budget gate below). ',
    { code: 'task_boundary_only' },
    ' restricts cross-profile targets to task boundaries. With a ',
    { code: 'split' },
    ', a request slot from 0 to 99 picks one weight bucket and never re-rolls into another bucket. An unlisted trigger never falls back.',
  ),
  p(
    'If no listed target stays eligible, resolution throws an explicit routing policy error — Merlin never silently falls back to Live or to another model. At the proxy, Merlin sets the request ',
    { code: 'model' },
    ' to the exact model id of the declared profile and pins the supplier via ',
    { code: 'provider.only' },
    ', applies ',
    { code: 'service_tier' },
    ' and the declared cache write TTL, and keeps provider credentials on the host (the guest holds none). Every turn logs the requested profile, served ',
    { code: 'response.model' },
    ', and token usage.',
  ),
];

const pcEvidenceDisclosure = disclosure('pc-fallback-evidence', 'Gateway fallback evidence and pitfalls', [
  prose('pc-fallback-evidence-prose', [
    bullets(
      [
        'Model aliases rewrite the request model before it reaches the vendor, so served ',
        { code: 'response.model' },
        ' is the only evidence of what ran. Name aliases per use case and never slice a model id by family prefix (',
        linkRun('https://artemshymko.com/articles/litellm-aliases-for-openai-model-retirements/', 'LiteLLM alias practice'),
        ', ',
        linkRun('https://www.krishnaik.in/ai-tutorials/litellm/aliases', 'alias guide'),
        ').',
      ],
      [
        'Alias and fallback regressions have shipped in production gateways (',
        linkRun(litellmAliasIssueUrl, 'LiteLLM alias regression'),
        ', ',
        linkRun(litellmFallbackIssueUrl, 'LiteLLM fallback regression'),
        '). Run a forced-failure smoke test before trusting a policy change.',
      ],
      [
        'Check compatibility before promoting a fallback — tool choice mode, modalities, region, and safeguards must match (',
        linkRun('https://docs.llmgateway.io/features/routing', 'LLMGateway routing compatibility'),
        ', ',
        linkRun('https://markaicode.com/stack/litellm-openrouter-stack/', 'gateway stack notes'),
        ').',
      ],
    ),
  ]),
]);

export const policyContractChapter = (): NestedElement => chapter('policy-contract', 'Declare the rules. Let the proxy apply them.', [
  prose('pc-intro', pcIntroBlocks),
  codeBlock('pc-review-yaml', ROLE_YAML.batch, 'Review role policy YAML'),
  disclosure('pc-other-yaml', 'YAML for main, Explore, and general-purpose roles', [
    codeBlock('pc-main-yaml', ROLE_YAML.main, 'Main loop policy YAML'),
    codeBlock('pc-explore-yaml', ROLE_YAML.explore, 'Explore role policy YAML'),
    codeBlock('pc-general-yaml', ROLE_YAML.general, 'General-purpose policy YAML'),
  ]),
  { id: 'pc-routing-diagram', type: 'Diagram', props: { id: 'batch-routing', details: ROUTE_DETAILS }, children: [] },
  math('pc-split-sum', String.raw`\sum_{i=1}^{n} w_i = 100`, 'Declared split weights'),
  math('pc-frozen-gate', String.raw`t_{\text{frozen}} + t_{\text{typical}} \le W_{\text{max}}`, 'Deferred target budget gate'),
  prose('pc-gates', pcGateBlocks),
  pcEvidenceDisclosure,
]);

/* ── Chapter 7: queue budget ──────────────────────────────────────── */

const ESTIMATE = estimateQueue({ ...ESTIMATION_DEFAULTS, mode: 'live' }, undefined, OPERATOR_WORKLOAD_ROUTES);
const repair = STEPS.find(step => step.id === 'repair-tests');
if (!repair) throw new Error('Missing repair-tests step');

const ROUTE_ROWS: TableRows = STEPS.map(step => {
  if (!(step.id in OPERATOR_WORKLOAD_ROUTES)) throw new Error(`Operator routes missing step ${step.id}`);
  const route = OPERATOR_WORKLOAD_ROUTES[step.id];
  return [step.label, tierById(DEFAULT_PROFILE, route).label, `${count(step.inputTokens)} · ${count(step.outputTokens)}`];
});
const COST_ROWS: TableRows = WORKLOAD_RESULTS.map(row => [
  row.label, formatUsd(row.liveOnly), formatUsd(row.batchOnly), formatUsd(row.policy), formatPercent(row.savingVsLive),
]);
const QUEUE_ROWS: TableRows = [
  ['Live-only RAM over time', `${formatNumber(ESTIMATE.liveRamHoursPer1000, 2)} GiB·h per 1,000 runs`],
  ['Policy RAM over time', `${formatNumber(ESTIMATE.planRamHoursPer1000, 2)} GiB·h per 1,000 runs`],
  ['Snapshot writes', `${formatNumber(ESTIMATE.snapshotWritesGiBPer1000, 1)} GiB per 1,000 runs`],
  ['Mean frozen disk', `${formatNumber(ESTIMATE.meanFrozenDiskGiB ?? 0, 1)} GiB`],
  ['Sizing frozen disk', `${formatNumber(ESTIMATE.sizingFrozenDiskGiB ?? 0, 1)} GiB for ${count(Math.round(sizingJobs(ESTIMATE.meanFrozenJobs ?? 0)))} frozen jobs`],
  ['Snapshot cost vs break-even', `${money5(ESTIMATE.snapshotCostPerAttemptUsd)} vs ${money5(ESTIMATE.breakEvenSnapshotPerAttemptUsd ?? 0)} per attempt`],
  ['Feasibility', `${ESTIMATE.feasible ? 'feasible' : 'infeasible'} — ${ESTIMATE.reason ?? 'no deadline; fits the machine disk'}`],
];

function money5(n: number): string {
  return `$${n.toFixed(5)}`;
}

const qbIntroBlocks: ProseBlocks = [
  p(
    'Deferred review waves trade wall-clock waiting for host snapshot disk and RAM sizing. The declared operator route map sends cold, long steps to Batch and keeps cache-warm review and repair steps on Live. ',
    linkRun('/runtime/queueing/', 'Queueing'),
    ' covers the queue itself; the tables here price and size the host for this policy.',
  ),
];

const qbCostBlocks: ProseBlocks = [
  p(
    `For ${count(PUBLISHED_RUNS)} runs of ${DEFAULT_PROFILE.model}, expected queue-estimator cost under the declared policy is ${formatUsd(COST_TOTALS.policy)} versus ${formatUsd(COST_TOTALS.liveOnly)} for Live only (${formatPercent(COST_TOTALS.savingVsLive)} lower). Batch-only prices ${formatUsd(COST_TOTALS.batchOnly)} (${formatPercent(COST_TOTALS.batchSavingVsLive)} below Live only) but is not screened for queue or deadline limits and can be infeasible.`,
  ),
  p(
    `Cold-cache stress: if repair steps read only ${formatPercent(COLD_REPAIR_SHARE, 0)} of tokens from live cache instead of the measured ${formatPercent(repair.liveCache, 0)}, the same declared routes still save ${formatPercent(COLD_COMPARISON.savingVsLive)} against that colder live-only baseline.`,
  ),
];

const qbBoundsBlocks: ProseBlocks = [
  p(
    `Host bounds from the queue model: RAM over time falls from ${formatNumber(ESTIMATE.liveRamHoursPer1000, 2)} to ${formatNumber(ESTIMATE.planRamHoursPer1000, 2)} GiB·h per 1,000 runs (${formatPercent(ESTIMATE.ramSaving, 1)} reduction). Snapshot writes are ${formatNumber(ESTIMATE.snapshotWritesGiBPer1000, 1)} GiB per 1,000 runs; mean frozen disk is ${formatNumber(ESTIMATE.meanFrozenDiskGiB ?? 0, 1)} GiB and sizing disk is ${formatNumber(ESTIMATE.sizingFrozenDiskGiB ?? 0, 1)} GiB for ${count(Math.round(sizingJobs(ESTIMATE.meanFrozenJobs ?? 0)))} frozen jobs.`,
  ),
  p(
    `A Batch request waits ${formatNumber(PUBLISHED_BATCH.typicalWaitSeconds / 60, 0)} minutes in the model against a ${formatNumber((PUBLISHED_BATCH.expirySeconds ?? 0) / 3600, 0)}-hour expiry. Snapshot cost is ${money5(ESTIMATE.snapshotCostPerAttemptUsd)} per attempt against a break-even of ${money5(ESTIMATE.breakEvenSnapshotPerAttemptUsd ?? 0)}. Hardware: ${HARDWARE.activeSlots} active slots, ${HARDWARE.activeVmMiB} MiB active VM, ${HARDWARE.snapshotMiB} MiB snapshot, ${HARDWARE.tokensPerSecond} tok/s, ${money5(suspendCostFor(HARDWARE.snapshotMiB))} suspend/restore per attempt; machine disk ${ESTIMATION_DEFAULTS.machineDiskGiB} GiB.`,
  ),
  p(
    'Workload templates distribute tokens across model turns, but every frozen request incurs a full provider wait and snapshot cycle. Turn counts and new-token shares are planning assumptions informed by ',
    linkRun(TRACELAB_URL, 'TraceLab'),
    '. Catalog snapshot dated ',
    dateRun(CATALOG_DATE),
    '. External environments declared in a profile are driven by lifecycle hooks; their cost and RAM never enter this estimate. See ',
    linkRun('/runtime/freeze-and-resume/', 'Freeze, resume'),
    ' for the suspended VM and ',
    linkRun('/runtime/durability/', 'Durability'),
    ' for host loss.',
  ),
];

export const queueBudgetChapter = (): NestedElement => chapter('queue-budget', 'Size the host for deferred waves.', [
  prose('qb-intro', qbIntroBlocks),
  table('qb-cost-table', 'Expected queue-estimator cost per 1,000 jobs by reference workload', ['Workload', 'Live only', 'Batch only', 'Declared policy', 'Saving vs Live'], COST_ROWS),
  prose('qb-cost-notes', qbCostBlocks),
  disclosure('qb-sizing-details', 'Queue sizing outputs, hardware, and provenance', [
    table('queue-route-table', 'Declared tier per workload step in the operator route map', ['Step', 'Declared tier', 'Input · output tokens'], ROUTE_ROWS),
    table('queue-bounds-table', 'Queue estimator host sizing outputs for the declared policy', ['Quantity', 'Value'], QUEUE_ROWS),
    prose('queue-bounds-prose', qbBoundsBlocks),
  ]),
]);

/* ── Chapter 8: policy sandbox ────────────────────────────────────── */

export const calculatorChapter = (): NestedElement => chapter('calculator', 'Price one target yourself.', [
  prose('calc-intro', [
    paragraph('Price one declared model, API tier, and cache write lifetime pair against a baseline for a custom token mix and queue wait. Every preset in the sandbox comes from the same pinned catalog list rates.'),
  ]),
  disclosure('policy-sandbox', 'Open policy sandbox', [
    { id: 'calculator-mount', type: 'Mount', props: { island: 'runtime-calculator' }, children: [] },
  ], 'Single target against a baseline'),
]);

