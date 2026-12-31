/* Pure model + deterministic trace driver for the wire-gap Decision-A lab.
   Calls the exact shared evaluateWireDecision engine on a real warmed CacheState
   and the baked gap prior. No React, DOM, clock, or randomness imports so server
   render and client hydration start from identical numbers. */
/* Direct pure-module import (no @merlin/ui barrel) keeps this model free of React/CSS runtime imports. */
import { formatTimeText } from '../../../../../packages/ui/src/components/Time/format.ts';
import { profileById, type ProviderProfile } from '../../data/batch-catalog.ts';
import { cloneCacheState, createCacheState, type CacheState } from '../../data/batch-estimation.ts';
import {
  DEFAULT_WIRE_EVAL_SETTINGS, evaluateWireDecision, evalWireTurn, type WireEvalSettings, type WireReplayTurn,
} from '../../data/wire-eval.ts';
import {
  DEFAULT_WIRE_MIN_MARGIN, GAP_WINDOW, WIRE_GAP_EDGES_SECONDS, WIRE_POOL_SWITCH_KAPPA, compileWireGapModel,
  type WireActionCandidate, type WireGapModel,
} from '../../data/wire-router.ts';
import { counts as priorCounts, config as priorConfig } from '../../data/wire-gap-prior.json';

export type WireLabProfileId = 'openai-gpt-6.3-astra' | 'anthropic-sonnet-5.6' | 'gemini-carbon';
export type WireLabPresetId = 'fast-loop' | 'long-suite' | 'batch-trap-3h' | 'reclaim-live' | 'cold-start';
export type WireLabInputs = {
  profileId: WireLabProfileId;
  presetId: WireLabPresetId;
  trigger: 'user' | 'tool';
  priorIdleGapSec: number;
  cadenceMedianSec: number;
  warmAgeSec: number;
  batchWaitSec: number;
  inputTokens: number;
  outputTokens: number;
  kappa: number;
  margin: number;
  /* True starts on an empty cache with no observed pauses (turn 1 cold start:
     trigger-marginal survival, kappa=0 and margin=0 in the engine). */
  coldStart: boolean;
};

export type WireLabPoolRow = {
  poolIndex: number;
  name: string;
  label: string;
  isIncumbent: boolean;
  isChosenPool: boolean;
  lifeAfterSec: number;
  queueWaitSec: number;
  netLifeSec: number;
  missProb: number;
};

export type WireLabScoreRow = {
  subIndex: number;
  candidateIndex: number;
  label: string;
  shortLabel: string;
  poolIndex: number;
  poolName: string;
  poolLabel: string;
  costNowUsd: number;
  switchNowUsd: number;
  rolloutUsd: number;
  totalQUsd: number;
  isChosen: boolean;
  isRef: boolean;
  isRawBest: boolean;
};

export type WireLabGate = {
  chosenLabel: string;
  rawBestLabel: string;
  refLabel: string;
  rawBestScoreUsd: number;
  refScoreUsd: number;
  chosenScoreUsd: number;
  gateScoreUsd: number;
  turnCostUsd: number;
  recreatePremiumUsd: number;
  hopSwitchChargeUsd: number;
  marginUsd: number;
  kappa: number;
  margin: number;
  switchedPool: boolean;
  overrodeRawBest: boolean;
};

export type WireLabTraceRow = {
  turn: number;
  chosenLabel: string;
  poolName: string;
  switchedPool: boolean;
  missProbAtArrival: number;
  costNowUsd: number;
  cumulativeCostUsd: number;
  queueWaitSec: number;
};

export type WireLabTraceRun = {
  label: string;
  kappa: number;
  rows: WireLabTraceRow[];
  totalCostUsd: number;
};

export type WireLabResult = {
  labels: string[];
  decision: ReturnType<typeof evaluateWireDecision>;
  poolRows: WireLabPoolRow[];
  scoreRows: WireLabScoreRow[];
  gate: WireLabGate;
  survival: { tSec: number; missProb: number }[];
  terminalProb: number;
  meanGapSec: number;
  trace: WireLabTraceRun[];
  referenceSubmittedMs: number;
  referenceQueueWaitSec: number;
};

