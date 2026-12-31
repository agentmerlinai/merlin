import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface } from '@merlin/surface/source';
import {
  COLD_COMPARISON, COLD_REPAIR_SHARE, COST_TOTALS, PRICES, PUBLISHED_BATCH, PUBLISHED_MIX, PUBLISHED_RUNS, WORKLOAD_RESULTS,
} from '../../data/batch-simulation';
import { CATALOG_DATE, DEFAULT_PROFILE, profileById, type ProviderProfile } from '../../data/batch-catalog';
import { STEPS, formatCoeff, formatNumber, formatPercent, formatUsd } from '../../data/batch-workloads';
import {
  DEFAULT_WIRE_MIN_MARGIN, GAP_WINDOW, PRIOR_GAP_BAND_EDGES, CADENCE_BAND_EDGES,
  WIRE_GAP_EDGES_SECONDS, WIRE_GAP_SCHEMA_VERSION, WIRE_POOL_SWITCH_KAPPA, WIRE_ROLLOUT_STEPS, WIRE_BASE_POLICY_HORIZON,
  wireCandidates, type WireActionCandidate, type WireGapModelData,
} from '../../data/wire-router';
import { DEFAULT_PRIOR_STRENGTH } from '../../data/wire-gap-learn';
import { tierOf } from '../../data/wire-eval';
import { wireGapModelFromData } from '../../data/wire-router';
import priorJson from '../../data/wire-gap-prior.json';
import { dateRun, formatTimeModel, formatTimeText, linkRun, mathRun, timeRun, timeSeriesRuns, type Runs } from '../../surfaces/inline';
import { callout, math, paragraph, prose, section, table, type TableRows } from '../runtime-helpers';
import {
  benchmarkRow, meanSavingsPct, kappa0OpenAi3hMean, WIRE_BENCHMARK_PRICING_DATE, WIRE_BENCHMARK_PRIOR_N, WIRE_KAPPA_SENSITIVITY_OPENAI_3H,
  meanWarmingPct, totalWarmCount, totalWarmSpendUsd, type WireSliceId, type WireWarmingVariantId,
} from './wire-gap-benchmarks';
import { DEFAULT_WARMING_CONFIG } from '../../data/wire-warming';

/* Plain-language guide to wire-gap: problem and intuition first, then the full
   math with a line-by-line reading, a runnable lab on the shared evaluator, and
   zero-shot LODO results with negative cells disclosed. Algorithm constants come
   from wire-router.ts; benchmark figures reduce wire-gap-benchmarks.ts rows. */

type DetailEntry = NonNullable<SurfaceComponentProps['Diagram']['details']>[number];

const OAI_ID = 'openai-gpt-6.3-astra';
const ANT_ID = 'anthropic-sonnet-5.6';
const GEM_ID = 'gemini-carbon';
const BENCHMARK_IDS = [OAI_ID, ANT_ID, GEM_ID] as const;
const BENCHMARK_PROFILES = BENCHMARK_IDS.map(profileById);
const WIRE_SLICE_IDS: readonly WireSliceId[] = ['cc-fi16', 'codex-fi16', 'pi-fi16', 'pi-local'];

const priorData = priorJson as unknown as WireGapModelData;
const { model: PRIOR_MODEL, counts: PRIOR_COUNTS, config: PRIOR_CONFIG } = wireGapModelFromData(priorData);
const SOURCE_GLOBAL_TERM_PCT = formatPercent(PRIOR_COUNTS.globalTerm / PRIOR_COUNTS.globalN, 2);
const PRIOR_TOTAL_SESSIONS = priorData.provenance.sources.reduce((a, s) => a + s.sessions, 0);

const fmtInt = (n: number): string => n.toLocaleString('en-US');
const signedPct = (v: number, digits = 2): string =>
  `${v > 0.000001 ? '+' : v < -0.000001 ? '−' : ''}${Math.abs(v).toFixed(digits)}%`;
const pairPct = (all: number, test: number): string => `${signedPct(all)} all / ${signedPct(test)} test`;
const formatTtl = (sec: number): string => formatTimeText({ kind: 'duration', seconds: sec });

const fullFeatureCells = 2 * (PRIOR_GAP_BAND_EDGES.length + 1) * (CADENCE_BAND_EDGES.length + 1);
const allBackoffCells = fullFeatureCells + 2 * (PRIOR_GAP_BAND_EDGES.length + 1) + 2 + 1;

const bandRangeRuns = (edges: readonly number[], index: number): Runs => {
  if (index === 0) return ['under ', timeRun(edges[0]!)];
  if (index >= edges.length) return [timeRun(edges[edges.length - 1]!), ' or more'];
  return [timeRun(edges[index - 1]!), ' to ', timeRun(edges[index]!)];
};
const allBandMeaningRuns = (edges: readonly number[]) => ({
  runs: Array.from({ length: edges.length + 1 }, (_, i) => i).flatMap((i) => [
    ...(i > 0 ? [' · '] : []),
    `${i}: `,
    ...bandRangeRuns(edges, i),
  ]),
});

const writeOf = (profile: ProviderProfile, c: WireActionCandidate) => {
  const tier = tierOf(profile, c.route)!;
  const w = tier.cache.writes.find((x) => x.id === c.writeId) ?? tier.cache.writes[0];
  const s = c.staticWriteId ? tier.cache.writes.find((x) => x.id === c.staticWriteId) : undefined;
  return { tier, write: w, staticWrite: s };
};

const candidateLabel = (profile: ProviderProfile, c: WireActionCandidate): string => {
  const { tier, write, staticWrite } = writeOf(profile, c);
  const base = tier.label;
  if (!write) return base;
  if (staticWrite && staticWrite.id !== write.id) return `${base} · static ${formatTtl(staticWrite.ttlSeconds)} + tail ${formatTtl(write.ttlSeconds)}`;
  const short = tier.cache.writes[0];
  const tag = write.id === short?.id ? `default ${formatTtl(write.ttlSeconds)}` : formatTtl(write.ttlSeconds);
  return `${base} · ${tag} write`;
};

const candidateMatrixRows = BENCHMARK_PROFILES.flatMap((profile) =>
  wireCandidates(profile, { includeStaticMixed: true }).candidates.map((c) => {
    const { tier, write, staticWrite } = writeOf(profile, c);
    const pool = tier.cachePool ?? 'shared';
    const writeCell = staticWrite && staticWrite.id !== write?.id
      ? { runs: ['static ', timeRun(staticWrite.ttlSeconds), ` at ${formatCoeff(staticWrite.multiplier)}× input / tail `, timeRun(write.ttlSeconds), ` at ${formatCoeff(write.multiplier)}×`] }
      : write
        ? { runs: [timeRun(write.ttlSeconds), ` at ${formatCoeff(write.multiplier)}× input`] }
        : 'tier default';
    return [
      profile.model,
      candidateLabel(profile, c),
      { code: pool },
      writeCell,
      { runs: [timeRun(tier.typicalWaitSeconds), tier.freezeWhileWaiting ? ' (VM frozen)' : ' (live)'] },
    ];
  }),
);

const POOL_ROW_SPECS = [
  { id: OAI_ID, pool: 'shared' }, { id: OAI_ID, pool: 'openai-batch' }, { id: OAI_ID, pool: 'openai-background' },
  { id: ANT_ID, pool: 'shared' }, { id: GEM_ID, pool: 'shared' },
];
const POOL_TOPOLOGY_ROWS = POOL_ROW_SPECS.map(({ id, pool }) => {
  const profile = profileById(id);
  const cands = wireCandidates(profile, { includeStaticMixed: false }).candidates;
  const routes = [...new Set(cands.filter((c) => (tierOf(profile, c.route)!.cachePool ?? 'shared') === pool).map((c) => tierOf(profile, c.route)!.label))];
  const firstTier = profile.tiers.find((t) => (t.cachePool ?? 'shared') === pool)!;
  const writeRuns: Runs = firstTier.cache.writes.flatMap((w, i) => [
    ...(i > 0 ? [', '] : []),
    timeRun(w.ttlSeconds),
    ` at ${formatCoeff(w.multiplier)}× input`,
  ]);
  const batchTiers = profile.tiers.filter((t) => (t.cachePool ?? 'shared') === pool && t.freezeWhileWaiting);
  const waits = batchTiers.map((t) => t.typicalWaitSeconds);
  const minWait = Math.min(...waits);
  const maxWait = Math.max(...waits);
  const waitSuffix = ' (catalog range; LODO overrides Batch, plus 8h Background in 3h only)';
  const waitRuns: Runs = minWait === maxWait
    ? [timeRun(minWait), waitSuffix]
    : [timeRun(minWait), '–', timeRun(maxWait), waitSuffix];
  const waitCell = batchTiers.length > 0 ? { runs: waitRuns } : 'Synchronous live API';
  return [profile.model, { code: pool }, routes.join(' · '), { runs: [...writeRuns, ` (min ${fmtInt(firstTier.cache.minTokens)} tokens)`] }, waitCell];
});

const STEP_BY_ID = (id: string) => STEPS.find((s) => s.id === id)!;
const repair = STEP_BY_ID('repair-tests');
const ESTIMATE = PUBLISHED_MIX;
const taskCount = PUBLISHED_RUNS.toLocaleString('en-US');

const COST_ROWS = WORKLOAD_RESULTS.map((row) => {
  const steps = STEPS.filter((step) => step.workload === row.id);
  const tool = `${Math.min(...steps.map((s) => s.toolSeconds))}–${Math.max(...steps.map((s) => s.toolSeconds))}s`;
  const cache = `${formatPercent(Math.min(...steps.map((s) => s.liveCache)), 0)}–${formatPercent(Math.max(...steps.map((s) => s.liveCache)), 0)}`;
  return [row.label, `tool ${tool} · live cache ${cache}`, formatUsd(row.liveOnly), formatUsd(row.batchOnly), formatUsd(row.automatic), formatPercent(row.savingVsLive)];
});
const RATE_ROWS = [
  ['Ordinary input', formatUsd(PRICES.live.input), formatUsd(PRICES.batch.input)],
  ['Cache read', formatUsd(PRICES.live.cacheRead), formatUsd(PRICES.batch.cacheRead)],
  ['Short cache write', formatUsd(PRICES.live.cacheWrite), formatUsd(PRICES.batch.cacheWrite)],
  ['Output', formatUsd(PRICES.live.output), formatUsd(PRICES.batch.output)],
];

