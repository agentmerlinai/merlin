import type { NestedElement } from '@merlin/surface/source';
import { CATALOG_DATE, priceFor, profileById, tierById, type ProviderProfile, type Route } from '../../data/batch-catalog';
import { formatPercent, formatSignedUsd } from '../../data/batch-workloads';
import {
  API_KEY_TARGETS, CLAUDE_CODE_SCENARIO, EXPLORE_SHAPE, GENERAL_SHAPE, HAIKU_INPUT_BAND_MAX,
  HUMAN_GAPS_SEC, MAIN_SHAPE, REVIEW_SHAPE, ROLE_KEYS, ROLE_LABELS, SUBSCRIPTION_TARGETS,
  TIGHT_PAUSE_SEC, TUNED_TARGETS,
} from '../../data/claude-code-scenario';
import {
  LEVER_RATIOS, PR_REVIEW_RUNS, MODEL_ONLY_TARGETS, TTL_CASES,
} from '../../data/pr-review-levers';
import {
  ANTHROPIC_BATCH_URL, ANTHROPIC_COST_INTELLIGENCE_URL, ANTHROPIC_MULTI_AGENT_URL, BO_SHEN_ROUTING_URL,
  CC_BUILTIN_SUBAGENT_MODEL_URL, CC_COSTS_SUBAGENTS_URL, CC_COSTS_URL, CC_FAST_MODE_URL,
  CC_GATEWAY_HEADERS_URL, CC_GATEWAY_HINTS_URL, CC_MODEL_DEFAULT_URL, CC_NO_FABLE_DEFAULT_URL,
  CC_PROMPT_CACHING_URL, CC_SUBAGENT_CACHE_URL, CC_SUBAGENT_MODEL_URL, CC_TTL_DEFAULTS_URL,
  CC_TTL_SHIFT_REPORT_URL, PLATFORM_PROMPT_CACHING_URL, TTL_COUNTER_REPORT_URL, TRACELAB_URL,
  TWO_TIER_TTL_REPORT_URL,
} from '../../data/claude-code-sources';
import { dateRun, linkRun, timeRun, timeSeriesRuns } from '../../surfaces/inline';
import { paragraph, prose, table } from '../runtime-helpers';
import {
  bullets, chapter, count, disclosure, money, numbered, p, rateLine, targetLine, times, usd2, usd4,
  type ProseBlocks, type TableRows,
} from './routing-surface-blocks';

const CC = CLAUDE_CODE_SCENARIO;
const SUB = PR_REVIEW_RUNS.subBaseline;
const API = PR_REVIEW_RUNS.apiBaseline;
const TUNED = PR_REVIEW_RUNS.tuned;
const MODELS_SUB = PR_REVIEW_RUNS.modelOnlySub;
const MODELS_API = PR_REVIEW_RUNS.modelOnlyApi;
const OPUS = profileById('anthropic-opus-5.6');
const HAIKU = profileById('anthropic-haiku-5.5');
const SONNET = profileById('anthropic-sonnet-5.6');

const shortGaps = HUMAN_GAPS_SEC.filter(seconds => seconds < 300).length;
const longGaps = [...new Set(HUMAN_GAPS_SEC.filter(seconds => seconds >= 300))].sort((a, b) => a - b);
const mainTurns = MAIN_SHAPE.prompts * MAIN_SHAPE.stepsPerPrompt;

const ccBasisAndSummary: ProseBlocks = [
  p(
    `One modelled pull-request review costs ${usd4(SUB.total)} (${usd2(SUB.total)}) on Claude Code subscription factory defaults and ${usd4(API.total)} (${usd2(API.total)}) on API-key defaults. The declared tuned policy prices the same work at ${usd4(TUNED.total)} (${usd2(TUNED.total)}): ${formatPercent(CC.subscriptionChangeRatio)} against subscription defaults and ${formatPercent(CC.apiKeyChangeRatio)} against API-key defaults. Explore bills ${usd4(SUB.roles.explore.usd)} on subscription defaults and ${usd4(TUNED.roles.explore.usd)} tuned; review fan-out bills ${usd4(SUB.roles.batch.usd)} on defaults and ${usd4(TUNED.roles.batch.usd)} tuned.`,
  ),
  p(
    'Every policy below runs identical turn counts and token sizes, priced at the pinned Anthropic catalog list rates dated ',
    dateRun(CATALOG_DATE),
    '. Subscription plans bill by plan and usage credits rather than per token; Claude Code’s own /usage dollar estimate uses this same list-price basis (',
    linkRun(CC_COSTS_URL, 'Claude Code costs'),
    '), which Anthropic also uses for list-price benchmark comparisons (',
    linkRun(ANTHROPIC_COST_INTELLIGENCE_URL, 'cost and intelligence guide'),
    ').',
  ),
];