export const LAB_BASE_MS = 1_800_000_000_000;
const DUR_MS = 12_000;
const SESSION_ID = 'wire-lab-session';
const LINEAGE_ID = 'wire-lab-lineage';
const TRACE_LENGTH = 6;
/* Deterministic multipliers on median cadence for future wire-clock silences. */
const TRACE_GAP_FACTORS = [0.7, 1.3, 0.9, 1.6, 1.1, 0.8] as const;

/* Named JSON imports let Rollup tree-shake top-level schemaVersion key out of
   client bundles (pages-static gate reserves 'schemaVersion' for docs model). */
const MODEL: WireGapModel = compileWireGapModel(priorCounts, priorConfig);

export const LAB_PROFILES: readonly { id: WireLabProfileId; label: string }[] = [
  { id: 'openai-gpt-6.3-astra', label: 'OpenAI GPT-6.3 Astra' },
  { id: 'anthropic-sonnet-5.6', label: 'Anthropic Claude Sonnet 5.6' },
  { id: 'gemini-carbon', label: 'Gemini Carbon' },
];

export const DEFAULT_LAB_INPUTS: WireLabInputs = {
  profileId: 'openai-gpt-6.3-astra',
  presetId: 'batch-trap-3h',
  trigger: 'tool',
  priorIdleGapSec: 600,
  cadenceMedianSec: 900,
  warmAgeSec: 120,
  batchWaitSec: 10_800,
  inputTokens: 80_000,
  outputTokens: 600,
  kappa: WIRE_POOL_SWITCH_KAPPA,
  margin: DEFAULT_WIRE_MIN_MARGIN,
  coldStart: false,
};

export const LAB_PRESETS: readonly { id: WireLabPresetId; label: string; patch: Partial<WireLabInputs> }[] = [
  {
    id: 'fast-loop', label: 'Fast tool loop (~25s)',
    patch: { profileId: 'openai-gpt-6.3-astra', coldStart: false, trigger: 'tool', priorIdleGapSec: 25, cadenceMedianSec: 25, warmAgeSec: 30, batchWaitSec: 600 },
  },
  {
    id: 'long-suite', label: 'Long test suite (~40m)',
    patch: { profileId: 'openai-gpt-6.3-astra', coldStart: false, trigger: 'tool', priorIdleGapSec: 2_400, cadenceMedianSec: 2_400, warmAgeSec: 2_100, batchWaitSec: 1_800 },
  },
  {
    id: 'batch-trap-3h', label: 'GPT 3h batch queue trap',
    patch: { profileId: 'openai-gpt-6.3-astra', coldStart: false, trigger: 'tool', priorIdleGapSec: 600, cadenceMedianSec: 900, warmAgeSec: 120, batchWaitSec: 10_800 },
  },
  {
    id: 'reclaim-live', label: 'Reclaim live pool',
    patch: { profileId: 'openai-gpt-6.3-astra', coldStart: false, trigger: 'tool', priorIdleGapSec: 120, cadenceMedianSec: 300, warmAgeSec: 300, batchWaitSec: 3_000 },
  },
  {
    id: 'cold-start', label: 'Cold start (turn 1, no cache)',
    patch: { profileId: 'openai-gpt-6.3-astra', coldStart: true, trigger: 'tool', priorIdleGapSec: 0, cadenceMedianSec: 600, warmAgeSec: 0, batchWaitSec: 600 },
  },
];

const POOL_LABELS: Record<string, string> = {
  shared: 'Shared pool',
  'openai-batch': 'Isolated batch pool',
  'openai-background': 'Background pool',
};
const poolLabel = (name: string): string => POOL_LABELS[name] ?? name;

/* Exact TTL durations via shared formatter (NBSP, `min` never bare `m`). */
const ttlText = (sec: number): string => formatTimeText({ kind: 'duration', seconds: Math.max(0, sec) });

const defaultWrite = (profile: ProviderProfile, route: WireActionCandidate['route'], writeId?: string) => {
  const tier = profile.tiers.find((t) => t.id === route);
  if (!tier || tier.cache.writes.length === 0) return undefined;
  return tier.cache.writes.find((w) => w.id === writeId) ?? tier.cache.writes[0];
};