/* TeX for the rollout math below. Constants interpolate from wire-router so
   the typeset numbers cannot drift from the engine; the compiler renders
   strict mode at generate time, so a bad expression fails the build. */
const RECREATE_TEX = String.raw`\mathrm{recreatePremium} = \max(0,\ C_{\mathrm{miss\_base}} - C_{\mathrm{hit\_base}}) \qquad \text{[live baseline next-turn costs]}`;
const SWITCH_TEX = String.raw`\mathit{s}(\mathrm{from}, \mathrm{to}) = \begin{cases} 0 & \text{if } \mathrm{from} = \mathrm{to} \\ \kappa \times \mathrm{recreatePremium} & \text{if } \mathrm{from} \neq \mathrm{to} \end{cases} \qquad \left[\kappa = ${WIRE_POOL_SWITCH_KAPPA}\right]`;
const ECOST_TEX = String.raw`\mathbb{E}[C_{\mathrm{next}}(j)] = (1 - m_j) \times C_{\mathrm{hit}_j} + m_j \times C_{\mathrm{miss}_j}`;
const MJ_TEX = String.raw`\text{where } m_j = P\left(G > \max(0,\ R_{\mathrm{pool}} - \mathrm{queueWait}_j)\right)`;
const MU_TEX = String.raw`\mu(\mathrm{lives}, \mathrm{prev}, b) = \operatorname*{argmin}_j \left[ V_${WIRE_BASE_POLICY_HORIZON}(j,\ \mathrm{lives}[\mathrm{pool}_j] \mid b) + s(\mathrm{prev},\ \mathrm{pool}_j) \right]`;
const V_TEX = String.raw`V_${WIRE_BASE_POLICY_HORIZON}(j, R \mid b) = \sum_{r=0}^{${WIRE_BASE_POLICY_HORIZON - 1}} \frac{W_{b + r}}{W_{b}} \times \mathbb{E}[C_{\mathrm{next}}(j) \mid R \text{ after } r \text{ turns}]`;
const Q_TEX = String.raw`Q(i) = \mathrm{costNow}_i + s(\mathrm{incumbentPool},\ \mathrm{pool}_i) + \sum_{r=1}^{${WIRE_ROLLOUT_STEPS}} W_{r} \times \bigl(C_{\mu}(r) + s(\mathrm{pool}_{\mu,r-1},\ \mathrm{pool}_{\mu,r})\bigr) + \left[ \frac{W_{${WIRE_ROLLOUT_STEPS + 1}}}{\max(h_{${WIRE_ROLLOUT_STEPS}},\ 0.01)} \right] \times C_{\mu}(\mathrm{end})`;
const W_TEX = String.raw`W_{r} = \prod_{k=0}^{r - 1} \left(1 - h_{k}\right), \qquad W_{0} = 1`;
const LIFE_USED_TEX = String.raw`\mathrm{life}_{\mathrm{next}}(\mathrm{pool}_a) = \begin{cases} (1 - m) \times \max(\mathrm{floorLife}_a,\ \mathrm{aged}) + m \times \max(\mathrm{freshLife}_a,\ \mathrm{aged}) & \text{pool } a \text{ used} \\ \max(0,\ R_{\mathrm{pool}} - \mathrm{wallAdvance}_a) & \text{other pool} \end{cases}`;
const AGED_TEX = String.raw`\mathrm{aged} = R_{\mathrm{pool}} - \mathrm{wallAdvance}_a, \qquad \mathrm{wallAdvance}_a = \mathrm{queueWait}_a + \mathrm{durSec}_a + \mathbb{E}[G]`;

const GATE_CODE = `const base = evals[opts.baselineIndex]!;
let best = 0;
for (let i = 1; i < scores.length; i += 1) if (scores[i]! < scores[best]!) best = i;
const bLife = Math.max(0, base.poolLivesAfterSec[base.poolIndex]! - base.queueWaitSec);
const turnCost = expectedTurnCostUsd(base, opts.missProbAtLife(bLife));
const ref = bestOnPool(evals, scores, opts.incumbentPool, opts.baselineIndex);
const gate = scores[ref]! - opts.margin * turnCost - 1e-12;
return { scores: [...scores], bestIndex: best, refIndex: ref, turnCostUsd: turnCost, gateScoreUsd: gate, chosenIndex: best !== ref && scores[best]! < gate ? best : ref };`;

const SURV_TEX = String.raw`S_c(k) = \frac{(\#\ \mathrm{gaps} \geq \mathrm{edge}_k\ \text{in cell } c)}{n_c} \qquad \text{[suffix sum, non-terminal gaps]}`;
const SHRINK_TEX = String.raw`S_c(k) = \min_{j \leq k} \left[ \frac{n_c \times S_{\mathrm{raw}_c}(j) + N_{\mathrm{prior}} \times S_{\mathrm{parent}}(j)}{n_c + N_{\mathrm{prior}}} \right]`;
const PRIOR_N_TEX = String.raw`N_{\mathrm{prior}} = ${PRIOR_CONFIG.priorN} \qquad \text{[the root cell uses its own histogram]}`;
const MT_TEX = String.raw`\mathit{m}(t) = P(G > t), \qquad P(\mathrm{survive}) = P(G \leq t) \approx 1 - m(t)`;
const EG_TEX = String.raw`\mathbb{E}[G] = \int P(G > t)\, dt \qquad \text{[trapezoid over the edges below, plus the tail rectangle]}`;
/* The percent sign is a TeX comment; escape it for math mode only. */
const GLOBAL_TERM_TEX = SOURCE_GLOBAL_TERM_PCT.replace('%', '\\%');
const TERM_TEX = String.raw`p_{\mathrm{term, tr}} = \frac{\mathrm{term}_{\mathrm{tr}} + N_{\mathrm{prior}} \times g_{\mathrm{global}}}{\mathrm{n}_{\mathrm{tr}} + N_{\mathrm{prior}}}, \qquad g_{\mathrm{global}} = ${GLOBAL_TERM_TEX}`;
const TURN_HAZARD_TEX = String.raw`h_{\mathrm{tr}, b} = \frac{\mathrm{term}_{\mathrm{tr}|b} + N_{\mathrm{prior}} \times p_{\mathrm{term, tr}}}{\mathrm{n}_{\mathrm{tr}|b} + N_{\mathrm{prior}}}, \qquad b \in \{0\text{–}3,\ 4\text{–}15,\ 16\text{–}63,\ 64+\}`;

const AVG = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const meanWall = (scenario: 'b600' | '3h', profileId: string, key: 'liveDefault' | 'batchDefault' | 'wireGap') =>
  AVG(WIRE_SLICE_IDS.map((sl) => benchmarkRow(scenario, sl, profileId)[key].meanWallHours));

const MEAN_SUMMARY_ROWS = BENCHMARK_IDS.map((pid) => {
  const label = pid === OAI_ID ? 'OpenAI · GPT-6.3 Astra' : pid === ANT_ID ? 'Anthropic · Sonnet 5.6' : 'Google · Gemini Carbon';
  const b6w = pairPct(meanSavingsPct('b600', pid, 'wire-gap'), meanSavingsPct('b600', pid, 'wire-gap', 'test'));
  const b6b = pairPct(meanSavingsPct('b600', pid, 'batch-default'), meanSavingsPct('b600', pid, 'batch-default', 'test'));
  const h3w = pairPct(meanSavingsPct('3h', pid, 'wire-gap'), meanSavingsPct('3h', pid, 'wire-gap', 'test'));
  const h3b = pairPct(meanSavingsPct('3h', pid, 'batch-default'), meanSavingsPct('3h', pid, 'batch-default', 'test'));
  return [label, b6w, b6b, h3w, h3b];
});

const DETAIL_ROWS = (['b600', '3h'] as const).flatMap((scen) =>
  BENCHMARK_IDS.flatMap((pid) =>
    WIRE_SLICE_IDS.map((sl) => {
      const r = benchmarkRow(scen, sl, pid);
      const wg = r.wireGap;
      const bd = r.batchDefault;
      return [
        timeRun(scen === 'b600' ? 600 : 10_800),
        r.sliceLabel,
        profileById(pid).model,
        pairPct(wg.savingsAllPct, wg.savingsTestPct),
        pairPct(bd.savingsAllPct, bd.savingsTestPct),
        `${formatPercent(wg.hitRate, 1)} hit · ${formatNumber(wg.meanWallHours, 1)}h wall (live ${formatNumber(r.liveDefault.meanWallHours, 1)}h)`,
      ];
    })),
);

const sliceSavingsRange = (scenario: 'b600' | '3h', pid: string, policy: 'wireGap' | 'batchDefault'): string => {
  const vals = WIRE_SLICE_IDS.map((sl) => benchmarkRow(scenario, sl, pid)[policy].savingsAllPct);
  return `${signedPct(Math.min(...vals))} to ${signedPct(Math.max(...vals))}`;
};

const TRAP_MEAN_BD_ALL = meanSavingsPct('3h', OAI_ID, 'batch-default');
const TRAP_MEAN_BD_TEST = meanSavingsPct('3h', OAI_ID, 'batch-default', 'test');
const TRAP_MEAN_K0_ALL = kappa0OpenAi3hMean('all');
const TRAP_MEAN_K0_TEST = kappa0OpenAi3hMean('test');
const kSensAt = (k: number) => WIRE_KAPPA_SENSITIVITY_OPENAI_3H.find((r) => r.kappa === k)!;
const KS_SHIP = kSensAt(WIRE_POOL_SWITCH_KAPPA), KS_CLIFF = kSensAt(0.3), KS_HIGH = kSensAt(1);
const TRAP_MEAN_WG_ALL = meanSavingsPct('3h', OAI_ID, 'wire-gap');
const TRAP_MEAN_WG_TEST = meanSavingsPct('3h', OAI_ID, 'wire-gap', 'test');
const TRAP_LIVE_WALL = meanWall('3h', OAI_ID, 'liveDefault');
const TRAP_BD_WALL = meanWall('3h', OAI_ID, 'batchDefault');
const TRAP_WG_WALL = meanWall('3h', OAI_ID, 'wireGap');
const LOCAL_PI_OAI_3H = benchmarkRow('3h', 'pi-local', OAI_ID).wireGap;
const FI16_PI_OAI_3H = benchmarkRow('3h', 'pi-fi16', OAI_ID).wireGap;
const GEM_3H = benchmarkRow('3h', 'cc-fi16', GEM_ID);
const LOCAL_PI_LIVE_3H_WALL = benchmarkRow('3h', 'pi-local', OAI_ID).liveDefault.meanWallHours;