const ccScenarioBlocks: ProseBlocks = [
  p(
    'The workload shape follows TraceLab medians (',
    linkRun(TRACELAB_URL, 'TraceLab'),
    `): main context grows by ${count(MAIN_SHAPE.appendTokens)} appended tokens plus ${count(MAIN_SHAPE.outputTokens)} output tokens per step, rounded to ${count(MAIN_SHAPE.appendTokens + MAIN_SHAPE.outputTokens)} new tokens on a declared ${count(MAIN_SHAPE.startPrompt)}-token starting prompt. Each beat is modelled as its own cache lineage.`,
  ),
  bullets(
    ['Main loop: ', String(mainTurns), ' turns with ', String(shortGaps), ' pauses of ', timeRun(120), ' and three long pauses of ', ...timeSeriesRuns(longGaps), ' inside the hour.'],
    ['Explore search: ', String(EXPLORE_SHAPE.instances), ' subagent instances × ', String(EXPLORE_SHAPE.turns), ' turns at ', timeRun(EXPLORE_SHAPE.stepSeconds), ' cadence from a ', count(EXPLORE_SHAPE.startPrompt), '-token prompt.'],
    ['General-purpose edits and tests: ', String(GENERAL_SHAPE.instances), ' instances × ', String(GENERAL_SHAPE.turns), ' turns at ', timeRun(GENERAL_SHAPE.stepSeconds), ' cadence from a ', count(GENERAL_SHAPE.startPrompt), '-token prompt.'],
    ['Review waves: ', String(REVIEW_SHAPE.waves), ' modelled lineages of ', String(REVIEW_SHAPE.jobsPerWave), ' jobs spaced ', timeRun(REVIEW_SHAPE.waveGapSeconds), ' apart, each job carrying a ', count(REVIEW_SHAPE.staticPrefixTokens), '-token static rubric plus ', count(REVIEW_SHAPE.taskTokens), ' task tokens and ', count(REVIEW_SHAPE.outputTokens), ' output tokens. Waves are separate modelled lineages, not one claimed end-to-end wall-clock session.'],
  ),
];

const ccDefaultsRows: TableRows = ROLE_KEYS.map(role => [
  ROLE_LABELS[role],
  targetLine(SUBSCRIPTION_TARGETS[role]),
  targetLine(API_KEY_TARGETS[role]),
  usd2(SUB.roles[role].usd),
  usd2(API.roles[role].usd),
]);