/* Candidate label from tier route label + selected write TTL (static mix aware). */
export function candidateLabel(c: WireActionCandidate, profile: ProviderProfile): string {
  const tier = profile.tiers.find((t) => t.id === c.route);
  if (!tier) return c.route;
  const write = defaultWrite(profile, c.route, c.writeId);
  const staticWrite = c.staticWriteId ? defaultWrite(profile, c.route, c.staticWriteId) : undefined;
  if (c.writeEnabled === false) return `${tier.label} · read-only (no write)`;
  if (!write) return tier.label;
  if (write.id === 'implicit') return `${tier.label} · implicit`;
  if (staticWrite && staticWrite.id !== write.id) {
    return `${tier.label} · static ${ttlText(staticWrite.ttlSeconds)} / tail ${ttlText(write.ttlSeconds)}`;
  }
  return `${tier.label} · ${ttlText(write.ttlSeconds)} write`;
}

/* Compact bar label so SVG rows stay short and non-overlapping. */
export const shortCandidateLabel = (c: WireActionCandidate, profile: ProviderProfile): string => {
  const tier = profile.tiers.find((t) => t.id === c.route);
  if (!tier) return c.route;
  const write = defaultWrite(profile, c.route, c.writeId);
  const staticWrite = c.staticWriteId ? defaultWrite(profile, c.route, c.staticWriteId) : undefined;
  const tag = tier.id === 'live' ? 'Live' : tier.id === 'batch' ? 'Batch' : tier.id === 'flex' ? 'Flex' : tier.id === 'background2h' ? 'Bg2h' : 'Bg8h';
  if (!write || write.id === 'implicit') return `${tag} imp`;
  if (staticWrite && staticWrite.id !== write.id) return `Mix ${ttlText(staticWrite.ttlSeconds)}/${ttlText(write.ttlSeconds)}`;
  return `${tag} ${ttlText(write.ttlSeconds)}`;
};

const settingsOf = (inputs: WireLabInputs): WireEvalSettings => ({
  ...DEFAULT_WIRE_EVAL_SETTINGS,
  pricingDate: '2026-12-29',
  tierWaitSeconds: { ...DEFAULT_WIRE_EVAL_SETTINGS.tierWaitSeconds, batch: inputs.batchWaitSec },
});

const staticTokensOf = (inputTokens: number): number =>
  Math.max(0, Math.round(inputTokens / 2 / 512) * 512);

const turnOf = (inputTokens: number, outputTokens: number, startMs: number, trigger: 'user' | 'tool'): WireReplayTurn => ({
  session: SESSION_ID, lineageId: LINEAGE_ID, step: 0, startMs, endMs: startMs + DUR_MS,
  tot: Math.max(1, Math.round(inputTokens)), out: Math.max(0, Math.round(outputTokens)),
  diagCached: 0, staticPrefixTokens: staticTokensOf(inputTokens), mutation: null, mutationCause: null,
  stepTrigger: trigger, lcpTokensVsPrevSameSession: Math.max(1, Math.round(inputTokens)), harness: 'lab',
});

const seedGapsOf = (cadenceMedianSec: number): number[] => {
  const c = Math.max(5, cadenceMedianSec);
  return [c * 0.8, c, c * 1.2];
};

type WarmContext = { state: CacheState; readyMs: number; submittedMs: number; prevT: WireReplayTurn | null };

/* Warm the live pool once with a real live-default turn at LAB_BASE_MS. warmAgeSec
   is elapsed wire time after that turn's execution end. Cold start skips warming. */
const warmContextOf = (profile: ProviderProfile, inputs: WireLabInputs, settings: WireEvalSettings): WarmContext => {
  const state = createCacheState();
  if (inputs.coldStart) return { state, readyMs: LAB_BASE_MS, submittedMs: LAB_BASE_MS, prevT: null };
  const prevT = turnOf(inputs.inputTokens, inputs.outputTokens, LAB_BASE_MS, inputs.trigger);
  const warm = evalWireTurn(state, profile, 'live', prevT, null, LAB_BASE_MS, {}, settings);
  return { state, readyMs: warm.execEndMs, submittedMs: warm.execEndMs + inputs.warmAgeSec * 1_000, prevT };
};