const OAI_B6_WG_MEAN = meanSavingsPct('b600', OAI_ID, 'wire-gap');
const OAI_B6_BD_MEAN = meanSavingsPct('b600', OAI_ID, 'batch-default');
const ANT_B6_WG_MEAN = meanSavingsPct('b600', ANT_ID, 'wire-gap');
const ANT_B6_BD_MEAN = meanSavingsPct('b600', ANT_ID, 'batch-default');
const ANT_B6_WG_RANGE = sliceSavingsRange('b600', ANT_ID, 'wireGap');
const GEM_B6_WG_MEAN = meanSavingsPct('b600', GEM_ID, 'wire-gap');
const GEM_H3_WG_MEAN = meanSavingsPct('3h', GEM_ID, 'wire-gap');
const warmPair = (id: WireWarmingVariantId, policy: 'base' | 'warm'): string =>
  pairPct(meanWarmingPct(id, policy, 'all'), meanWarmingPct(id, policy, 'test'));
const warmDeltaPair = (id: WireWarmingVariantId): string =>
  `${signedPct(meanWarmingPct(id, 'warm', 'all') - meanWarmingPct(id, 'base', 'all'))} all / ${signedPct(meanWarmingPct(id, 'warm', 'test') - meanWarmingPct(id, 'base', 'test'))} test`;
const WARM_CFG = DEFAULT_WARMING_CONFIG;
const fmtUsd2 = (v: number): string => `$${v.toFixed(2)}`;