const ccDefaultNotes: ProseBlocks = [
  bullets(
    [
      'Default model: on the Anthropic API and Pro, Max, Ultra, and Team plans Claude Code defaults to ', linkRun(CC_MODEL_DEFAULT_URL, 'Claude Opus 5.6'), ' (Enterprise defaults to Opus 5.5 and setup-token CI runs to Sonnet 5.6), and ', linkRun(CC_NO_FABLE_DEFAULT_URL, 'no Fable model is a default'), '. Fast mode is opt-in at double rates with a separate cache pool, and switching it on mid-conversation rewrites the prompt cache (', linkRun(CC_FAST_MODE_URL, 'fast mode cost trade-off'), ').',
    ],
    [
      'Built-in subagent models: built-in Explore and general-purpose subagents inherit the parent model by default (', linkRun(CC_BUILTIN_SUBAGENT_MODEL_URL, 'built-in subagents'), '), so an Opus main loop also runs Explore on Opus. ', { code: 'CLAUDE_CODE_SUBAGENT_MODEL' }, ' alone does not move built-in Explore or Plan unless ', { code: 'CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1' }, ' is also set (v2.1.257+); a user-defined Explore agent with ', { code: 'model: haiku' }, ' does override it (', linkRun(CC_SUBAGENT_MODEL_URL, 'subagent model order'), '). The costs guide recommends smaller models for subagents (', linkRun(CC_COSTS_SUBAGENTS_URL, 'subagent cost guidance'), '). Default Explore bills ', usd2(SUB.roles.explore.usd), ' including ', usd2(SUB.roles.explore.usdParts.cacheWrite), ' of cache writes.',
    ],
    [
      'Isolated subagent caches: each subagent starts its own conversation and cache and never reads the parent cache (', linkRun(CC_SUBAGENT_CACHE_URL, 'subagents and the cache'), '). That is why general-purpose defaults to ', usd2(SUB.roles.general.usd), ' on Opus here; Anthropic prompt caching prices write and read premiums separately by TTL (', linkRun(PLATFORM_PROMPT_CACHING_URL, 'platform prompt caching'), ').',
    ],
    [
      'Default TTL buckets: within a subscription plan the main conversation gets a 1h cache write while subagents, workflows, compaction, and helpers get 5m; API keys, usage credits past plan limits, and cloud runs get 5m for both buckets (', linkRun(CC_TTL_DEFAULTS_URL, 'which TTL each request gets'), '). Main bills ', usd2(API.roles.main.usd), ' on API-key 5m writes versus ', usd2(SUB.roles.main.usd), ' on subscription 1h writes because three long pauses expire the 5m cache. Every role runs on the Live tier by default.',
    ],
    [
      'Gateway headers for binding: requests carry ', { code: 'x-claude-code-agent-id' }, ' on subagents (', linkRun(CC_GATEWAY_HEADERS_URL, 'Claude Code request headers'), '). With ', { code: 'CLAUDE_CODE_GATEWAY_HINT_HEADERS=1' }, ' on a custom base URL, hint headers add ', { code: 'x-claude-code-request-class' }, ' (', { code: 'main' }, ' or ', { code: 'subagent' }, ') and ', { code: 'x-claude-code-agent-type' }, ' (', { code: 'Explore' }, ', ', { code: 'general-purpose' }, ', or ', { code: 'custom' }, ' for user-named reviewers — custom reviewers do not report a dedicated type label) (', linkRun(CC_GATEWAY_HINTS_URL, 'gateway hint headers'), '). Forward ', { code: 'anthropic-beta' }, ' unchanged so OAuth and 1h cache capabilities survive the hop (', linkRun(CC_PROMPT_CACHING_URL, 'Claude Code prompt caching'), ').',
    ],
  ),
];

const ccOverrideDisclosure = disclosure('cc-ttl-overrides', 'Claude Code TTL override order and scope', [
  prose('cc-ttl-override-prose', [
    paragraph('When overrides are unset, Claude Code picks the bucket TTL above. Overrides apply in this precedence order and accept only 5m or 1h:'),
    numbered(
      [{ code: 'FORCE_PROMPT_CACHING_5M=1' }, ' forces ', timeRun(300), ' cache writes everywhere.'],
      [{ code: 'CLAUDE_CODE_PROMPT_CACHE_TTL' }, ' or ', { code: 'CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL' }, ' environment variable (v2.1.242 and later).'],
      ['The ', { code: 'promptCacheTtl' }, ' or ', { code: 'subagentPromptCacheTtl' }, ' settings value (v2.1.242 and later).'],
      ['Subagent frontmatter ', { code: 'experimental.cacheTtl' }, ' (v2.1.248 and later; a 1h value is ignored on usage credits).'],
      [{ code: 'ENABLE_PROMPT_CACHING_1H=1' }, ' requests a 1h cache write.'],
      ['The billing-mode bucket default from the table above.'],
    ),
    p(
      'A small set of server-controlled helper requests on subscriptions still receives 1h even in the everything-else bucket (',
      linkRun(CC_TTL_DEFAULTS_URL, 'TTL bucket rules'),
      '). Those tiny helpers are not modelled. Because parallel agents multiply token traffic on multi-agent runs (',
      linkRun(ANTHROPIC_MULTI_AGENT_URL, 'multi-agent research report'),
      '), binding TTLs per role at the gateway matters more than a single global override.',
    ),
  ]),
], 'Precedence and accepted values');

export const claudeCodeFitChapter = (): NestedElement => chapter('claude-code-fit', 'One PR review on defaults.', [
  prose('cc-bottom-line', ccBasisAndSummary),
  prose('cc-scenario-shape', ccScenarioBlocks),
  { id: 'pr-review-mount', type: 'Mount', props: { island: 'runtime-pr-review' }, children: [] },
  table('cc-defaults-table', 'Factory default targets and modelled role token bills per billing mode', ['Workflow beat (role)', 'Subscription default', 'API-key default', 'Subscription bill', 'API-key bill'], ccDefaultsRows),
  prose('cc-default-notes', ccDefaultNotes),
  ccOverrideDisclosure,
]);