const survivalPointsOf = (decision: ReturnType<typeof evaluateWireDecision>) => {
  const points: number[] = [];
  const edges = WIRE_GAP_EDGES_SECONDS;
  for (let i = 0; i < edges.length - 1; i += 1) {
    const lo = Math.max(1, edges[i]);
    const hi = edges[i + 1];
    if (hi <= lo) continue;
    for (let s = 0; s < 4; s += 1) points.push(Math.round(lo * (hi / lo) ** (s / 4)));
  }
  points.push(edges[edges.length - 1]);
  return [...new Set(points)].sort((a, b) => a - b).map((tSec) => ({ tSec, missProb: decision.missProbAtLife(tSec) }));
};

const poolRowsOf = (decision: ReturnType<typeof evaluateWireDecision>): WireLabPoolRow[] => {
  const chosen = decision.evals[decision.chosenIndex];
  const refQueue = chosen.queueWaitSec;
  return decision.poolTopology.pools.map((name, poolIndex) => {
    const lifeAfterSec = chosen.poolLivesAfterSec[poolIndex];
    const netLifeSec = lifeAfterSec - refQueue;
    return {
      poolIndex, name, label: poolLabel(name), isIncumbent: poolIndex === decision.incumbentPool,
      isChosenPool: poolIndex === chosen.poolIndex, lifeAfterSec, queueWaitSec: refQueue,
      netLifeSec, missProb: decision.missProbAtLife(Math.max(0, netLifeSec)),
    };
  });
};

const scoreRowsOf = (decision: ReturnType<typeof evaluateWireDecision>, profile: ProviderProfile): WireLabScoreRow[] => {
  const pools = decision.poolTopology.pools;
  const labels = decision.candidates.map((c) => candidateLabel(c, profile));
  const shortLabels = decision.candidates.map((c) => shortCandidateLabel(c, profile));
  return decision.allowedIndices.map((candidateIndex, subIndex) => {
    const ev = decision.subEvals[subIndex];
    const totalQUsd = decision.scores[subIndex];
    const switchNowUsd = decision.poolSwitchCostUsd(decision.incumbentPool, ev.poolIndex);
    const poolName = pools[ev.poolIndex];
    return {
      subIndex, candidateIndex, label: labels[candidateIndex], shortLabel: shortLabels[candidateIndex],
      poolIndex: ev.poolIndex, poolName, poolLabel: poolLabel(poolName),
      costNowUsd: ev.costNowUsd, switchNowUsd, rolloutUsd: totalQUsd - ev.costNowUsd - switchNowUsd,
      totalQUsd, isChosen: subIndex === decision.chosenSubIndex,
      isRef: subIndex === decision.refSubIndex, isRawBest: subIndex === decision.rawBestSubIndex,
    };
  });
};

const gateOf = (decision: ReturnType<typeof evaluateWireDecision>, labels: readonly string[], allowedIndices: readonly number[]): WireLabGate => {
  const chosenPool = decision.evals[decision.chosenIndex].poolIndex;
  const scoreAt = (subIndex: number) => decision.scores[subIndex];
  const labelAt = (subIndex: number) => labels[allowedIndices[subIndex]];
  return {
    chosenLabel: labels[decision.chosenIndex], rawBestLabel: labelAt(decision.rawBestSubIndex), refLabel: labelAt(decision.refSubIndex),
    rawBestScoreUsd: scoreAt(decision.rawBestSubIndex), refScoreUsd: scoreAt(decision.refSubIndex),
    chosenScoreUsd: scoreAt(decision.chosenSubIndex), gateScoreUsd: decision.gateScoreUsd,
    turnCostUsd: decision.turnCostUsd, recreatePremiumUsd: decision.recreatePremiumUsd,
    hopSwitchChargeUsd: decision.kappa * decision.recreatePremiumUsd,
    marginUsd: decision.margin * decision.turnCostUsd, kappa: decision.kappa, margin: decision.margin,
    switchedPool: chosenPool !== decision.incumbentPool, overrodeRawBest: decision.gateOpened,
  };
};

/* Six-turn committed wire-clock trace. Only the chosen candidate mutates `state`
   (a private clone); next arrival is response-ready + deterministic modelled gap. */