const DECISION_DETAILS: DetailEntry[] = [
  {
    key: 'wire', nodes: ['wire'],
    blocks: [paragraph("A request arrives on the wire — the exact moment Merlin sends it to the model provider. The pure-$ wire-gap router chooses two things for this request only: which API route to call (Live, Batch, Background, or Flex) and which cache write TTL to buy. The model itself never changes, and pure-$ wire-gap never sends extra requests just to warm a cache (a separate opt-in wire-gap-warm policy is measured below).")],
    fields: [
      { term: 'Code entry', detail: [{ code: 'wireCandidates(profile, opts)' }, ' — index 0 is always live default write'] },
      { term: 'Uses only wire facts', detail: 'Reads request timing and size; never peeks at future turn durations, outputs, or pauses' },
    ],
  },
  {
    key: 'feat', nodes: ['feat'],
    blocks: [{ kind: 'p', runs: ['To guess whether a cache will still be warm later, wire-gap describes how this session pauses: is this a user message or a tool step (trigger), how long was the last pause (', { code: 'priorGapBand' }, '), and what is the typical pause over the last 8 turns (', { code: 'cadenceBand' }, ')? Those three buckets look up the chance the next pause exceeds any given cache lifetime.'] }],
    fields: [
      { term: 'Code entry', detail: [{ code: 'wireGapFeatures' }, ' and ', { code: 'lookupMissProb' }, ' on the compiled model (wire-router.ts)'] },
      { term: 'Works out of the box', detail: 'Uses a baked prior trained offline; no training period on your own sessions required' },
    ],
  },
  {
    key: 'pools', nodes: ['pools'],
    blocks: [{ kind: 'p', runs: ['State is one remaining cache lifetime per physical pool (', mathRun('R_p'), '), not one per route. Live and Anthropic Batch share a pool in the catalog; OpenAI Batch and Background have their own separate pools. If a route makes the request wait in a queue, subtract that queue wait from ', mathRun('R_p'), ' at read time: life left when read starts is ', mathRun('\\max(0, R_p - \\mathrm{queueWait})'), '.'] }],
    fields: [
      { term: 'After a turn', detail: 'A hit refreshes life to at least the floor lifetime; a miss writes fresh life; older longer entries never shrink' },
      { term: "Unchosen pools", detail: "Simply age by wall-clock time elapsed: queue wait + turn duration + expected next pause" },
      { term: "Lineage-scoped life", detail: "Pool remaining life looks up only entries under this session lineage's cache keys (sessionPoolWallLifeSec / longestSessionEntry) — never another session's longest-lived entry" },
    ],
  },
  {
    key: 'mu', nodes: ['mu'],
    blocks: [paragraph(`For each candidate, estimate total cost as: what it costs now, plus any pool-switch charge, plus what a fixed reference playbook (base policy μ) would spend over the next ${WIRE_ROLLOUT_STEPS} turns. Every candidate is judged by the same follow-up playbook — comparing futures under one policy is what makes the comparison fair. μ itself keeps a chosen route for up to ${WIRE_BASE_POLICY_HORIZON} turns per decision so long cache writes pay off inside the simulation.`)],
    fields: [
      { term: 'Horizon', detail: `${WIRE_ROLLOUT_STEPS} simulated turns plus a geometric tail (tail weight capped at 100); μ decision horizon ${WIRE_BASE_POLICY_HORIZON} turns` },
      { term: 'Survival weight', detail: ['Rollout turn ', mathRun('r'), ' is weighted by ', mathRun('W_{r} = \\prod_{k<r}(1 - h_{k})'), ' with turn-indexed exit hazard ', mathRun('h_k'), ' (turn-band cells shrunk toward per-trigger pooled rate)'] },
    ],
  },
  {
    key: 'gate', nodes: ['gate'],
    blocks: [paragraph('Even if another pool looks slightly cheaper on paper, moving costs a cold-cache rebuild. So the router compares the global cheapest option (`best`) against the best option on the pool you are already warm on (`ref`). It switches pools only if `best` beats `ref` after paying the pool-hop charge and clearing an extra margin equal to margin × one baseline turn cost.')],
    fields: [
      { term: 'Reference (ref)', detail: 'Best-scoring allowed candidate on the incumbent pool (falls back to live default baseline)' },
      { term: 'Rule', detail: ['Pick best only when ', mathRun('\\mathrm{best} \\neq \\mathrm{ref} \\;\\wedge\\; \\mathrm{score}(\\mathrm{best}) < \\mathrm{score}(\\mathrm{ref}) - \\mathrm{margin} \\times \\mathrm{turnCost} - 10^{-12}')] },
    ],
  },
  {
    key: 'stay', nodes: ['stay'],
    blocks: [paragraph('When no rival pool clears the gate, stay on the incumbent pool — with the best option ON that pool, not blindly the default write TTL. If a longer write on your current pool scored better, that write TTL runs. Commit this turn and restart the solver fresh on the next request.')],
    fields: [
      { term: 'Only turn 1 executes', detail: ['Simulated steps ', mathRun(`r = 1..${WIRE_ROLLOUT_STEPS}`), ' are throwaway forecast and are re-planned next arrival'] },
    ],
  },
  {
    key: 'move', nodes: ['move'],
    blocks: [paragraph('When a rival pool clears the gate, run turn 1 on that route and write TTL, and record its pool as the new incumbent pool for the next decision. The κ switch charge is only a scoring penalty to prevent needless hops — providers never bill it. Because wire-gap optimizes dollars alone, it accepts long queue waits; the runtime freezes the VM to disk while waiting so the harness never times out.')],
    fields: [
      { term: 'Objective boundary', detail: 'Pure provider token/API dollars: no latency penalty, no deadline penalty (an optional session wait cap exists in the simulator only)' },
      { term: "Session memory", detail: "Tracks incumbent pool per session lineage. On a cold lineage with no readable cache entry yet, effective κ = 0 and margin = 0 (no warm incumbent to protect) and miss probability uses trigger-marginal survival, never the 0–15s prior-gap bucket" },
    ],
  },
];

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
          eyebrow: 'Runtime · traffic optimization & cost',
          title: 'wire-gap: cut token spend without losing your warm cache.',
          lead: `For every model request, wire-gap picks two things: which API route to call (Live, Batch, Background, or Flex) and which cache write TTL to buy. It never changes your model. It estimates each choice's cost now plus over the next ${WIRE_ROLLOUT_STEPS} turns on the caches it leaves warm — and only moves you off your current cache pool when savings clearly beat the cost of a cold start.`,
        },
        children: [],
      },

      section('same-agent', 'Why Batch traps routers', 'Caches live in separate pools, and they expire.', [
        prose('same-agent-prose', [
          paragraph('Think of a prompt cache as a warm workbench: reusing it (a cache read) is cheap, while setting it up again (a cache write) costs a surcharge on top of normal input. Different API routes can use separate workbenches — separate physical cache pools. Warming one pool does nothing for another. OpenAI keeps Live, Batch (`openai-batch`), and Background (`openai-background`) in three separate pools. Anthropic Live and Batch share one pool in the catalog, and Gemini Live, Flex, and Batch share implicit caching.'),
          { kind: 'p', runs: ['Cache entries also expire on a timer (TTL), and longer lifetimes cost more upfront. On GPT-6.3 Astra class rates, a ', timeRun(1800), ' write costs 1.25× ordinary input and a ', timeRun(43_200), ' write costs 2.5×, while a cache read is a small fraction of input. Vendors refresh clocks differently: OpenAI lifetimes are minimums (reading a ', timeRun(43_200), ' entry with a ', timeRun(1800), ' write does not reset it to ', timeRun(43_200), '), Anthropic ', timeRun(300), ' and ', timeRun(3600), ' lifetimes slide on reads, and Gemini implicit retention is modelled with a ', timeRun(86_400), ' planning seed, not a vendor guarantee.'] },
          paragraph('Combine separate pools with queue waits and a trap appears. With a 3-hour Batch queue and a 30-minute cache TTL, the cache expires long before the Batch job starts. Turn 1 looks cheap — Batch input and output are half price and no live write fee is paid. By turn 2 the Batch pool is cold again, and going back to Live means paying a cold live write fee. A router that only compares turn-1 prices falls in and keeps hopping or staying cold. The pool table shows which routes share which cache on the three benchmark models.'),
        ]),
        table('pool-topology-table', 'Physical cache pools across the three benchmark model profiles', ['Model', 'Cache pool id', 'Candidate routes in this pool', 'Write TTL options (cost vs input)', 'Queue wait model'], POOL_TOPOLOGY_ROWS),
        prose('batch-trap-story', [
          paragraph('wire-gap escapes with two safeguards. First, it scores each option by simulating the next 12 turns on that option\'s own cache clock, so rebuilding a durable live cache and reusing it is priced against future savings rather than judged on one turn. Second, it charges a switch penalty (κ) on every pool hop and demands a minimum extra margin before leaving a warm pool.'),
          { kind: 'p', runs: [`On the four OpenAI 3-hour-queue slices below, fixed Batch-only routing saves ${pairPct(TRAP_MEAN_BD_ALL, TRAP_MEAN_BD_TEST)} against Live default — a negative number, so it costs roughly ${formatNumber(1 + Math.abs(TRAP_MEAN_BD_ALL) / 100, 2)}× as much — and stretches mean session wall time from ${formatNumber(TRAP_LIVE_WALL, 2)}h to ${formatNumber(TRAP_BD_WALL, 1)}h. Shipped wire-gap (`, mathRun(`\\kappa = ${WIRE_POOL_SWITCH_KAPPA}`), `) saves ${pairPct(TRAP_MEAN_WG_ALL, TRAP_MEAN_WG_TEST)} at ${formatNumber(TRAP_WG_WALL, 1)}h mean wall time, with all four LODO slices positive on both all and test splits.`] },
        ]),
        table('gpt-3h-trap-table', `OpenAI GPT-6.3 Astra, 3h Batch queue — mean of 4 LODO slices (pricing ${formatTimeModel({ kind: 'instant', iso: WIRE_BENCHMARK_PRICING_DATE }).aria})`, ['Policy on OpenAI GPT-6.3 Astra (3h queue)', 'Savings vs live-default (all / test)', 'What happened'], [
          ['live-default (30m write, live pool)', '0.00% all / 0.00% test', `Baseline; mean session wall ${formatNumber(TRAP_LIVE_WALL, 2)}h`],
          ['batch-default (fixed Batch API)', pairPct(TRAP_MEAN_BD_ALL, TRAP_MEAN_BD_TEST), `Batch pool expires during each 3h wait; mean wall ${formatNumber(TRAP_BD_WALL, 1)}h`],
          ['wire-gap with κ = 0 (switch-charge sensitivity)', pairPct(TRAP_MEAN_K0_ALL, TRAP_MEAN_K0_TEST), `No cross-pool switch charge inside rollout (margin unchanged); saves less than κ = ${WIRE_POOL_SWITCH_KAPPA}`],
          [`wire-gap with κ = ${WIRE_POOL_SWITCH_KAPPA} (shipped)`, pairPct(TRAP_MEAN_WG_ALL, TRAP_MEAN_WG_TEST), `Switch charge + pool-consistent rollout; mean wall ${formatNumber(TRAP_WG_WALL, 1)}h`],
        ]),
      ], 'A 50% Batch discount only helps if the cache in that Batch pool is still warm when your request runs.'),

      section('routing', 'How a decision works', 'One decision point, six plain steps.', [
        { id: 'routing-figure', type: 'Diagram', props: { id: 'batch-routing', details: DECISION_DETAILS }, children: [] },
        {
          id: 'routing-numbered',
          type: 'NumberedList',
          props: {
            label: 'What wire-gap does between request arrival and route commit',
            items: [
              'Read the wire. Take request type (user message vs tool step), how long the last pause was, and the median of the last 8 pauses, plus the remaining life of each cache pool and which pool you are currently warm on. No instrumentation inside tools or prompts is needed.',
              'List the allowed options. Each option is one route plus cache write TTL settings: live default write (always index 0), live long write when distinct, a split static-prefix write when the prompt has a static prefix, and every deferred route on the profile (Batch, 2h/8h Background, Flex) plus a long-write Batch variant. Priority and Ultrafast tiers are excluded.',
              ['Price turn 1 and next turn on that route\'s pool. Use the real stateful pricing engine (', { code: 'priceStatefulTurn' }, ') on a cloned cache state per option, including queue wait for deferred routes, and compute the expected cost of the next turn given a cache hit vs a cache miss.'],
              [`Simulate one shared follow-up playbook (μ) ahead. For every option i, total score `, mathRun('Q(i)'), ` is cost now + pool-switch charge + a ${WIRE_ROLLOUT_STEPS}-turn simulation of μ weighted by session survival, plus a geometric tail. μ itself picks its next step by minimizing a ${WIRE_BASE_POLICY_HORIZON}-turn pinned cost plus switch charge.`],
              ['Apply the switch gate (Schmitt trigger). Find ', mathRun('\\mathrm{ref}'), ', the best option on the pool you are already on. Only switch pools if the overall best option beats ', mathRun('\\mathrm{ref}'), ' after already paying κ × cold-cache rebuild premium AND an extra margin of ', { code: `${DEFAULT_WIRE_MIN_MARGIN}` }, ' × one baseline turn cost.'],
              'Commit turn 1 only, then re-decide. Send the chosen route and write TTL, remember its pool as the incumbent pool, and throw away the simulated future turns. The next request arrival runs the whole calculation fresh.',
            ],
          },
          children: [],
        },
        {
          id: 'loop-metrics',
          type: 'DefinitionList',
          props: {
            variant: 'metric',
            label: 'Shipped constants and baked prior scale',
            items: [
              { term: ['Switch penalty ', mathRun(`\kappa = ${WIRE_POOL_SWITCH_KAPPA}`)], detail: `Every cross-pool move is charged ${WIRE_POOL_SWITCH_KAPPA} × the cost of rebuilding a cold live cache (a decision penalty, not a provider fee)` },
              { term: `Lookahead ${WIRE_ROLLOUT_STEPS} + ${WIRE_BASE_POLICY_HORIZON} turns`, detail: `Outer simulation runs ${WIRE_ROLLOUT_STEPS} turns; inner playbook μ commits each choice for ${WIRE_BASE_POLICY_HORIZON} turns to amortize long writes` },
              { term: ['Switch margin = ', { code: `${DEFAULT_WIRE_MIN_MARGIN}` }], detail: `Rival pool must beat best on current pool by ${formatPercent(DEFAULT_WIRE_MIN_MARGIN, 0)} of ONE baseline turn cost (horizon-invariant)` },
              { term: `${fmtInt(PRIOR_COUNTS.globalN)} prior turns`, detail: `Baked survival prior (schema ${WIRE_GAP_SCHEMA_VERSION}), ${PRIOR_MODEL.cellsBuilt} survival lookup keys, ${PRIOR_CONFIG.priorN} prior pseudo-samples per parent — runs zero-shot` },
            ],
          },
          children: [],
        },
      ], 'Everything happens when a request arrives on the wire, using only facts already known. Click any step in the diagram for details.'),

      section('gap-model', 'Predicting idle gaps', 'Will the cache still be warm at the next request?', [
        prose('gap-model-intro', [
          { kind: 'p', runs: ['Only one thing kills a cache entry: silence. Between two requests on the same session lineage there is an idle gap G — seconds from the previous response to the next request. Sometimes the next request never comes: that is a session end (terminal), counted separately from observed gaps. The model bins observed gaps into 16 edges from ', timeRun(0), ' to ', timeRun(43_200), ', placed on provider TTL boundaries (', timeRun(300), ', ', timeRun(1800), ', ', timeRun(3600), ') with fine resolution under a minute where tool steps cluster.'] },
          { kind: 'p', runs: ['Rather than memorize exact timestamps, wire-gap groups sessions into three simple buckets (bands) — like sorting weather into "calm" and "windy" instead of recording wind speed to three decimals: trigger (user vs tool), ', { code: 'priorGapBand' }, ' (last pause bucketed at ', timeRun(15), ', ', timeRun(300), ', ', timeRun(1800), '), and ', { code: 'cadenceBand' }, ' (median of the last 8 pauses bucketed at ', timeRun(30), ', ', timeRun(300), ').'] },
          { kind: 'p', runs: ['Here is the key distinction: ', { code: 'lookupMissProb(features, t)' }, ' returns the probability that a cache MISS happens — that is, that the next gap outlasts ', mathRun('t'), ' seconds of remaining cache life: ', mathRun('P(G > t)'), ', written ', mathRun('m'), '. It is NOT the chance of a cache hit. Cache hit probability is ', mathRun('1 - m'), '. If remaining life ', mathRun('t'), ' is zero or negative (cache already expired or killed by queue wait), ', mathRun('m = 1'), '. Longer life ', mathRun('t'), ' never increases ', mathRun('m'), '. Rare feature combinations borrow strength from broader buckets: if exact ', { code: 'trigger' }, ' + last-pause + ', { code: 'cadenceBand' }, ' was never seen in training, lookup falls back step by step to ', { code: 'trigger' }, ' + last-pause, then ', { code: 'trigger' }, ' alone, then the global curve.'] },
        ]),
        table('gap-feature-bands-table', 'The three pause features and their band thresholds', ['Feature', 'What it measures', 'Thresholds', 'Band meanings (index: range)', 'Band count'], [
          [{ code: 'trigger' }, 'What started this request', 'user vs tool', 'User-initiated turn vs tool-continuation call', '2'],
          [{ code: 'priorGapBand' }, 'Previous idle pause length', { runs: timeSeriesRuns(PRIOR_GAP_BAND_EDGES) }, allBandMeaningRuns(PRIOR_GAP_BAND_EDGES), String(PRIOR_GAP_BAND_EDGES.length + 1)],
          [{ code: 'cadenceBand' }, `Median of last ${GAP_WINDOW} idle pauses`, { runs: timeSeriesRuns(CADENCE_BAND_EDGES) }, allBandMeaningRuns(CADENCE_BAND_EDGES), String(CADENCE_BAND_EDGES.length + 1)],
          ['Combined lookup keys', 'Exact triple plus fallbacks', `${fullFeatureCells} exact combinations`, `${fullFeatureCells} full + ${2 * (PRIOR_GAP_BAND_EDGES.length + 1)} trigger-gap + 2 trigger + 1 global = ${allBackoffCells} total keys`, String(allBackoffCells)],
        ]),
        prose('gap-formula-edges', [{ kind: 'p', runs: ['Edges: ', ...timeSeriesRuns(WIRE_GAP_EDGES_SECONDS)] }]),
        math('gap-model-formula', SURV_TEX, 'Full math: survival curve, parent shrinkage and miss lookup (wire-router.ts)'),
        math('gap-math-shrink', SHRINK_TEX),
        math('gap-math-prior', PRIOR_N_TEX),
        prose('gap-formula-chain', [{ kind: 'p', runs: ['Backoff chain: full (', { code: 'trigger' }, ' | ', { code: 'priorGapBand' }, ' | ', { code: 'cadenceBand' }, ') → gap (', { code: 'trigger' }, ' | ', { code: 'priorGapBand' }, ') → tr (', { code: 'trigger' }, ') → all. Lookup: ', { code: 'interpEdge(survival[first existing key of the chain], t)' }, '; ', mathRun('t \\leq 0 \\to 1'), ', clamped to the curve range.'] }]),
        math('gap-math-mt', MT_TEX),
        math('gap-math-eg', EG_TEX),
        math('gap-math-term', TERM_TEX, 'Per-trigger pooled end rate (priorN shrinkage)'),
        math('gap-math-turn-hazard', TURN_HAZARD_TEX, 'Turn-indexed exit hazard after turn index in band b (bands 0–3, 4–15, 16–63, 64+)'),
        {
          id: 'gap-formula-plain',
          type: 'DefinitionList',
          props: {
            variant: 'term',
            label: 'How to read each line of the survival math',
            items: [
              { term: ['Raw survival ', mathRun('S_c(k)')], detail: 'In bucket c (n_c observed gaps), what fraction of gaps were at least edge k? Summing histogram bins from the longest edge backwards guarantees the curve never rises.' },
              { term: ['Shrinkage (', mathRun(`N_{\\mathrm{prior}} = ${PRIOR_CONFIG.priorN}`), ')'], detail: `Before trusting a sparse bucket, blend in ${PRIOR_CONFIG.priorN} pseudo-observations from its parent bucket, and take a running minimum across edges. A bucket with 10 samples mostly follows its parent; one with 10,000 mostly trusts itself.` },
              { term: 'Backoff chain: full → gap → tr → all', detail: ['Try exact (', { code: 'trigger' }, ', ', { code: 'priorGapBand' }, ', ', { code: 'cadenceBand' }, '); else (', { code: 'trigger' }, ', ', { code: 'priorGapBand' }, '); else trigger; else global all. Note fallback drops terms, while shrinkage blends each built cell toward its parent.'] },
              { term: [{ code: 'missProbAtLife(t)' }, ' vs hit rate'], detail: [mathRun('m(t) = P(\\text{next pause} > t)'), '. At ', mathRun('t = 0'), ' m is 1 (always misses). Between edges the lookup uses straight-line interpolation, clamped to the curve ends. Expected cache hit probability is ', mathRun('1 - m(t)'), '.'] },
              { term: 'Expected pause, pooled end rate and turn hazard', detail: [mathRun('\\mathbb{E}[G]'), ' is the integral of P(G > t), computed by trapezoid quadrature over the edges plus a tail rectangle. Pooled per-trigger end rate blends observed ends for this trigger with the global rate (', `${fmtInt(PRIOR_COUNTS.globalTerm)} ends / ${fmtInt(PRIOR_COUNTS.globalN)} arrivals = ${SOURCE_GLOBAL_TERM_PCT}`, '). For rollout survival weights, ', mathRun('h_k'), ' uses the turn-index band cell (from lineage turnIndex recorded per sample) shrunk with ', mathRun('N_{\\mathrm{prior}}'), ' toward the pooled trigger rate, so early-turn and late-session pauses carry their measured exit hazards.'] },
              { term: 'Cold start (no cache entry for this lineage)', detail: ['When the session lineage has no live pool entry at submission time, wire-gap uses ', { code: 'lookupTriggerSurvival(trigger, life)' }, ' (the trigger-marginal non-terminal gap curve, not the 0–15s band of priorIdleGapSec = 0) for rollout miss probability and sets effective ', { code: 'κ = 0' }, ' and ', { code: 'margin = 0' }, ' for that decision.'] },
            ],
          },
          children: [],
        },
        table('gap-prior-provenance-table', 'Where the baked prior came from (wire-gap-prior.json)', ['Source id', 'Dataset label', 'Observed turns', 'Sessions', 'Notes'], [
          ...priorData.provenance.sources.map((s): TableRows[number] => [{ code: s.id }, s.label, fmtInt(s.turns), fmtInt(s.sessions), 'Offline pretraining input (deduplicated)']),
          ['Baked prior totals', `schemaVersion ${WIRE_GAP_SCHEMA_VERSION} · split: ${priorData.provenance.split} · priorN ${PRIOR_CONFIG.priorN}`, fmtInt(PRIOR_COUNTS.globalN), fmtInt(PRIOR_TOTAL_SESSIONS), `${fmtInt(PRIOR_MODEL.cellsBuilt)} survival keys · ${fmtInt(PRIOR_COUNTS.globalTerm)} session ends (${SOURCE_GLOBAL_TERM_PCT} global); end rate by trigger: user ${formatPercent(PRIOR_COUNTS.termByTrigger.user.term / Math.max(1, PRIOR_COUNTS.termByTrigger.user.n), 2)}, tool ${formatPercent(PRIOR_COUNTS.termByTrigger.tool.term / Math.max(1, PRIOR_COUNTS.termByTrigger.tool.n), 2)}`],
        ]),
        {
          id: 'gap-finetune-details',
          type: 'Disclosure',
          props: { label: 'Optional local fine-tuning and schema version rule', meta: `priorStrength ${fmtInt(DEFAULT_PRIOR_STRENGTH)}` },
          children: [
            prose('gap-finetune-prose', [
              paragraph('The benchmark numbers on this page are zero-shot: no gap model is ever trained on the traffic it replays. The bundled wire-gap-prior.json pools FreeInference-16w and local Pi traces for production. For the cross-dataset test below, we instead use leave-one-dataset-out (LODO) priors: FreeInference slices are scored by a prior trained only on local Pi, and local Pi is scored by a prior trained only on FreeInference.'),
              { kind: 'p', runs: ['To adapt to your own fleet, wire-gap-learn.ts provides an online learner (', { code: 'OnlineWireGapLearner' }, ') and ', { code: 'fineTuneWireGapModelData' }, '. A local pause is only counted once it is observed — either the next request arrives or the session ends — so open pauses never bias the curve. Fine-tuning scales the prior histograms down by ', { code: 'priorStrength / priorGlobalN' }, ` (priorStrength defaults to ${fmtInt(DEFAULT_PRIOR_STRENGTH)} pseudo-samples) and adds local counts, adjusting `, { code: 'priorN' }, ' by the same factor so a small local sample can influence the prior rather than being drowned out.'] },
              { kind: 'p', runs: ['OnlineWireGapLearner also exposes an opt-in ', { code: 'expertBlendedModelSnapshot()' }, ": a causal two-expert blend of the full-backoff model and the trigger-marginal model whose weight updates prequentially from Brier scores at probe horizons before each new label is absorbed (monotone, immutable snapshots). That online blend is an installation-level option — the zero-shot LODO benchmark on this page does not use it and claims no LODO gain from it."] },
              { kind: 'p', runs: ['The schema version is ', { code: `${WIRE_GAP_SCHEMA_VERSION}` }, ' (per-sample turnIndex and sparse termByTurn counts). Changing the edge list, feature thresholds, the 8-pause cadence window, or the turn-band edges changes stored count semantics — bump ', { code: 'WIRE_GAP_SCHEMA_VERSION' }, ' on incompatible bin/count changes and retrain the prior; mismatched schema versions are rejected by ', { code: 'wireGapModelDataProblems' }, '.'] },
            ]),
          ],
        },
      ], 'A survival curve pre-trained on 1.75M turns answers one question: how likely is a pause to outlast a cache?'),

      section('candidates', 'Pricing the options', 'Every option priced by the real cache engine.', [
        prose('candidates-prose', [
          { kind: 'p', runs: ['A candidate is simply a route plus cache write settings for this request: ', { code: 'writeId' }, ' (write TTL class for the whole prompt) and optionally ', { code: 'staticWriteId' }, ' (a separate TTL for a static prompt prefix, used by static-mixed caching). ', { code: 'wireCandidates' }, ' only offers routes that exist on the provider profile. Index 0 is always Live with default write — it is the baseline for both the switch margin and the rebuild premium.'] },
          { kind: 'p', runs: ['To price an option without contaminating the other options, wire-gap clones the cache state and runs ', { code: 'priceStatefulTurn' }, ' on the clone. Deferred routes are priced at their actual start time after queue wait, because cache entries keep ageing while a request sits in a queue. After that turn, ', { code: 'nextCostHitUsd' }, ' prices one more turn assuming a cache hit and ', { code: 'nextCostMissUsd' }, ' assuming a cold miss. ', { code: 'freshLifeSec' }, ' is the life after a fresh write, and ', { code: 'floorLifeSec' }, ' is the refresh floor minus turn duration (for OpenAI 12h writes, a hit refreshes to at least 30 minutes rather than resetting 12 hours).'] },
          paragraph('During rollout, each pool\'s life is tracked as one expected wall-clock number per pool rather than tracking every individual cache entry. That mean-field approximation keeps 12-turn rollouts fast — well under a millisecond per request — and uses max(remaining, refreshed) so writing a shorter TTL never pretends to erase a longer-lived entry already in the pool.'),
        ]),
        table('candidate-matrix-table', 'Candidates returned by wireCandidates on the benchmark profiles (with a static prompt prefix)', ['Model', 'Candidate option', 'Cache pool', 'Write TTL and price multiplier', 'Catalog wait seed'], candidateMatrixRows),
      ], 'Candidates are route + write TTL pairs; only routes in the profile are offered, and Priority/Ultrafast tiers are excluded.'),

      section('rollout-hysteresis', 'Rollout and switch gate', 'Simulate one shared playbook ahead; do not switch pools for pocket change.', [
        prose('rollout-prose', [
          paragraph('Why not just pick the cheapest turn? A 12-hour write costs 2.5× input now and pays for itself later, while a cheap cold Batch turn can push cache rebuild costs onto later turns. And if each candidate plans the future with its own policy, scores stop being comparable because options are judged under different follow-up playbooks.'),
          paragraph('wire-gap instead uses rollout (Bertsekas\'s method): judge every candidate by what happens next if everyone follows the SAME reference playbook, called base policy μ. Think of μ as the same test driver behind the wheel of every car you test-drive. μ itself is patient: at each simulated step it picks the route with the lowest 6-turn pinned cost plus pool-switch charge — assuming it keeps that route for 6 turns so long write fees amortize — and pays κ on every pool hop inside the simulation.'),
          { kind: 'p', runs: ['Future turns are weighted by session survival to that step, ', mathRun('W_{r} = \\prod_{k<r}(1 - h_{k})'), ' from turn-indexed exit hazard ', mathRun('h_k'), ', so turns after a session likely ended do not count full price. The inner 6-turn pinned score μ uses relative weights ', mathRun('W_{b+r}/W_{b}'), '. After turn 12 a closed-form geometric tail sums remaining turns with weight ', mathRun('\\frac{W_{13}}{\\max(h_{12}, 0.01)}'), ': only the divisor is floored at ', { code: '0.01' }, ' (neither ', mathRun('h_{12}'), ' nor ', mathRun('W_{13}'), ' is changed), so the tail multiplier never exceeds 100. The tail multiplies ONLY the expected per-turn token cost ', mathRun('C_{\\mu}(\\mathrm{end})'), ' — never a one-time pool-switch charge (paying one switch fee on every tail turn would bill one move dozens of times). The 12 finite rollout steps and turn 1 do include each pool-switch charge once per move. A Schmitt margin deadband sits on top of κ at the final gate.'] },
          { kind: 'p', runs: ['Rollout feature progression: inside future μ steps, ', { code: 'priorGapBand' }, ' is not held at the initial observed pause — it mean-reverts toward the band of ', mathRun('\\mathbb{E}[G]'), ' (weight ', mathRun('1 - 2^{-offset}'), ' at future offset, rounded to the nearest integer band); exposed current-turn ', { code: 'missProbAtLife' }, ' stays at current features. Cold sessions skip progression and keep trigger-marginal miss lookups.'] },
        ]),
        table('symbol-glossary-table', 'Symbol glossary — every letter used in the formulas on this page', ['Symbol', 'Plain meaning', 'Units / default'], [
          [{ runs: [mathRun('Q(i)')] }, 'Expected total dollar cost of choosing candidate i now and following shared playbook μ afterwards', 'USD; lower is better'],
          [{ runs: [mathRun('G'), ' and ', mathRun('\\mathbb{E}[G]')] }, { runs: ['Random idle silence until the next request; ', mathRun('\\mathbb{E}[G]'), ' is its modelled average in seconds'] }, 'seconds'],
          [{ runs: [mathRun('m'), ' or ', mathRun('m_j')] }, { runs: ['Miss probability: chance the next pause outlasts available cache life; cache hit chance is ', mathRun('1 - m')] }, '0 to 1 (dimensionless)'],
          [{ runs: [mathRun('R_p'), ' and ', mathRun('t')] }, { runs: ['Pool ', mathRun('p'), ' remaining wall life (', mathRun('R_p'), '); effective read life ', mathRun('t = \\max(0, R_p - \\mathrm{queueWait})')] }, 'seconds'],
          [{ runs: [mathRun('\\mu'), ' (base policy μ)'] }, 'Fixed reference playbook: at each step picks candidate with lowest 6-turn pinned cost + switch charge', 'deterministic policy'],
          [{ runs: [mathRun(`V_{${WIRE_BASE_POLICY_HORIZON}}(j, R \\mid b)`), ' and ', mathRun('b')] }, { runs: ['Inner pinned cost of repeating candidate ', mathRun('j'), ' over ', String(WIRE_BASE_POLICY_HORIZON), ' turns given pool wall life ', mathRun('R'), ' at rollout offset ', mathRun('b'), '; survival weights ', mathRun('W_{b+r}/W_b')] }, 'seconds (R); turns (b)'],
          [{ runs: [mathRun('s(\\mathrm{from}, \\mathrm{to})'), ' and κ'] }, 'Decision penalty charged when simulation or turn 1 moves from one pool to another', `κ = ${WIRE_POOL_SWITCH_KAPPA} of rebuild premium`],
          [{ runs: [mathRun('\\mathrm{recreatePremium}')] }, { runs: ['Cost to rebuild a cold cache on baseline minus cost of a warm hit (', mathRun('\\max(0, C_{\\mathrm{miss}} - C_{\\mathrm{hit}})'), ')'] }, 'USD per cache rebuild'],
          [{ runs: [mathRun('h_{k}'), ' and ', mathRun('W_{r}')] }, 'Exit hazard on the gap after turn offset k (turn-band cell shrunk toward per-trigger pooled rate); W_r is survival to rollout turn r', `turn bands 0–3, 4–15, 16–63, 64+; global end ${SOURCE_GLOBAL_TERM_PCT}`],
          ['margin', 'Extra deadband a rival pool must beat beyond switch charge, scaled by one baseline turn cost', `default ${DEFAULT_WIRE_MIN_MARGIN} (${formatPercent(DEFAULT_WIRE_MIN_MARGIN, 0)})`],
        ]),
        math('rollout-math-recreate', RECREATE_TEX, 'Full math: switch penalty, pinned μ cost, Q(i) rollout and pool life updates (wire-router.ts)'),
        math('rollout-math-switch', SWITCH_TEX),
        math('rollout-math-ecost', ECOST_TEX),
        math('rollout-math-mj', MJ_TEX),
        math('rollout-math-mu', MU_TEX),
        math('rollout-math-v', V_TEX),
        math('rollout-math-q', Q_TEX, 'Q(i): C_μ(r) is expected per-turn token cost (no switch fee); pool_{μ,0} is candidate pool_i'),
        math('rollout-math-w', W_TEX, 'Rollout survival weights from turn-indexed exit hazard (0.01 floor only in tail denominator)'),
        math('rollout-math-life', LIFE_USED_TEX),
        math('rollout-math-aged', AGED_TEX),
        {
          id: 'kappa-formula-plain',
          type: 'DefinitionList',
          props: {
            variant: 'term',
            label: 'How to read the Q(i) and pool-life formulas as sentences',
            items: [
              { term: ['Switch penalty ', mathRun('s(\\mathrm{from}, \\mathrm{to})')], detail: `Moving pools costs ${WIRE_POOL_SWITCH_KAPPA} times the cold-cache rebuild premium (added to Q and to μ's internal choices); staying in the same pool costs 0. Providers do not bill this — it is a scoring penalty.` },
              { term: 'Expected next-turn cost', detail: [mathRun('E[C_{\\mathrm{next}}(j)]'), ' blends the warm-hit price and cold-miss price by miss chance ', mathRun('m_j'), ', where ', mathRun('m_j'), ' is looked up at life remaining after subtracting queue wait.'] },
              { term: ['Inner playbook ', mathRun('\\mu(\\mathrm{lives}, \\mathrm{prev}, b)')], detail: ['From current pool wall lives ', mathRun('R'), ' and the pool we last used, at rollout offset ', mathRun('b'), ' try every candidate assuming we repeat it for ', String(WIRE_BASE_POLICY_HORIZON), ' turns, add its switch penalty, and pick the cheapest pinned total weighted by ', mathRun('W_{b+r}/W_b'), ' with miss lookups at queue-net pool life and turn offset ', mathRun('b + r'), '.'] },
              { term: ['Outer score ', mathRun('Q(i)')], detail: `Pay candidate i's real turn cost now, plus your switch penalty if i is off your current pool, then simulate μ for ${WIRE_ROLLOUT_STEPS} turns starting from i's post-turn pool lives (each finite step pays C_μ plus its own switch s once; the capped tail beyond turn ${WIRE_ROLLOUT_STEPS} charges per-turn C_μ(end) only, never s).` },
              { term: 'Pool life update', detail: ['On the used pool: average hit-refreshed life (at least ', { code: 'floorLife' }, ') and miss-write life (', { code: 'freshLife' }, '), and never below aged remaining life. Unchosen pools just age down by ', { code: 'wallAdvance' }, ' = queue wait + turn duration + expected pause.'] },
            ],
          },
          children: [],
        },
        prose('hysteresis-prose', [
          { kind: 'p', runs: ['How the final gate works: ', { code: 'best' }, ' is the candidate with the lowest ', mathRun('Q(i)'), ' overall. ', { code: 'ref' }, ' is the best candidate on your current (incumbent) pool — NOT automatically the default write TTL. If a 12h write beats the 30m default on Live, ', { code: 'ref' }, ' is that 12h candidate, so you can change TTLs inside your current pool with zero cross-pool penalty. You only leave the current pool when ', mathRun('\\mathrm{score}(\\mathrm{best})'), ' beats ', mathRun('\\mathrm{score}(\\mathrm{ref})'), ' minus the margin.'] },
          { kind: 'p', runs: ['Why two barriers? The κ charge inside ', mathRun('Q'), ' already prices the rebuild risk inside the rollout. The extra margin (default ', { code: `${DEFAULT_WIRE_MIN_MARGIN}` }, ' × one expected baseline turn cost) is a clean noise filter on top, scaled by ONE turn cost rather than the whole 12-turn sum so lengthening the horizon never quietly makes switching easier. ', { code: 'turnCost' }, ' is evaluated at the live baseline candidate\'s own post-turn net life.'] },
        ]),
        { id: 'gate-code-block', type: 'CodeBlock', props: { title: 'Full math in code: wireGateFromScores in apps/web/src/data/wire-router.ts', code: GATE_CODE, language: 'ts', lineNumbers: true, surface: 'none' }, children: [] },
        table('refuted-alternatives-table', 'Pool-switch charge (κ) sensitivity on OpenAI 3h LODO mean savings', ['Alternative tested', 'Measured outcome', 'Why wire-gap does not use it'], [
          ['No pool-switch charge (κ = 0)', `OpenAI 3h mean savings ${pairPct(TRAP_MEAN_K0_ALL, TRAP_MEAN_K0_TEST)} vs ${pairPct(TRAP_MEAN_WG_ALL, TRAP_MEAN_WG_TEST)} at κ = ${WIRE_POOL_SWITCH_KAPPA}`, 'Removing cross-pool switch charge lowers OpenAI 3h savings; free pool hopping lets cold-batch stretches return'],
          ['Pool-switch charge κ = 1', `Train-only OpenAI 3h mean ${signedPct(KS_HIGH.trainSavingsPct)} vs ${signedPct(KS_SHIP.trainSavingsPct)} at κ = ${KS_SHIP.kappa}; mean wall ${formatNumber(KS_HIGH.meanWallHours, 1)}h vs ${formatNumber(KS_SHIP.meanWallHours, 1)}h and Claude Code slice ${signedPct(KS_HIGH.ccFi16SavingsAllPct)} vs ${signedPct(KS_SHIP.ccFi16SavingsAllPct)}`, 'Over-charging pool hops locks the router too hard: worse on train-only dollars, 3× session wall time, and near-zero Claude Code savings'],
          ['Larger κ = 0.3 sensitivity point', `OpenAI 3h mean savings ${pairPct(KS_CLIFF.savingsAllPct, KS_CLIFF.savingsTestPct)} vs ${pairPct(KS_SHIP.savingsAllPct, KS_SHIP.savingsTestPct)} at κ = ${KS_SHIP.kappa} (Claude Code slice ${signedPct(KS_CLIFF.ccFi16SavingsAllPct)} vs ${signedPct(KS_SHIP.ccFi16SavingsAllPct)})`, `Sharp local cliff between ${WIRE_POOL_SWITCH_KAPPA} and 0.3 (train-only ${signedPct(KS_CLIFF.trainSavingsPct)} vs ${signedPct(KS_SHIP.trainSavingsPct)}); ${WIRE_POOL_SWITCH_KAPPA} leads train-only over both 0.3 and 1.0`],
        ]),
        callout('pure-dollar-boundary', 'Pure dollar savings trade wall-clock time — on purpose.', [
          paragraph(`wire-gap is built for non-interactive agent factories where a task taking hours longer is fine as long as the provider bill drops. Its score has NO latency penalty and NO deadline penalty. Example: on the 3h-queue Gemini Carbon Claude Code slice it saves ${pairPct(GEM_3H.wireGap.savingsAllPct, GEM_3H.wireGap.savingsTestPct)}, while mean session wall time goes from ${formatNumber(GEM_3H.liveDefault.meanWallHours, 2)}h on Live default to ${formatNumber(GEM_3H.wireGap.meanWallHours, 1)}h (fixed Batch-only wall ${formatNumber(GEM_3H.batchDefault.meanWallHours, 1)}h).`),
          { kind: 'p', runs: ['The replay driver also supports an optional session wait cap (--session-wait-budget-sec, off by default) that filters candidates before scoring; that is a driver guardrail, not part of Q. Long queue waits only work when the harness does not time out: on deferred tiers the runtime freezes the VM to disk at turn boundaries and wakes it on reply (see ', linkRun('/runtime/freeze-and-resume/', 'Freeze & resume'), ' and ', linkRun('/runtime/queueing/', 'Queueing'), ').'] },
        ], 'warning'),
      ], 'Bertsekas rollout with a shared base policy μ for value; a κ switch charge plus a margin deadband for stability.'),

      section('cache-warming', 'Opt-in cache warming', 'Separate from pure-$ routing: pi-style warming priced and measured.', [
        prose('warming-prose', [
          paragraph('Pure-$ wire-gap itself never sends a warm request. Separately, the replay driver offers an opt-in policy wire-gap-warm that runs the same router on turns and, only after a Live turn on an explicit-cache tier, models pi-style cache warming. Every warm ping is executed through the real priceStatefulTurn cache-read refresh on the live pool and billed into total policy cost — never free TTL touches.'),
          { kind: 'p', runs: ["Gate and timer: a warm fires only when expected net savings clear the dollar threshold from pi: p_continue × C_miss − C_warm ≥ $", { code: `${WARM_CFG.minExpectedSavingsUsd}` }, " where C_miss = (cacheWriteRate − cacheReadRate) × prefixTokens is the extra cost of losing the next cache read, and C_warm is the real expected price of the warm read plus output. Default mode pi15 uses the flat continuation probability from pi (p = ", mathRun(`${WARM_CFG.idleContinueProb}`), ' idle; 1 streaming — per-session estimates did not beat that flat idle constant). An alternative model mode passes p_continue = 1 − h_0 (1 minus the turn-band exit hazard after the last real turn, held fixed across that warm chain); it requires a finite model probability and throws otherwise.'] },
          { kind: 'p', runs: ["Schedule and guards: timer at min(0.9 × TTL, TTL − 10s) after the last request start (Anthropic TTL clock starts at request start; chained from each warm start after that), capped by ", { code: `${WARM_CFG.maxIdleWarmAgeSec / 60}m` }, " idle / ", { code: `${WARM_CFG.maxStreamWarmAgeSec / 60}m` }, " streaming warm age, and never allowed to overlap the next observed real arrival (a 2s warm-execution margin guards sequencing; trailing idle warms up to the idle cap at lineage or session end are billed too). Preferred max_tokens is 0, falling back to 1 with streaming, forced tool choice, structured outputs, or --warming-max-tokens-one. Guards skip non-live/frozen routes, implicit-only cache tiers, and fixed thinking budget_tokens (which sits in the cache key). Warm reads count toward warmCount/warmCostUsd and billed costUsd, never toward fake real turns or real-turn token hit rate."] },
        ]),
        table('warming-lodo-table', 'Anthropic Sonnet 5.6 LODO mean savings (4 slices, all / test) vs unwarmed wire-gap', ['Policy variant and queue assumption', 'Mean savings all / test', 'Net change vs unwarmed wire-gap', 'Warm pings (4 slices sum)', 'Warm spend (4 slices sum)', 'Verdict'], [
          ['Unwarmed pure-$ wire-gap · 10m queue', warmPair('pi15-b600', 'base'), 'Baseline (0 warm pings)', '0', '$0.00', 'Unchanged default policy'],
          ['wire-gap-warm · pi15 default · 10m queue', warmPair('pi15-b600', 'warm'), warmDeltaPair('pi15-b600'), fmtInt(totalWarmCount('pi15-b600')), fmtUsd2(totalWarmSpendUsd('pi15-b600')), 'Net positive on test and all: driven mainly by Pi FI16 slice; CC and local Pi near zero'],
          ['wire-gap-warm · pi15 default · 3h queue', warmPair('pi15-3h', 'warm'), warmDeltaPair('pi15-3h'), fmtInt(totalWarmCount('pi15-3h')), fmtUsd2(totalWarmSpendUsd('pi15-3h')), 'Small net positive; local Pi again executes 0 warms'],
          ['wire-gap-warm · model continuation p=1−h · 10m queue', warmPair('model-b600', 'warm'), warmDeltaPair('model-b600'), fmtInt(totalWarmCount('model-b600')), fmtUsd2(totalWarmSpendUsd('model-b600')), 'About the same mean gain as pi15 for ~3× the warm spend — pi15 stays default'],
          ['Streaming-prior sensitivity (p=1, 60m cap) · 10m queue', warmPair('stream-b600', 'warm'), warmDeltaPair('stream-b600'), fmtInt(totalWarmCount('stream-b600')), fmtUsd2(totalWarmSpendUsd('stream-b600')), 'Net negative: assuming p=1 on recorded pauses over-warms windows that do not return in time'],
        ]),
        callout('warming-limits-callout', 'Why warming gains are bounded on top of a pure-$ router.', [
          paragraph('Two structural limits cap bolt-on warming gains. First, pure-$ wire-gap already avoids sitting on an expiring 5m Live cache during long pauses: it often routes those turns to Batch or writes a 1h TTL entry. A 1h entry timer of 54m lies outside the 30m idle warm-age cap — and that entry survives the whole 30m window on its own anyway. Second, the flat p = 0.15 idle break-even needs roughly a 200k+ token prompt on Sonnet 5.6 rates to clear the $0.05 threshold, so smaller prompts are skipped (below-break-even). The result is real but modest on Anthropic 10m-queue LODO and slice-concentrated — which is why pure-$ wire-gap stays the shipped default and wire-gap-warm remains an opt-in simulator policy, not silent background spend.'),
        ]),
      ], 'Warming is a billed policy choice, never free cache touches — and opt-in because measured net gains are modest and slice-specific.'),

      section('lab', 'Interactive lab', 'Try the real router in your browser.', [
        prose('lab-intro', [
          { kind: 'p', runs: ['This lab runs the exact shared decision code used by the replay simulator (', { code: 'evaluateWireDecision' }, ' in ', { code: 'apps/web/src/data/wire-eval.ts' }, ', which calls ', { code: 'priceStatefulTurn' }, ', ', { code: 'wireCandidates' }, ', ', { code: 'scoreWireCandidate' }, ', and the ', { code: 'wireGateFromScores' }, ' Schmitt gate) with the baked prior bundled into the page. Every slider change re-prices every candidate and re-runs the 12-turn rollout live.'] },
          { kind: 'p', runs: ['What to try: (1) The default OpenAI 3h batch queue trap preset stays on warm Live even though Batch is cheaper on turn 1. Drag Batch queue wait down to 10 minutes and watch it switch into Batch once that pool can stay warm. (2) Load the Reclaim live pool preset with κ turned toward ', { code: '0' }, ' to compare 6-turn traces with and without the switch penalty. (3) Load Cold start (turn 1, no cache) to see effective κ and margin fall to 0 with trigger-marginal survival until a live cache entry exists. Lab ', mathRun('\\kappa'), ' and margin sliders only affect the lab; shipped defaults are ', mathRun(`\\kappa = ${WIRE_POOL_SWITCH_KAPPA}`), ' and ', mathRun(`\\mathrm{margin} = ${DEFAULT_WIRE_MIN_MARGIN}`), '.'] },
        ]),
        { id: 'wire-gap-lab-mount', type: 'Mount', props: { island: 'wire-gap-lab' }, children: [] },
      ], 'Real pricing, real rollout, real gate — re-computed on every input change.'),

      section('cost-results', 'Results and limits', 'Replay results — losing baselines and κ sensitivity left in.', [
        prose('lodo-results-prose', [
          { kind: 'p', runs: ['All wire-gap figures come from replaying recorded agent sessions at provider list prices dated ', dateRun(WIRE_BENCHMARK_PRICING_DATE), ', priced through ', { code: 'priceStatefulTurn' }, ', against each slice\'s Live default policy (', timeRun(300), ' writes for Anthropic, ', timeRun(1800), ' for OpenAI, implicit caching for Gemini). To prove the model generalizes to datasets it was not trained on, we use leave-one-dataset-out (LODO) priors (schema ', { code: `${WIRE_GAP_SCHEMA_VERSION}` }, '): FreeInference (FI16) slices are scored with a prior trained only on local Pi, and local Pi slices with a prior trained only on FI16. Shipped settings are used: ', mathRun(`\\mathrm{margin} = ${DEFAULT_WIRE_MIN_MARGIN}`), ', ', mathRun(`\\kappa = ${WIRE_POOL_SWITCH_KAPPA}`), ', priorN = ', { code: `${WIRE_BENCHMARK_PRIOR_N}` }, ', and no session wait budget cap.'] },
          { kind: 'p', runs: ['Two queue assumptions bracket cheap deferral: a ', timeRun(600), ' queue that overrides only Batch wait, and a ', timeRun(10_800), ' queue that overrides both Batch and 8h Background waits. 2h Background and Flex keep their catalog queue waits. Each cell averages savings vs Live default equally across the four traffic slices. All / test means all turns vs turns in the held-out 20% test sessions (sessions hashed 80/20 into train/test by session ID, not a last-20%-of-turns slice).'] },
        ]),
        table('lodo-mean-table', 'Mean savings vs live-default across 4 LODO slices (all turns / test %)', ['Profile', '10m queue · wire-gap', '10m queue · batch-only', '3h queue · wire-gap', '3h queue · batch-only'], MEAN_SUMMARY_ROWS),
        prose('lodo-reading', [
          paragraph(`OpenAI at 10m queue: wire-gap saves ${signedPct(OAI_B6_WG_MEAN)} on average (all turns) vs ${signedPct(OAI_B6_BD_MEAN)} for fixed Batch-only — it keeps cache hit rates near or above Live default while still taking Batch discounts where they pay.`),
          paragraph(`OpenAI at 3h queue: wire-gap saves ${pairPct(TRAP_MEAN_WG_ALL, TRAP_MEAN_WG_TEST)} (mean across slices) with per-slice savings from ${sliceSavingsRange('3h', OAI_ID, 'wireGap')} on all turns — all four slices positive on both all and test splits — versus ${pairPct(TRAP_MEAN_BD_ALL, TRAP_MEAN_BD_TEST)} for fixed Batch-only. Mean session wall time is ${formatNumber(TRAP_WG_WALL, 1)}h versus ${formatNumber(TRAP_LIVE_WALL, 2)}h on Live default.`),
          paragraph(`Anthropic at 10m queue: fixed Batch-only loses money badly (mean ${signedPct(ANT_B6_BD_MEAN)} across slices, near-zero cache hits in cold batch flows). wire-gap instead saves ${ANT_B6_WG_RANGE} per slice (mean ${signedPct(ANT_B6_WG_MEAN)}) by mixing live warmth with selective deferral.`),
          paragraph(`Gemini at 10m and 3h queues: because Live, Flex, and Batch share implicit cache and Batch/Flex cost 0.5×, wire-gap captures nearly the full half-price ceiling (mean ${signedPct(GEM_B6_WG_MEAN)} at 10m and ${signedPct(GEM_H3_WG_MEAN)} at 3h), holding ${formatPercent(GEM_3H.wireGap.hitRate, 1)} cache hit rate on its 3h Claude Code slice.`),
        ]),
        {
          id: 'lodo-full-disclosure',
          type: 'Disclosure',
          props: { label: 'All 24 LODO slice results, hit rates and wall times', meta: '4 slices × 3 profiles × 2 queue scenarios' },
          children: [
            table('lodo-slice-table', 'Per-slice LODO replay results vs live-default (all turns / held-out test %)', ['Queue assumption', 'Traffic slice', 'Profile', 'wire-gap all / test', 'Batch-only all / test', 'wire-gap hit rate · wall hours'], DETAIL_ROWS),
          ],
        },
        callout('lodo-limits-callout', 'Limits and honest caveats — pure-$ replay boundaries.', [
          paragraph(`OpenAI at 3h queue saves ${pairPct(TRAP_MEAN_WG_ALL, TRAP_MEAN_WG_TEST)} on average and all four LODO slices are positive on both all and test splits (including local Pi at ${pairPct(LOCAL_PI_OAI_3H.savingsAllPct, LOCAL_PI_OAI_3H.savingsTestPct)}), but its mean margin is still smaller than at 10m queue (${signedPct(OAI_B6_WG_MEAN)}) and its mean session wall time stretches to ${formatNumber(TRAP_WG_WALL, 2)}h versus ${formatNumber(TRAP_LIVE_WALL, 2)}h on Live default. FI16 Pi 3h test savings are ${signedPct(FI16_PI_OAI_3H.savingsTestPct)}. Pure-$ savings are not free latency: any interactive deployment must add its own wall-time budget.`),
          paragraph('These are replays of recorded sessions, not live vendor A/B tests. OpenAI Batch cache hits are best-effort in vendor docs and modelled from pool state here; Gemini 24h implicit retention is a planning assumption, not a guaranteed vendor lease; Claude Code subscription users often default to 1-hour cache writes, whereas the Anthropic baseline here uses 5-minute API-key defaults (compare against 1-hour defaults separately before quoting savings to a subscription user). Wall hours assume frozen VMs incur zero extra compute charges, and real vendors may throttle or rate-limit deferred queues differently from our fixed queue-wait assumptions. Changing queue waits or pricing dates will move the numbers.'),
        ], 'warning'),
        prose('cost-model-next', [
          { kind: 'p', runs: ['Need fleet sizing instead — RAM, disk, VM slots and snapshot rates? The queue planner below is a separate model from wire-gap. Its Auto route picker (', { code: 'chooseTurn' }, ' in ', { code: 'batch-estimation.ts' }, ') weighs queue waits, measured cache shares, deadline slack and a near-tie margin for workflow jobs; it does not run wire-gap\'s 12-step pool-life rollout.'] },
          { kind: 'p', runs: ['Once a request is deferred to a Batch queue, its frozen VM still needs somewhere cheap to wait. ', linkRun('/runtime/queueing/', 'Queueing'), ' covers slots and disk, and ', linkRun('/runtime/freeze-and-resume/', 'Freeze and resume'), ' explains why the harness never times out.'] },
        ]),
        table('cost-rates-table', `Token rates used by the workload estimator (${DEFAULT_PROFILE.model})`, ['Per million tokens', 'Live', 'Batch'], RATE_ROWS),
        {
          id: 'cost-assumptions',
          type: 'Disclosure',
          props: { label: 'Workload queue planner: reference mix and modelling assumptions', meta: `catalog ${formatTimeText({ kind: 'instant', iso: CATALOG_DATE })}` },
          children: [
            table('cost-results-table', 'Cost per 1,000 jobs by reference workload (queue estimator)', ['Workload', 'Measured pattern', 'Live only', 'Batch only*', 'Auto (expected)', 'Saving vs live'], COST_ROWS),
            prose('cost-method', [
              paragraph(`For ${taskCount} runs of ${DEFAULT_PROFILE.model}, the queue planner's Auto route costs ${formatUsd(COST_TOTALS.automatic)} versus ${formatUsd(COST_TOTALS.liveOnly)} for Live only (${formatPercent(COST_TOTALS.savingVsLive)} less). These are expected costs from the queue estimator, not wire-gap replay results. Batch-only is not screened for queue or deadline limits and may be infeasible.`),
              paragraph(`Stress case in the queue estimator — when warmth dies: if repair steps read only ${formatPercent(COLD_REPAIR_SHARE, 0)} of tokens from live cache instead of measured ${formatPercent(repair.liveCache, 0)}, fixed routes save ${formatPercent(COLD_COMPARISON.savingVsLive)} versus that colder live-only baseline.`),
              paragraph(`Host bounds from the queue model: RAM over time falls from ${formatNumber(ESTIMATE.liveRamHoursPer1000, 2)} to ${formatNumber(ESTIMATE.autoRamHoursPer1000, 2)} GiB·h per 1,000 runs. A typical Batch request waits ${formatNumber(PUBLISHED_BATCH.typicalWaitSeconds / 60, 0)} minutes in the model; Batch expiry is ${formatNumber((PUBLISHED_BATCH.expirySeconds ?? 0) / 3600, 0)} hours on this endpoint. VM sizing excludes the host OS, file cache and private file changes. External environments declared in a profile are driven by lifecycle hooks; their cost and RAM never enter this estimate.`),
              { kind: 'p', runs: ['The workload steps are templates. Their tokens and tool time spread across model turns, but every frozen request incurs a full provider wait and snapshot cycle. Turn counts and new-token shares are planning assumptions informed by ', linkRun('https://arxiv.org/html/2606.30560v1', 'TraceLab'), '. Catalog snapshot dated ', dateRun(CATALOG_DATE), '; exact endpoints, rate bands, cache rules and vendor sources are in the calculator rate details below.'] },
            ]),
          ],
        },
        prose('calculator-mount-intro', [
          paragraph('Adjust provider profile, workload preset, measured cache shares, tool speeds, and deferral waits to estimate cost and host use per workflow run with the queue planner. Open Tune assumptions for cache write share, host, and deferral details.'),
        ]),
        { id: 'calculator-mount', type: 'Mount', props: { island: 'runtime-calculator' }, children: [] },
      ], 'Validated LODO replay savings of wire-gap, its stated limits, and the separate fleet queue cost estimator.'),

    ],
  },
});

export default runtimeRouting;