/* ── Lever 1: model fit ───────────────────────────────────────────── */

const mfIntroBlocks: ProseBlocks = [
  p(
    'Keep Opus 5.6 Live with 1h cache writes on the main conversation. Move Explore to Haiku 5.5 Live 5m (',
    `${usd4(SUB.roles.explore.usd)} → ${usd4(TUNED.roles.explore.usd)}`,
    '), general-purpose subagents to Sonnet 5.6 Live 5m (',
    `${usd4(SUB.roles.general.usd)} → ${usd4(TUNED.roles.general.usd)}`,
    '), and the review rubric model to Sonnet 5.6 Live 5m (',
    `${usd4(SUB.roles.batch.usd)} → ${usd4(MODELS_SUB.roles.batch.usd)}`,
    ') as an intermediate model-only step before deferring review waves.',
  ),
  p(
    `After model fit alone on subscription targets the session total is ${usd4(MODELS_SUB.total)} (${usd2(MODELS_SUB.total)}), a ${formatPercent(LEVER_RATIOS.modelOnlyVsSub)} change against subscription defaults. On API-key defaults main still writes 5m cache at this step, so the intermediate total is ${usd4(MODELS_API.total)} (${usd2(MODELS_API.total)}).`,
  ),
];

const mfRows: TableRows = ROLE_KEYS.map(role => [
  ROLE_LABELS[role],
  targetLine(SUBSCRIPTION_TARGETS[role]),
  targetLine(MODEL_ONLY_TARGETS[role]),
  role === 'main'
    ? `Unchanged at ${usd4(MODELS_SUB.roles[role].usd)}`
    : `${usd4(SUB.roles[role].usd)} → ${usd4(MODELS_SUB.roles[role].usd)}`,
]);

const mfHaikuBlocks: ProseBlocks = [
  p(
    `Haiku 5.5 Live prices a 5m cache write at ${money(LEVER_RATIOS.haikuWrite5mPerM)} per million tokens against ${money(LEVER_RATIOS.opusWrite5mPerM)} on Opus 5.6 Live — ${times(LEVER_RATIOS.haikuWriteCheaperRatio, 0)} cheaper — and a cache read at ${money(priceFor(HAIKU, 'live').cacheRead)} against ${money(priceFor(OPUS, 'live').cacheRead)}, ${times(LEVER_RATIOS.haikuReadCheaperRatio, 0)} cheaper. Its hard band cliff multiplies input by ${times(LEVER_RATIOS.haikuCliffRatio, 0)} above ${count(HAIKU_INPUT_BAND_MAX)} tokens, counting cache reads and writes toward prompt size. Modelled Explore peaks at ${count(TUNED.roles.explore.maxInputTokens)} tokens, well below that band; Anthropic’s guide reports a 90k compaction trigger cut cost per request by 70% (`,
    linkRun(ANTHROPIC_COST_INTELLIGENCE_URL, 'cost and intelligence guide'),
    ').',
  ),
  p(
    'Sonnet stays on general-purpose edits and test repair because cheaper search tokens are not free quality. On Anthropic’s Opus 5.5 coding benchmark, Haiku 5.5 subagents cut cost per attempt by 32% while pass rate dropped by about 4 percentage points (95% interval 1.3 to 7.1) (',
    linkRun(ANTHROPIC_COST_INTELLIGENCE_URL, 'subagent model benchmark'),
    '). Scoping Haiku to Explore read/search bursts matches ',
    linkRun(CC_SUBAGENT_MODEL_URL, 'Claude Code subagent model guidance'),
    '; verify the mix on your own operator evals.',
  ),
];

const WARM_TURN = { read: 80_000, fresh: 2_000, output: 4_000 } as const;
const warmTurnUsd = (profile: ProviderProfile, route: Route): number => {
  const price = priceFor(profile, route, WARM_TURN.read + WARM_TURN.fresh);
  return (WARM_TURN.read * price.cacheRead + WARM_TURN.fresh * price.input + WARM_TURN.output * price.output) / 1_000_000;
};
const FABLE = profileById('anthropic-fable-5.2');
const modelWarmRow = (label: string, profile: ProviderProfile, route: Route): TableRows[number] => {
  const price = priceFor(profile, route, WARM_TURN.read + WARM_TURN.fresh);
  const write5m = tierById(profile, route).cache.writes.find(item => item.id === '5m');
  return [label, rateLine(price), `${money(price.cacheRead)} · ${money(price.input * (write5m?.multiplier ?? 0))}`, usd4(warmTurnUsd(profile, route))];
};
const MODEL_FIT_ROWS: TableRows = [
  modelWarmRow('Fable 5.2 · Live', FABLE, 'live'),
  modelWarmRow('Haiku 5.5 · Live', HAIKU, 'live'),
  modelWarmRow('Haiku 5.5 · Batch', HAIKU, 'batch'),
];