const traceRunOf = (
  inputs: WireLabInputs, profile: ProviderProfile, settings: WireEvalSettings, warm: WarmContext,
  kappa: number, incumbentStartPool: number,
): WireLabTraceRun => {
  const state = cloneCacheState(warm.state);
  let submitted = warm.submittedMs;
  let prevT = warm.prevT;
  let priorIdleGapSec = inputs.coldStart ? 0 : inputs.priorIdleGapSec;
  let pastIdleGapsSec = inputs.coldStart ? [] : seedGapsOf(inputs.cadenceMedianSec);
  let incumbentPool = incumbentStartPool;
  let cumulativeCostUsd = 0;
  const rows: WireLabTraceRow[] = [];
  for (let r = 0; r < TRACE_LENGTH; r += 1) {
    const t = turnOf(inputs.inputTokens, inputs.outputTokens, submitted, inputs.trigger);
    const d = evaluateWireDecision({
      profile, state, t, prevT, submittedMs: submitted, durMsEst: DUR_MS, outEst: inputs.outputTokens,
      priorIdleGapSec, pastIdleGapsSec, model: MODEL, settings, kappa, margin: inputs.margin, incumbentPool,
    });
    const cand = d.candidates[d.chosenIndex];
    const ev = d.evals[d.chosenIndex];
    const committed = evalWireTurn(state, profile, cand.route, t, prevT, submitted, cand, settings);
    cumulativeCostUsd += committed.priced.expectedCost;
    const lifeAfter = ev.poolLivesAfterSec[ev.poolIndex];
    const netLife = lifeAfter - ev.queueWaitSec;
    rows.push({
      turn: r + 1, chosenLabel: candidateLabel(cand, profile), poolName: d.poolTopology.pools[ev.poolIndex],
      switchedPool: ev.poolIndex !== incumbentPool, missProbAtArrival: d.missProbAtLife(Math.max(0, netLife)),
      costNowUsd: committed.priced.expectedCost, cumulativeCostUsd, queueWaitSec: ev.queueWaitSec,
    });
    const nextGap = Math.max(5, Math.round(inputs.cadenceMedianSec * TRACE_GAP_FACTORS[r % TRACE_GAP_FACTORS.length]));
    submitted = committed.execEndMs + nextGap * 1_000;
    prevT = t;
    priorIdleGapSec = nextGap;
    pastIdleGapsSec = [...pastIdleGapsSec, nextGap].slice(-GAP_WINDOW);
    incumbentPool = ev.poolIndex;
  }
  return { label: `κ = ${kappa.toFixed(2)}`, kappa, rows, totalCostUsd: cumulativeCostUsd };
};

export function runWireLab(inputs: WireLabInputs): WireLabResult {
  const profile = profileById(inputs.profileId);
  const settings = settingsOf(inputs);
  const warm = warmContextOf(profile, inputs, settings);
  const pastIdleGapsSec = inputs.coldStart ? [] : seedGapsOf(inputs.cadenceMedianSec);
  const priorIdleGapSec = inputs.coldStart ? 0 : inputs.priorIdleGapSec;
  const t = turnOf(inputs.inputTokens, inputs.outputTokens, warm.submittedMs, inputs.trigger);
  const decision = evaluateWireDecision({
    profile, state: warm.state, t, prevT: warm.prevT, submittedMs: warm.submittedMs, durMsEst: DUR_MS,
    outEst: inputs.outputTokens, priorIdleGapSec, pastIdleGapsSec, model: MODEL,
    settings, kappa: inputs.kappa, margin: inputs.margin,
  });
  const labels = decision.candidates.map((c) => candidateLabel(c, profile));
  /* When user sets kappa=0 compare shipped default against 0 so the two runs
     stay distinct (unique labels/keys and a meaningful comparison). */
  const firstKappa = inputs.kappa === 0 ? WIRE_POOL_SWITCH_KAPPA : inputs.kappa;
  const trace = [
    traceRunOf(inputs, profile, settings, warm, firstKappa, decision.incumbentPool),
    traceRunOf(inputs, profile, settings, warm, 0, decision.incumbentPool),
  ];
  const chosenEv = decision.evals[decision.chosenIndex];
  return {
    labels, decision, poolRows: poolRowsOf(decision), scoreRows: scoreRowsOf(decision, profile),
    gate: gateOf(decision, labels, decision.allowedIndices), survival: survivalPointsOf(decision),
    terminalProb: decision.terminalProb, meanGapSec: decision.meanGapSec, trace,
    referenceSubmittedMs: warm.submittedMs, referenceQueueWaitSec: chosenEv.queueWaitSec,
  };
}