const mfBenchBlocks: ProseBlocks = [
  bullets(
    [
      `Sonnet-only Explore sensitivity (stronger search model, rest tuned): session total ${usd4(CC.sonnetExplore.run.total)}, Explore role ${usd4(CC.sonnetExplore.run.roles.explore.usd)}, ${formatPercent(CC.sonnetExplore.changeVsSubscription)} against subscription defaults and ${formatPercent(CC.sonnetExplore.changeVsApiKey)} against API-key defaults.`,
    ],
    [
      'Anthropic defect-search benchmark: an Opus lead with Sonnet subagents cost about one-third less at roughly the same score, whereas a Fable lead cost 19% more for the same score (',
      linkRun(ANTHROPIC_COST_INTELLIGENCE_URL, 'cost and intelligence benchmarks'),
      ').',
    ],
    [
      'Anthropic’s earlier multi-agent research system (Opus 4 lead with Sonnet 4 subagents, generation named as published) beat single-agent Opus 4 by 90.2% on its internal research eval while using about 15× chat tokens — token volume is why model routing dominates (',
      linkRun(ANTHROPIC_MULTI_AGENT_URL, 'multi-agent research system'),
      ').',
    ],
    [
      'Self-reported single-team report (not a controlled benchmark): engineer Bo Shen reports cutting monthly Claude Code spend from $4,200 to $1,400 with a Fable lead and Sonnet subagents (',
      linkRun(BO_SHEN_ROUTING_URL, 'Bo Shen report, July 2026'),
      '). Treat it as a hypothesis generator only.',
    ],
  ),
];

const modelFitChapter = (): NestedElement => chapter('model-fit', 'Fit the model to each job.', [
  prose('mf-intro', mfIntroBlocks),
  table('mf-target-table', 'Factory subscription target versus model-fit target per role at list prices', ['Role', 'Factory default', 'Model-fit target', 'Role bill before → after'], mfRows),
  prose('mf-haiku-economics', mfHaikuBlocks),
  disclosure('mf-benchmarks', 'Benchmarks and model sensitivities', [
    prose('mf-bench-prose', mfBenchBlocks),
    table('mf-bench-table', `Warm turn: ${count(WARM_TURN.read)} read, ${count(WARM_TURN.fresh)} input, ${count(WARM_TURN.output)} output tokens`, ['Target', 'Input · output per M', 'Cache read · 5m write per M', 'Warm turn bill'], MODEL_FIT_ROWS),
  ], 'External benchmarks and model variants'),
]);

/* ── Lever 2: cache TTL ───────────────────────────────────────────── */

const writeMultiplier = (profile: ProviderProfile, route: Route, id: string): number => {
  const write = tierById(profile, route).cache.writes.find(item => item.id === id);
  if (!write) throw new Error(`Missing cache write ${id}`);
  return write.multiplier;
};

/* One recorded replay from this site's earlier routing model, kept as fixed
   historical evidence rather than a live model output. */
const TTL_REPLAY = {
  turns: 62_214,
  adaptiveUsd: 3_007.18,
  fixedOneHourUsd: 2_828.49,
  fixedSavingShare: 0.0594,
  midGapTurns: 1_181,
  midGapRewriteUsd: 624,
  extraReadTurns: 998,
  extraReadTokensM: 280,
  shortGapSavingUsd: 446,
  writeCostCutUsd: 208,
  extraReadUsd: 29,
} as const;
const MIXED_MAIN_STATIC_ONE_HOUR_TAIL_FIVE_MIN_USD = 4.3715;

const ctIntroBlocks: ProseBlocks = [
  p(
    'Match cache write lifetime to how long turns actually pause. On Live Anthropic tiers a 5m write costs ',
    times(writeMultiplier(OPUS, 'live', '5m')),
    ' base input while a 1h write costs ',
    times(writeMultiplier(OPUS, 'live', '1h')),
    '; cache reads price the same across tiers and every hit refreshes the lifetime, so the clock runs from request start and generation time counts (',
    linkRun(PLATFORM_PROMPT_CACHING_URL, 'Anthropic prompt caching'),
    '). A 5m write pays back after one cache read and a 1h write after two. Under 5m pauses, 5m is cheaper; between 5m and 60m, 1h pays back after the first avoided rewrite; past 60m both tiers miss.',
  ),
  p(
    'Early in 2026 Anthropic moved the default TTL from 1h to 5m. A developer report measured 30% to 60% higher effective cost on sparse workloads and 20% to 32% more cache-creation tokens in Claude Code logs; both are reported results, not vendor metrics (',
    linkRun(CC_TTL_SHIFT_REPORT_URL, '5m TTL cost report'),
    '). On this workload main turns pause for minutes at a time, subagent fan-out turns arrive every few dozen seconds, and review waves sit ',
    timeRun(REVIEW_SHAPE.waveGapSeconds),
    ' apart.',
  ),
];

const ctEvidenceBlocks: ProseBlocks = [
  p(
    'In the bridge, API-key main moves from 5m to 1h writes: main drops from ',
    usd4(TTL_CASES.roles.main.fiveMinUsd),
    ' to ',
    usd4(TTL_CASES.roles.main.oneHourUsd),
    ` (${formatSignedUsd(TTL_CASES.roles.main.oneHourDeltaUsd, 4)}), moving the cumulative policy total from `,
    usd4(MODELS_API.total),
    ' to ',
    usd4(MODELS_SUB.total),
    '. On subscription defaults main already writes 1h, so the TTL step is a $0 change and keeps ',
    usd4(MODELS_SUB.total),
    ' — it avoids a regression rather than inventing extra savings. Declared TTLs therefore protect tight loops from overpaying for 1h writes.',
  ),
  p(
    'Tuned roles split their TTLs: main keeps 1h, Explore on Haiku and general-purpose on Sonnet stay on 5m, and review waves on Sonnet Batch declare 1h as queue-jitter insurance. A 5m review write bills ',
    usd4(TTL_CASES.roles.batch.fiveMinUsd),
    ' against ',
    usd4(TTL_CASES.roles.batch.oneHourUsd),
    ' at 1h: ',
    usd4(TTL_CASES.reviewInsurance.premiumUsd),
    ' extra, ',
    formatPercent(TTL_CASES.reviewInsurance.roleShare),
    ' of the review role and ',
    formatPercent(TTL_CASES.reviewInsurance.sessionShare),
    ' of the ',
    usd4(TUNED.total),
    ' tuned session. The model does not price provider queue wait into cache expiry; with four 40m wave gaps and Batch’s typical wait, 1h is insurance, and toggling review to 5m in the panel shows the best case with no queue delay.',
  ),
  p(
    'TTL alone cannot carry the saving: all-5m tuned targets bill ',
    usd4(TTL_CASES.allFiveMin.total),
    ' (',
    formatPercent(TTL_CASES.allFiveMin.changeVsTuned),
    ' above tuned) and all-1h tuned targets bill ',
    usd4(TTL_CASES.allOneHour.total),
    ' (',
    formatPercent(TTL_CASES.allOneHour.changeVsTuned),
    ' above tuned), against ',
    usd4(TUNED.total),
    ' for the role-level mix.',
  ),
  p(
    'Anthropic’s measured regime guidance matches these numbers: 1h pays off once about 1 in 20 turns follows a 5–60 minute pause (break-even near 1 in 30 on Sonnet and Opus), while at 1-in-10 paused turns 5m cost 54% more. With no pauses, 5m ran about 19% cheaper on Sonnet 5.5 and 15–18% cheaper on Opus 5.5; a tight main loop with only ',
    timeRun(TIGHT_PAUSE_SEC),
    ' pauses bills ',
    usd4(TTL_CASES.mainPauses.tight.fiveMinUsd),
    ' at 5m against ',
    usd4(TTL_CASES.mainPauses.tight.oneHourUsd),
    ' at 1h. Real agent loops showed an 84% median cache read share and 94% or higher in the top decile. Switching TTL mid-session rewrites the prompt once (',
    linkRun(ANTHROPIC_COST_INTELLIGENCE_URL, 'TTL regime guidance'),
    '). Through a gateway, 1h capability travels in ',
    { code: 'anthropic-beta' },
    ' and needs that header forwarded verbatim (',
    linkRun(CC_GATEWAY_HEADERS_URL, 'gateway header protocol'),
    ').',
  ),
  p(
    `A recorded ${count(TTL_REPLAY.turns)}-turn replay from this site’s earlier routing model compared a per-turn adaptive TTL policy with fixed 1h writes on the same session. The adaptive policy billed `,
    money(TTL_REPLAY.adaptiveUsd),
    '; fixed 1h billed ',
    money(TTL_REPLAY.fixedOneHourUsd),
    ` — ${formatPercent(TTL_REPLAY.fixedSavingShare, 2)} below the Live default and `,
    money(TTL_REPLAY.adaptiveUsd - TTL_REPLAY.fixedOneHourUsd),
    ' below the adaptive policy. The 5m–60m gap band held ',
    count(TTL_REPLAY.midGapTurns),
    ' turns and cost about ',
    money(TTL_REPLAY.midGapRewriteUsd),
    ` in rewrites (${count(TTL_REPLAY.extraReadTurns)} extra read turns, about ${String(TTL_REPLAY.extraReadTokensM)}M extra read tokens); gaps under 5m saved about `,
    money(TTL_REPLAY.shortGapSavingUsd),
    `. Fixed 1h cut write cost by about $${String(TTL_REPLAY.writeCostCutUsd)} for about $${String(TTL_REPLAY.extraReadUsd)} more reads. The lesson: declare role-level TTLs instead of toggling per turn, because 5–60m tail risk dominates short-gap write savings.`,
  ),
];

const ctMixedDisclosure = disclosure('ct-mixed-ttl', 'Two-tier TTL reports and mixed-TTL scope', [
  prose('ct-mixed-prose', [
    p(
      'Two-tier reports propose 1h for static system and tool prefixes plus 5m for variable few-shot or retrieval blocks, placing 1h before 5m with at most four breakpoints; one report claims 42% lower input cost (',
      linkRun(TWO_TIER_TTL_REPORT_URL, 'two-tier TTL report'),
      '). A counter-report found blanket 1h on subagents lost 7% where about 39% of rewrites exceeded break-even (',
      linkRun(TTL_COUNTER_REPORT_URL, 'TTL break-even counter-report'),
      '). This scenario prices one write lifetime per role. The engine supports splitting a static prefix and tail across write classes, but review task tokens bill as fresh ordinary input after the static rubric, so a two-tier split does not lower the modelled review bill; on main, a direct engine run of static 1h with a 5m tail billed ',
      usd4(MIXED_MAIN_STATIC_ONE_HOUR_TAIL_FIVE_MIN_USD),
      ' against ',
      usd4(TTL_CASES.roles.main.oneHourUsd),
      ' for all-1h, because the growing conversation tail is the part that pauses.',
    ),
  ]),
], 'Reports and model scope');

const cacheTtlChapter = (): NestedElement => chapter('cache-ttl', 'Match cache TTL to pause length.', [
  prose('ct-intro', ctIntroBlocks),
  { id: 'ttl-roles-mount', type: 'Mount', props: { island: 'runtime-ttl-roles' }, children: [] },
  prose('ct-evidence', ctEvidenceBlocks),
  ctMixedDisclosure,
]);

/* ── Lever 3: API classes ─────────────────────────────────────────── */

const SONNET_LIVE_48K = priceFor(SONNET, 'live', REVIEW_SHAPE.staticPrefixTokens + REVIEW_SHAPE.taskTokens);
const SONNET_BATCH_48K = priceFor(SONNET, 'batch', REVIEW_SHAPE.staticPrefixTokens + REVIEW_SHAPE.taskTokens);
const sonnetBatchTier = tierById(SONNET, 'batch');
const batchExpirySeconds = sonnetBatchTier.expirySeconds ?? 86_400;

const acIntroBlocks: ProseBlocks = [
  p(
    `Review fan-out can wait in a queue; the main conversation and interactive subagents cannot. Moving review waves from ${targetLine(MODEL_ONLY_TARGETS.batch)} (${usd4(MODELS_SUB.roles.batch.usd)}) to ${targetLine(TUNED_TARGETS.batch)} (${usd4(TUNED.roles.batch.usd)}) saves ${usd4(LEVER_RATIOS.sonnetBatchReviewSavingUsd)} on the review role and lands the tuned policy at ${usd4(TUNED.total)} (${formatPercent(CC.subscriptionChangeRatio)} vs subscription, ${formatPercent(CC.apiKeyChangeRatio)} vs API-key).`,
  ),
  p(
    `Sonnet Batch lists ${rateLine(SONNET_BATCH_48K)} per million input and output tokens with ${money(SONNET_BATCH_48K.cacheRead)} cache reads against Live ${rateLine(SONNET_LIVE_48K)} and ${money(SONNET_LIVE_48K.cacheRead)} reads — ${formatPercent(LEVER_RATIOS.sonnetBatchDiscountShare, 0)} off every token, including cache reads and writes. Priority tier lists ${times(LEVER_RATIOS.opusPriorityRateRatio, 0)} the Live rate, and fast mode is also an opt-in double-rate path with its own cache pool and cache rewrite on mid-session enable (`,
    linkRun(CC_FAST_MODE_URL, 'fast mode trade-offs'),
    ').',
  ),
];

const acRulesBlocks: ProseBlocks = [
  p(
    'Queue and clocks: catalog typical Batch wait is ',
    timeRun(sonnetBatchTier.typicalWaitSeconds),
    ', most batches finish inside an hour, and a 24-hour hard expiry (',
    timeRun(batchExpirySeconds),
    ') leaves expired, unrun requests unbilled. Prompt cache hits are best-effort (30% to 98% reported), and Anthropic recommends 1h cache writes for Batch shared prefixes. Our modelled static-prefix read share is ',
    formatPercent(LEVER_RATIOS.reviewStaticReadShareValue, 1),
    ` (${String(REVIEW_SHAPE.jobsPerWave - 1)} of ${String(REVIEW_SHAPE.jobsPerWave)} jobs per wave read the cached rubric after its first write). The Merlin VM freeze hides queue time from harness timers (`,
    linkRun('/runtime/freeze-and-resume/', 'freeze and resume'),
    '), gated by ',
    { code: 'max_frozen_wait_seconds' },
    '. Batch runs on the separate Message Batches endpoint ',
    { code: '/v1/messages/batches' },
    ' (',
    linkRun(ANTHROPIC_BATCH_URL, 'Batch API documentation'),
    ').',
  ),
  p(
    'Proxy translation and limits: Batch rejects ',
    { code: 'stream: true' },
    ' (the proxy polls batch results and returns the completed response rather than a live token stream), rejects ',
    { code: 'max_tokens: 0' },
    ' pre-warming (each wave’s first job writes the cache and the other jobs read it inside the wave), rejects ',
    { code: 'speed' },
    ' (fast mode), rejects server-side ',
    { code: 'fallbacks' },
    ' (Merlin’s YAML ',
    { code: 'fallbacks' },
    ' are policy-level rules, separate from that API field), and rejects async tool ',
    { code: 'status' },
    ' and ',
    { code: 'wait_20261101' },
    ' fields (',
    linkRun(ANTHROPIC_BATCH_URL, 'Batch limitations'),
    '). Multi-turn requests, thinking, and client tools are supported. Merlin’s host proxy runtime that performs this translation is under construction.',
  ),
  p(
    'Zero data retention: Batch is not ZDR-eligible and retains batch data for 29 days (',
    linkRun(ANTHROPIC_BATCH_URL, 'Batch data retention'),
    '). Operators with a zero-data-retention requirement should declare Live for review in their policy.',
  ),
];

const acSensitivityDisclosure = disclosure('ac-sensitivities', 'Batch cache and queue sensitivities', [
  prose('ac-sensitivities-prose', [
    p(
      'Wave-lineage honesty: the model gives each review wave its own prefix lineage key, so waves never read each other’s cache across ',
      timeRun(REVIEW_SHAPE.waveGapSeconds),
      ' gaps. The tuned review target declares 1h cache writes so shared rubric cache can survive queue and execution delays per Anthropic guidance. With wave-isolated lineages, a 5m Batch review target prices ',
      usd4(PR_REVIEW_RUNS.batchFiveMinReview.roles.batch.usd),
      ' against 1h at ',
      usd4(TUNED.roles.batch.usd),
      ' (four wave-start writes either way) and a session total of ',
      usd4(PR_REVIEW_RUNS.batchFiveMinReview.total),
      ' against ',
      usd4(TUNED.total),
      '.',
    ),
  ]),
], 'Wave isolation and TTL sensitivity');

export const apiClassChapter = (): NestedElement => chapter('api-class', 'Defer review waves to Batch.', [
  prose('ac-intro', acIntroBlocks),
  prose('ac-rules', acRulesBlocks),
  acSensitivityDisclosure,
]);

export { modelFitChapter, cacheTtlChapter };
