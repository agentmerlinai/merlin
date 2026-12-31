/* Public-dataset cache replay driver. Consumes canonical turn NDJSON and
   prices every turn through the model (batch-estimation.ts). Owns NO pricing,
   TTL, minimum-token, or routing arithmetic: outcomes from priceStatefulTurn,
   choices from chooseTurn/expectedFrozenCost, deadline probabilities from
   slackFeasibleProbability. Only adapts dataset facts, sequences policies,
   aggregates/reports. */
import { createHash } from 'node:crypto';
import { closeSync, createReadStream, mkdirSync, openSync, readFileSync, readdirSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';
import {
  ESTIMATION_DEFAULTS, chooseTurn, cloneCacheState, createCacheState, expectedFrozenCost,
  pruneCacheState, slackFeasibleProbability,
  longestSessionEntry, type CacheState, type CacheTurnOutcome, type TurnPrice,
} from '../apps/web/src/data/batch-estimation.ts';
import type { ProviderProfile, Route } from '../apps/web/src/data/batch-catalog-shared.ts';
import { ALL } from './lib/replay-catalog.ts';
import {
  DEFAULT_WIRE_MIN_MARGIN, GAP_WINDOW, WIRE_POOL_SWITCH_KAPPA, medianOf,
  wireGapModelFromData, type WireGapModel, type WireGapModelData,
} from '../apps/web/src/data/wire-router.ts';
import {
  durMs, evalWireTurn, evaluateWireDecision, tierOf,
  type WireEvalSettings, type WireReplayTurn, type WireTurnEval,
} from '../apps/web/src/data/wire-eval.ts';
import { sessionInTrain } from './lib/wire-telemetry-io.ts';
import {
  executeWarmPing, planNextWarm, type WarmEntryRef, type WarmingConfig,
} from '../apps/web/src/data/wire-warming.ts';

const HOME = process.env.HOME ?? '';
const arg = (name: string, fallback: string): string => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const hasArg = (name: string): boolean => process.argv.some((a) => a.startsWith(`--${name}=`));
const numArg = (name: string, fallback: number): number => Number(arg(name, String(fallback)));

const INPUT = arg('input', '');
const OUT = arg('out', '');
if (!INPUT) throw new Error('--input=<canonical-ndjson-dir-or-file> is required');
if (!OUT) throw new Error('--out=<dir> is required (baseline ~/merlin-history-sim/out is never written)');
const outResolved = path.resolve(OUT);
if (outResolved === path.join(HOME, 'merlin-history-sim/out')) throw new Error('refusing to write baseline history-sim output directory');

const LATEST = 'openai-gpt-6.3-astra,openai-gpt-6.2-astra,openai-gpt-6.2-sol,openai-gpt-6.1-terra,openai-gpt-6-luna,anthropic-sonnet-5.6,anthropic-opus-5.6,anthropic-fable-5.2,anthropic-haiku-5.5,gemini-carbon,gemini-neon,gemini-helium';
const SUITE = arg('suite', 'latest');
if (SUITE !== 'latest') throw new Error(`unknown --suite='${SUITE}' (only 'latest' exists)`);
const PROFILE_IDS = (hasArg('profiles') ? arg('profiles', '') : LATEST).split(',').map((s) => s.trim()).filter(Boolean);
const PRICING_DATE = arg('pricing-date', '2026-12-29');
const PENALTY = numArg('deadline-penalty', 0.03);
const IMPLICIT_TTL_SEC = hasArg('implicit-ttl-sec') ? numArg('implicit-ttl-sec', 86400) : undefined;
const EMIT_TURNS = arg('emit-turns', 'none');
if (!['live', 'all', 'none'].includes(EMIT_TURNS)) throw new Error(`--emit-turns must be live|all|none, got '${EMIT_TURNS}'`);
const TOKEN_SCALE = numArg('token-scale', 1);
const OUTPUT_SCALE = numArg('output-scale', 1);
const STATIC_SCOPE = arg('static-scope', 'session');
if (!['session', 'harness'].includes(STATIC_SCOPE)) throw new Error(`--static-scope must be session|harness, got '${STATIC_SCOPE}'`);
const OPENAI_INSTRUCTIONS = arg('openai-instructions', 'developer');
if (!['developer', 'top-level'].includes(OPENAI_INSTRUCTIONS)) throw new Error(`--openai-instructions must be developer|top-level, got '${OPENAI_INSTRUCTIONS}'`);
const BATCH_CACHE_SCALE = numArg('batch-cache-scale', 1);
const BATCH_POOL = arg('batch-pool', 'isolated');
if (!['isolated', 'shared'].includes(BATCH_POOL)) throw new Error(`--batch-pool must be isolated|shared, got '${BATCH_POOL}'`);
const LIMIT_TURNS = hasArg('limit-turns') ? Math.trunc(numArg('limit-turns', 0)) : undefined;
const HARNESSES = new Set(arg('harness', '').split(',').map((s) => s.trim()).filter(Boolean));
const CLOCK = arg('clock', 'wire');
if (CLOCK !== 'trace' && CLOCK !== 'wire') throw new Error(`--clock must be trace|wire, got '${CLOCK}'`);
const WIRE_MIN_MARGIN = numArg('wire-min-margin', DEFAULT_WIRE_MIN_MARGIN);
const WIRE_KAPPA = numArg('wire-kappa', WIRE_POOL_SWITCH_KAPPA);
const WIRE_PRIOR_N = hasArg('wire-prior-n') ? numArg('wire-prior-n', 50) : undefined;
const WARM_MODE = arg('warming-mode', 'pi15');
if (WARM_MODE !== 'pi15' && WARM_MODE !== 'model') throw new Error(`--warming-mode must be pi15|model, got '${WARM_MODE}'`);
const flagOn = (name: string): boolean => hasArg(name) || process.argv.includes(`--${name}`);
const WARM_STREAMING = flagOn('warming-streaming');
const WARM_MAX_TOKENS_ZERO = !flagOn('warming-max-tokens-one');
const WARM_CONFIG: Partial<WarmingConfig> = { mode: WARM_MODE, maxTokensZeroSupported: WARM_MAX_TOKENS_ZERO };
/* wire-gap: pure-$ wire-only Decision-A policy with unconditional pool-switch
   hysteresis WIRE_POOL_SWITCH_KAPPA. auto: causal static baseline. */
/* Optional causal cap on cumulative frozen queue wait per session (seconds).
   0 = unlimited (pure dollar optimum, non-interactive workload). */
const SESSION_WAIT_BUDGET_SEC = numArg('session-wait-budget-sec', 0);
const WIRE_MODEL_PATH = arg('wire-model', '');

const POLICIES = ['live-default', 'live-short', 'live-long', 'live-mixed', 'batch-default', 'bg2h-default', 'bg8h-default', 'flex-default', 'auto', 'wire-gap', 'wire-gap-warm'] as const;
type PolicyName = (typeof POLICIES)[number];
const policyClassOf = (p: PolicyName): 'fixed' | 'causal' => (p === 'auto' || p === 'wire-gap' || p === 'wire-gap-warm') ? 'causal' : 'fixed';
const POLICY_FILTER = hasArg('policies') ? arg('policies', '').split(',').map((s) => s.trim()).filter(Boolean) : [...POLICIES];
for (const p of POLICY_FILTER) if (!(POLICIES as readonly string[]).includes(p)) throw new Error(`unknown --policies entry '${p}' (valid: ${POLICIES.join(',')})`);
const ACTIVE_POLICIES = POLICIES.filter((p) => POLICY_FILTER.includes(p));

const parseTierWait = (): Partial<Record<Route, number>> => {
  const out: Partial<Record<Route, number>> = {};
  if (!hasArg('tier-wait')) return out;
  for (const part of arg('tier-wait', '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const sep = part.lastIndexOf(':');
    const route = part.slice(0, sep) as Route;
    const sec = Number(part.slice(sep + 1));
    if (sep < 0 || !Number.isFinite(sec)) throw new Error(`--tier-wait entry '${part}' must be route:seconds`);
    out[route] = sec;
  }
  return out;
};
const TIER_WAIT = parseTierWait();
const EVAL_SETTINGS: WireEvalSettings = {
  pricingDate: PRICING_DATE, deadlinePenaltyUsd: PENALTY, batchCacheScale: BATCH_CACHE_SCALE,
  tierWaitSeconds: { ...TIER_WAIT }, implicitTtlSeconds: IMPLICIT_TTL_SEC,
  tokenScale: TOKEN_SCALE, outputScale: OUTPUT_SCALE,
  staticScope: STATIC_SCOPE as WireEvalSettings['staticScope'],
  openaiInstructions: OPENAI_INSTRUCTIONS as WireEvalSettings['openaiInstructions'],
};

type CanonTurn = WireReplayTurn;
const inputFiles = (input: string): string[] => {
  if (statSync(input).isFile()) return [input];
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name === 'turns.ndjson') found.push(full);
    }
  };
  walk(input);
  return found.sort();
};
const profilesOf = (): ProviderProfile[] => {
  const missing = PROFILE_IDS.filter((id) => !ALL.has(id));
  if (missing.length > 0) throw new Error(`profile id(s) not in catalog (ALL): ${missing.join(', ')}`);
  const ps = PROFILE_IDS.map((id) => ALL.get(id)!);
  if (BATCH_POOL !== 'shared') return ps;
  // Sensitivity: let explicit catalog batch pools (e.g. OpenAI isolated batch)
  // share the Standard pool instead.
  return ps.map((p) => ({
    ...p, tiers: p.tiers.map((t) => (t.id === 'batch' && t.cachePool ? { ...t, cachePool: 'shared' } : t)),
  }));
};
const writeByTtl = (profile: ProviderProfile, route: Route, pick: 'short' | 'long'): string | undefined => {
  const tier = tierOf(profile, route);
  if (!tier || tier.cache.writes.length === 0) return undefined;
  const sorted = [...tier.cache.writes].sort((a, b) => a.ttlSeconds - b.ttlSeconds);
  return (pick === 'long' ? sorted[sorted.length - 1] : sorted[0])!.id;
};
type SlackQuantiles = readonly [number, number, number, number, number];

/* Async line stream; one readline per file, closed in finally on break. */
async function* turnStream(files: string[], limit?: number): AsyncGenerator<CanonTurn> {
  let count = 0;
  for (const file of files) {
    const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
    try {
      for await (const line of rl) {
        if (!line) continue;
        const turn = JSON.parse(line) as CanonTurn;
        if (HARNESSES.size > 0 && !HARNESSES.has(turn.harness)) continue;
        yield turn;
        count += 1;
        if (limit !== undefined && count >= limit) return;
      }
    } finally { rl.close(); }
  }
}
/* Slack = seconds from this turn's start to next user-triggered turn start
   in same session. Fitted on train sessions only. */
const fitSlackQuantiles = async (files: string[]): Promise<Map<string, SlackQuantiles>> => {
  const groups = new Map<string, number[]>();
  let session = '';
  let pending: { startMs: number; trigger: string }[] = [];
  for await (const t of turnStream(files)) {
    if (t.session !== session) {
      if (session && sessionInTrain(session)) flushPending(pending, groups);
      session = t.session; pending = [];
    }
    pending.push({ startMs: t.startMs, trigger: t.stepTrigger === 'user' ? 'user' : 'tool' });
  }
  if (session && sessionInTrain(session)) flushPending(pending, groups);
  const quantiles = new Map<string, SlackQuantiles>();
  for (const [key, arr] of groups) {
    arr.sort((a, b) => a - b);
    const q = (f: number): number => arr[Math.min(arr.length - 1, Math.floor(f * arr.length))] ?? 0;
    quantiles.set(key, [q(0.1), q(0.25), q(0.5), q(0.75), q(0.9)]);
  }
  return quantiles;
};
const flushPending = (pending: { startMs: number; trigger: string }[], groups: Map<string, number[]>): void => {
  for (let i = 0; i < pending.length; i += 1) {
    const next = pending.slice(i + 1).find((x) => x.trigger === 'user');
    if (!next) continue;
    const key = pending[i]!.trigger === 'user' ? 'user' : 'tool';
    const arr = groups.get(key) ?? [];
    arr.push(Math.max(0, (next.startMs - pending[i]!.startMs) / 1000));
    groups.set(key, arr);
  }
};

type TurnRow = Record<string, unknown>;
const DELAY_BUCKET_UPPER_SECONDS = [1, 5, 30, 60, 300, 900, 1800, 3600, 7200, 21_600, 86_400, Number.MAX_SAFE_INTEGER];
type PolicyAcc = {
  turns: number; testTurns: number; costUsd: number; testCostUsd: number;
  readTokens: number; writeTokens: number; ordinaryTokens: number; outTokens: number; totTokens: number;
  waitSec: number; batchTurns: number; nonLiveTurns: number; routeCounts: Record<string, number>;
  diagCachedTokens: number; writesByClass: Record<string, number>;
  addedDelaySecSum: number; delayHist: number[];
  responseLagSecSum: number; sessionWallSecSum: number; sessionWallCount: number;
  curSpanSession: string; curSpanStartMs: number; curSpanEndMs: number;
  warmCount: number; warmCostUsd: number; testWarmCostUsd: number; warmReadTokens: number; warmWriteTokens: number;
  warmStops: Record<string, number>;
};
const newAcc = (): PolicyAcc => ({
  turns: 0, testTurns: 0, costUsd: 0, testCostUsd: 0, readTokens: 0, writeTokens: 0, ordinaryTokens: 0,
  outTokens: 0, totTokens: 0, waitSec: 0, batchTurns: 0, nonLiveTurns: 0, routeCounts: {},
  diagCachedTokens: 0, writesByClass: {}, addedDelaySecSum: 0, delayHist: new Array<number>(DELAY_BUCKET_UPPER_SECONDS.length).fill(0),
  responseLagSecSum: 0, sessionWallSecSum: 0, sessionWallCount: 0,
  curSpanSession: '', curSpanStartMs: 0, curSpanEndMs: 0,
  warmCount: 0, warmCostUsd: 0, testWarmCostUsd: 0, warmReadTokens: 0, warmWriteTokens: 0, warmStops: {},
});
const closeOpenSpan = (acc: PolicyAcc): void => {
  if (acc.curSpanSession === '') return;
  acc.sessionWallSecSum += Math.max(0, acc.curSpanEndMs - acc.curSpanStartMs) / 1000;
  acc.sessionWallCount += 1;
  acc.curSpanSession = '';
};
type WireLineageClock = { readyMs: number; gapsSec: number[]; poolIndex?: number };
type RunCtx = {
  states: Map<string, CacheState>; sched: Map<string, Map<string, number>>; accs: Map<string, PolicyAcc>;
  wireClocks: Map<string, Map<string, WireLineageClock>>;
  prevTraceByLineage: Map<string, CanonTurn>;
  pastOuts: number[]; pastDurMs: number[];
  slack: Map<string, SlackQuantiles>; pushRow: ((r: TurnRow) => void) | null;
  frozenWaitBySession: Map<string, number>;
  warmPending: Map<string, PendingWarm>;
};
const ctxOf = (ctx: RunCtx, profileId: string, policy: PolicyName) => {
  const key = `${profileId}|${policy}`;
  const state = ctx.states.get(key) ?? createCacheState();
  ctx.states.set(key, state);
  const sched = ctx.sched.get(key) ?? new Map<string, number>();
  ctx.sched.set(key, sched);
  const acc = ctx.accs.get(key) ?? newAcc();
  ctx.accs.set(key, acc);
  return { key, state, sched, acc };
};
const emitFor = (ctx: RunCtx, policy: PolicyName): ((r: TurnRow) => void) | null =>
  EMIT_TURNS === 'all' || (EMIT_TURNS === 'live' && policy === 'live-default') ? ctx.pushRow : null;

const submittedFor = (sched: Map<string, number>, t: CanonTurn): number => Math.max(t.startMs, sched.get(t.session) ?? 0);
const commitSched = (sched: Map<string, number>, t: CanonTurn, execEndMs: number): void => {
  sched.set(t.session, Math.max(sched.get(t.session) ?? 0, execEndMs));
};
const lineageOf = (t: CanonTurn): string => t.lineageId || t.session;
const wireClockFor = (ctx: RunCtx, profileId: string, policy: PolicyName): Map<string, WireLineageClock> => {
  const key = `${profileId}|${policy}`;
  const m = ctx.wireClocks.get(key) ?? new Map<string, WireLineageClock>();
  ctx.wireClocks.set(key, m);
  return m;
};
/* Causal wire arrival: next request on a lineage can arrive only after Merlin
   delivered the prior response plus trace post-response silence. Reproduces
   trace startMs exactly under all-live and never overlaps deferred turns. */
const arrivalFor = (ctx: RunCtx, profileId: string, policy: PolicyName, t: CanonTurn): number => {
  if (CLOCK === 'trace') return submittedFor(ctxOf(ctx, profileId, policy).sched, t);
  const prevReady = wireClockFor(ctx, profileId, policy).get(lineageOf(t));
  const prevTrace = ctx.prevTraceByLineage.get(lineageOf(t));
  if (!prevReady || !prevTrace) return t.startMs;
  return prevReady.readyMs + Math.max(0, t.startMs - prevTrace.endMs);
};
const commitFor = (ctx: RunCtx, profileId: string, policy: PolicyName, t: CanonTurn, execEndMs: number, submitted: number): void => {
  if (CLOCK === 'trace') { commitSched(ctxOf(ctx, profileId, policy).sched, t, execEndMs); return; }
  const m = wireClockFor(ctx, profileId, policy);
  const prev = m.get(lineageOf(t));
  const gapsSec = prev ? [...prev.gapsSec.slice(-(GAP_WINDOW - 1)), Math.max(0, (submitted - prev.readyMs) / 1000)] : [];
  m.set(lineageOf(t), { readyMs: execEndMs, gapsSec, poolIndex: prev?.poolIndex });
};
const feasP = (ctx: RunCtx, t: CanonTurn, waitSeconds: number, shiftSec: number): number => {
  if (!(waitSeconds > 0)) return 1;
  const q = ctx.slack.get(t.stepTrigger === 'user' ? 'user' : 'tool');
  return q ? slackFeasibleProbability(q, waitSeconds + shiftSec) : 1;
};
const addOutcome = (
  acc: PolicyAcc, profileId: string, policy: PolicyName, t: CanonTurn,
  outcome: CacheTurnOutcome, priced: TurnPrice, inputTokens: number,
  pushRow: ((r: TurnRow) => void) | null, submittedMs: number,
): void => {
  if (outcome.readTokens + outcome.writeTokens + outcome.ordinaryTokens !== inputTokens) {
    throw new Error(`token conservation violated on ${t.session} step ${t.step} (${profileId}/${policy})`);
  }
  acc.turns += 1;
  if (!sessionInTrain(t.session)) { acc.testTurns += 1; acc.testCostUsd += priced.expectedCost; }
  acc.costUsd += priced.expectedCost;
  acc.readTokens += outcome.readTokens;
  acc.writeTokens += outcome.writeTokens;
  acc.ordinaryTokens += outcome.ordinaryTokens;
  acc.outTokens += Math.max(0, Math.round(t.out * OUTPUT_SCALE));
  acc.totTokens += inputTokens;
  acc.diagCachedTokens += Math.max(0, t.diagCached);
  if (priced.tier.id === 'batch') acc.batchTurns += 1;
  if (priced.tier.id !== 'live') acc.nonLiveTurns += 1;
  acc.routeCounts[priced.tier.id] = (acc.routeCounts[priced.tier.id] ?? 0) + 1;
  acc.waitSec += priced.waitSeconds;
  const addedSec = Math.max(0, (outcome.execStartMs + durMs(t) - t.endMs) / 1000);
  acc.addedDelaySecSum += addedSec;
  const readyMs = outcome.execStartMs + durMs(t);
  acc.responseLagSecSum += Math.max(0, readyMs - submittedMs) / 1000;
  if (acc.curSpanSession !== t.session) {
    closeOpenSpan(acc);
    acc.curSpanSession = t.session; acc.curSpanStartMs = submittedMs; acc.curSpanEndMs = readyMs;
  } else {
    acc.curSpanStartMs = Math.min(acc.curSpanStartMs, submittedMs);
    acc.curSpanEndMs = Math.max(acc.curSpanEndMs, readyMs);
  }
  let b = 0;
  while (b + 1 < DELAY_BUCKET_UPPER_SECONDS.length && addedSec >= DELAY_BUCKET_UPPER_SECONDS[b]!) b += 1;
  acc.delayHist[b] = (acc.delayHist[b] ?? 0) + 1;
  for (const slice of outcome.writeClasses) acc.writesByClass[slice.classId] = (acc.writesByClass[slice.classId] ?? 0) + slice.tokens;
  pushRow?.({
    session: t.session, step: t.step, profile: profileId, policy, route: priced.tier.id,
    read: outcome.readTokens, write: outcome.writeTokens, writeClass: outcome.writeClassId ?? null,
    ordinary: outcome.ordinaryTokens, out: Math.max(0, Math.round(t.out * OUTPUT_SCALE)),
    costUsd: priced.expectedCost, waitSec: priced.waitSeconds, execStartMs: outcome.execStartMs, stepTrigger: t.stepTrigger,
  });
};
type TurnEval = WireTurnEval;
const evalOn = (
  base: CacheState, profile: ProviderProfile, route: Route, t: CanonTurn, prevT: CanonTurn | null,
  submittedStartMs: number, o: WriteOpts,
): TurnEval => evalWireTurn(base, profile, route, t, prevT, submittedStartMs, o, EVAL_SETTINGS);
const FIXED_ROUTE: Record<string, Route> = {
  'live-default': 'live', 'live-short': 'live', 'live-long': 'live', 'live-mixed': 'live',
  'batch-default': 'batch', 'bg2h-default': 'background2h', 'bg8h-default': 'background8h', 'flex-default': 'flex',
};
type WriteOpts = { writeId?: string; staticWriteId?: string; writeEnabled?: boolean };
const fixedOpts = (profile: ProviderProfile, policy: PolicyName): WriteOpts => {
  if (policy === 'live-short') return { writeId: writeByTtl(profile, 'live', 'short') };
  if (policy === 'live-long') return { writeId: writeByTtl(profile, 'live', 'long') };
  if (policy === 'live-mixed') return { writeId: writeByTtl(profile, 'live', 'short'), staticWriteId: writeByTtl(profile, 'live', 'long') };
  return {};
};
const runFixed = (ctx: RunCtx, profile: ProviderProfile, policy: PolicyName, t: CanonTurn, prevT: CanonTurn | null): void => {
  const route = FIXED_ROUTE[policy];
  if (!route || !tierOf(profile, route)) return;
  const { key, state, acc } = ctxOf(ctx, profile.id, policy);
  const submitted = arrivalFor(ctx, profile.id, policy, t);
  const ev = evalOn(state, profile, route, t, prevT, submitted, fixedOpts(profile, policy));
  ctx.states.set(key, ev.state);
  commitFor(ctx, profile.id, policy, t, ev.execEndMs, submitted);
  addOutcome(acc, profile.id, policy, t, ev.outcome, ev.priced, ev.inputTokens, emitFor(ctx, policy), submitted);
};
const NONLIVE_ROUTES: readonly Route[] = ['batch', 'background2h', 'background8h', 'flex'];
const runAuto = (ctx: RunCtx, profile: ProviderProfile, t: CanonTurn, prevT: CanonTurn | null): void => {
  const { key, state, acc } = ctxOf(ctx, profile.id, 'auto');
  const submitted = arrivalFor(ctx, profile.id, 'auto', t);
  const shiftSec = Math.max(0, (submitted - t.startMs) / 1000);
  const liveEv = evalOn(cloneCacheState(state), profile, 'live', t, prevT, submitted, {});
  const evs: TurnEval[] = [liveEv];
  const adjusted: TurnPrice[] = [liveEv.priced];
  for (const route of NONLIVE_ROUTES) {
    if (!tierOf(profile, route)) continue;
    const ev = evalOn(cloneCacheState(state), profile, route, t, prevT, submitted, {});
    evs.push(ev);
    const adjCost = expectedFrozenCost(ev.priced.expectedCost, liveEv.priced.expectedCost, feasP(ctx, t, ev.priced.waitSeconds, shiftSec), PENALTY);
    adjusted.push({ ...ev.priced, expectedCost: adjCost });
  }
  const pick = chooseTurn(adjusted, liveEv.priced, ESTIMATION_DEFAULTS.cacheMarginZ);
  const idx = Math.max(0, adjusted.indexOf(pick));
  const chosen = evs[idx]!;
  ctx.states.set(key, chosen.state);
  commitFor(ctx, profile.id, 'auto', t, chosen.execEndMs, submitted);
  addOutcome(acc, profile.id, 'auto', t, chosen.outcome, chosen.priced, chosen.inputTokens, emitFor(ctx, 'auto'), submitted);
};
type PendingWarm = {
  profile: ProviderProfile; sessionId: string; lineageKey: string;
  entry: WarmEntryRef; realActivityAnchorMs: number; prevReadyMs: number;
  modelPContinue: number;
};
const liveEntryRefOf = (state: CacheState, profile: ProviderProfile, prefixKey: string, execStartMs: number, atMs: number): WarmEntryRef | undefined => {
  const tier = tierOf(profile, 'live')!;
  const e = longestSessionEntry(state, profile.id, tier.cachePool ?? 'shared', { prefixKey }, tier.cache.minTokens, atMs);
  return e ? { prefixKey, prefixTokens: e.prefixTokens, ttlSeconds: e.ttlSeconds, expiryMs: e.expiryMs, execStartMs } : undefined;
};
/* Runs all warm pings due strictly before nextArrivalMs on this lineage, each
   billed and committed via real priceStatefulTurn cache reads on the pool. */
const warmInputOf = (state: CacheState, pending: PendingWarm, nextArrivalMs: number) => ({
  state, profile: pending.profile, settings: EVAL_SETTINGS, entry: pending.entry, nextArrivalMs,
  realActivityAnchorMs: pending.realActivityAnchorMs, prevReadyMs: pending.prevReadyMs,
  modelPContinue: pending.modelPContinue, isStreamingSession: WARM_STREAMING,
  guards: { route: 'live' as const, stream: WARM_STREAMING, inMessageBatches: false }, config: WARM_CONFIG,
});

/* Bills one planned warm into policy totals; returns false when chain stops. */
const billOneWarm = (ctx: RunCtx, pending: PendingWarm, nextArrivalMs: number): boolean => {
  const { state, acc } = ctxOf(ctx, pending.profile.id, 'wire-gap-warm');
  const input = warmInputOf(state, pending, nextArrivalMs);
  const plan = planNextWarm(input);
  if (!plan.fire) {
    acc.warmStops[plan.reason] = (acc.warmStops[plan.reason] ?? 0) + 1;
    return false;
  }
  const ex = executeWarmPing(input, plan.fire);
  if (Math.abs(ex.costUsd - plan.fire.expectedWarmCostUsd) > 1e-12 || ex.execEndMs >= nextArrivalMs) {
    throw new Error(`warm execution mismatch/overlap on ${pending.sessionId} (${ex.costUsd} vs ${plan.fire.expectedWarmCostUsd})`);
  }
  acc.costUsd += ex.costUsd; acc.warmCostUsd += ex.costUsd; acc.warmCount += 1;
  acc.warmReadTokens += ex.readTokens; acc.warmWriteTokens += ex.writeTokens;
  if (!sessionInTrain(pending.sessionId)) { acc.testCostUsd += ex.costUsd; acc.testWarmCostUsd += ex.costUsd; }
  if (!ex.entry) return false;
  pending.entry = { ...pending.entry, prefixTokens: ex.entry.prefixTokens, ttlSeconds: ex.entry.ttlSeconds, expiryMs: ex.entry.expiryMs, execStartMs: plan.fire.scheduledAtMs };
  pending.prevReadyMs = ex.execEndMs;
  return true;
};

const flushOneWarmChain = (ctx: RunCtx, pending: PendingWarm, nextArrivalMs: number): void => {
  for (let guard = 0; guard < 32; guard += 1) if (!billOneWarm(ctx, pending, nextArrivalMs)) return;
  throw new Error(`warming loop exceeded 32 iterations on lineage ${pending.lineageKey}`);
};

const recordWarmPending = (
  ctx: RunCtx, profile: ProviderProfile, t: CanonTurn, state: CacheState,
  route: Route, terminalProbAt: (k: number) => number, execStartMs: number, execEndMs: number,
): void => {
  const pKey = `${profile.id}|wire-gap-warm|${lineageOf(t)}`;
  const entry = route === 'live' ? liveEntryRefOf(state, profile, lineageOf(t), execStartMs, execEndMs) : undefined;
  if (!entry) { ctx.warmPending.delete(pKey); return; }
  ctx.warmPending.set(pKey, {
    profile, sessionId: t.session, lineageKey: lineageOf(t), entry,
    realActivityAnchorMs: execStartMs, prevReadyMs: execEndMs,
    modelPContinue: 1 - terminalProbAt(0),
  });
};
const flushWarmsBeforeArrival = (ctx: RunCtx, profile: ProviderProfile, t: CanonTurn, submitted: number): void => {
  const key = `${profile.id}|wire-gap-warm|${lineageOf(t)}`;
  const p = ctx.warmPending.get(key);
  if (p) flushOneWarmChain(ctx, p, submitted);
};
const flushAllTrailingWarms = (ctx: RunCtx): void => {
  for (const pending of ctx.warmPending.values()) flushOneWarmChain(ctx, pending, Number.POSITIVE_INFINITY);
};

/* --- Wire decision policy: evaluation and rollout selection live in shared
   browser-safe wire-eval.ts; this driver owns only session clock, cache commit,
   optional wait-budget accounting and outcome aggregation. --- */
const commitWirePolicyTurn = (
  ctx: RunCtx, profile: ProviderProfile, policy: 'wire-gap' | 'wire-gap-warm', t: CanonTurn,
  submitted: number, decision: ReturnType<typeof evaluateWireDecision>, committed: ReturnType<typeof evalOn>,
): void => {
  const { key, state, acc } = ctxOf(ctx, profile.id, policy);
  const budgetKey = `${profile.id}|${policy}|${t.session}`;
  const idx = decision.chosenIndex;
  if (committed.priced.tier.freezeWhileWaiting) ctx.frozenWaitBySession.set(budgetKey, (ctx.frozenWaitBySession.get(budgetKey) ?? 0) + committed.priced.waitSeconds);
  ctx.states.set(key, committed.state);
  commitFor(ctx, profile.id, policy, t, committed.execEndMs, submitted);
  wireClockFor(ctx, profile.id, policy).get(lineageOf(t))!.poolIndex = decision.evals[idx]!.poolIndex;
  addOutcome(acc, profile.id, policy, t, committed.outcome, committed.priced, committed.inputTokens, emitFor(ctx, policy), submitted);
  if (policy === 'wire-gap-warm') recordWarmPending(ctx, profile, t, state, decision.candidates[idx]!.route, decision.terminalProbAt, committed.outcome.execStartMs, committed.execEndMs);
};

const runWirePolicy = (
  ctx: RunCtx, profile: ProviderProfile, t: CanonTurn, prevT: CanonTurn | null, model: WireGapModel,
  policy: 'wire-gap' | 'wire-gap-warm' = 'wire-gap',
): void => {
  const { state } = ctxOf(ctx, profile.id, policy);
  const submitted = arrivalFor(ctx, profile.id, policy, t);
  if (policy === 'wire-gap-warm') flushWarmsBeforeArrival(ctx, profile, t, submitted);
  const wc = wireClockFor(ctx, profile.id, policy).get(lineageOf(t));
  const usedFrozenWait = ctx.frozenWaitBySession.get(`${profile.id}|${policy}|${t.session}`) ?? 0;
  const decision = evaluateWireDecision({
    profile, state, t, prevT, submittedMs: submitted, durMsEst: causalDurationMs(ctx), outEst: causalOutTokens(ctx),
    priorIdleGapSec: wc ? Math.max(0, (submitted - wc.readyMs) / 1000) : 0, pastIdleGapsSec: wc?.gapsSec ?? [], model,
    settings: EVAL_SETTINGS, margin: WIRE_MIN_MARGIN, kappa: WIRE_KAPPA, incumbentPool: wc?.poolIndex,
    sessionWaitBudgetSec: SESSION_WAIT_BUDGET_SEC, usedFrozenWaitSec: usedFrozenWait,
  });
  const idx = decision.chosenIndex;
  const committed = evalOn(state, profile, decision.candidates[idx]!.route, t, prevT, submitted, decision.candidates[idx]!);
  commitWirePolicyTurn(ctx, profile, policy, t, submitted, decision, committed);
};
const causalDurationMs = (ctx: RunCtx): number => medianOf(ctx.pastDurMs) || 15_000;
const causalOutTokens = (ctx: RunCtx): number => Math.max(1, Math.round(medianOf(ctx.pastOuts) || 512));

const sha256Hex = (text: string): string => createHash('sha256').update(text).digest('hex');

const loadModelFile = (source: string | URL): { data: WireGapModelData; sha256: string } => {
  const text = readFileSync(source, 'utf8');
  const data = JSON.parse(text) as WireGapModelData;
  wireGapModelFromData(data); // validates schema, edges, and count tables or throws
  return { data, sha256: sha256Hex(text) };
};

/* Simulator NEVER fits gap survival on --input: models come only from the
   baked prior (default) or an explicit --wire-model artifact. */
const resolveWireModelForRun = (): { model: WireGapModel; info: Record<string, unknown> } => {
  const source: string | URL = WIRE_MODEL_PATH ? path.resolve(WIRE_MODEL_PATH) : new URL('../apps/web/src/data/wire-gap-prior.json', import.meta.url);
  const prior = loadModelFile(source);
  const override = WIRE_PRIOR_N !== undefined ? { priorN: WIRE_PRIOR_N } : undefined;
  return { model: wireGapModelFromData(prior.data, override).model, info: { source: WIRE_MODEL_PATH || 'bundled:wire-gap-prior.json', priorSha256: prior.sha256 } };
};

const runTurn = (ctx: RunCtx, profiles: ProviderProfile[], t: CanonTurn, prevT: CanonTurn | null, model: WireGapModel | null): void => {
  for (const profile of profiles) {
    for (const policy of ACTIVE_POLICIES) {
      if ((policy === 'wire-gap' || policy === 'wire-gap-warm') && model) runWirePolicy(ctx, profile, t, prevT, model, policy);
      else if (policy === 'auto') runAuto(ctx, profile, t, prevT);
      else runFixed(ctx, profile, policy, t, prevT);
    }
  }
};
const resolvedWrites = (profile: ProviderProfile, tierId: Route) => {
  const tier = tierOf(profile, tierId);
  if (!tier) return [];
  const fw = tier.cache.futureWrite;
  const future = fw !== undefined && PRICING_DATE >= fw.effectiveDate;
  return tier.cache.writes.map((w) => ({
    id: w.id, ttlSeconds: future && fw?.ttlSeconds !== undefined ? fw.ttlSeconds : w.ttlSeconds,
    multiplier: future ? fw!.multiplier : w.multiplier,
  }));
};
const tierManifest = (p: ProviderProfile) => p.tiers.map((tier) => ({
  id: tier.id, cachePool: tier.cachePool ?? 'shared', typicalWaitSeconds: tier.typicalWaitSeconds,
  freezeWhileWaiting: tier.freezeWhileWaiting, minTokens: tier.cache.minTokens,
  recomputeTokens: tier.cache.recomputeTokens, writes: resolvedWrites(p, tier.id), bands: tier.bands,
}));
const p90DelaySecOf = (acc: PolicyAcc): number => {
  let cum = 0;
  for (let i = 0; i < acc.delayHist.length; i += 1) {
    cum += acc.delayHist[i] ?? 0;
    if (cum >= 0.9 * Math.max(1, acc.turns)) return Math.min(DELAY_BUCKET_UPPER_SECONDS[i]!, 1e9);
  }
  return 0;
};
const summaryRows = (ctx: RunCtx, profiles: ProviderProfile[]) => {
  const rows: Record<string, unknown>[] = [];
  for (const p of profiles) {
    const liveAcc = ctx.accs.get(`${p.id}|live-default`);
    for (const policy of ACTIVE_POLICIES) {
      const acc = ctx.accs.get(`${p.id}|${policy}`);
      if (!acc) continue;
      const pct = (base: number | undefined, val: number): number =>
        base !== undefined && base > 0 ? 100 * (1 - val / base) : 0;
      rows.push({
        k: `${p.id}|${policy}`, profileId: p.id, policy, policyClass: policyClassOf(policy),
        ...acc, delayHist: undefined,
        curSpanSession: undefined, curSpanStartMs: undefined, curSpanEndMs: undefined,
        meanProviderWaitSec: acc.turns > 0 ? acc.waitSec / acc.turns : 0,
        meanResponseLagSec: acc.turns > 0 ? acc.responseLagSecSum / acc.turns : 0,
        meanSessionWallHours: acc.sessionWallCount > 0 ? acc.sessionWallSecSum / 3600 / acc.sessionWallCount : 0,
        meanTraceSlipSec: acc.turns > 0 ? acc.addedDelaySecSum / acc.turns : 0,
        p90TraceSlipSecUpper: p90DelaySecOf(acc),
        hitRateTokens: acc.totTokens > 0 ? acc.readTokens / acc.totTokens : 0,
        savingsVsLiveDefaultPct: policy === 'live-default' ? 0 : pct(liveAcc?.costUsd, acc.costUsd),
        testSavingsVsLiveDefaultPct: policy === 'live-default' ? 0 : pct(liveAcc?.testCostUsd, acc.testCostUsd),
      });
    }
  }
  return rows;
};
const ASSUMPTIONS = [
  'Batch scaleBands 0.5 is the official Batch rate including reads/writes on OpenAI and Anthropic; batch hits are best-effort/concurrent and modelled via batchCacheScale sensitivity.',
  'OpenAI background2h/background8h cache pools are isolated from Standard; entries cannot be reused across pools.',
  'Implicit-cache TTL is a deterministic bracket (catalog ttl, or --implicit-ttl-sec when set), not a guarantee.',
  'Counterfactual tokenisation: source-trace token counts are scaled (token-scale), not re-tokenised per target model; LCP is o200k-based.',
  'S0 context compaction events come from the trace (mutationCause/compaction heuristic at source-model limits).',
  'Gemini post-2027-01-12 writes: 1.25x with 5m TTL via catalog futureWrite when pricing-date >= effectiveDate; cache_control mode=off (writeEnabled=false) still allows reads.',
  'GPT-6.2+ top-level instructions are billed uncached on every request when --openai-instructions=top-level (trailingUncachedTokens = static prefix).',
  'Wire clock (--clock=wire): per-lineage arrivals advance by realized response-ready time + trace post-response silence (trace timestamps under all-live).',
  `wire-gap is a pure-dollar wire-only Decision-A policy with pool-switch hysteresis kappa=${WIRE_KAPPA} (--wire-kappa overridable; 0 on cold cache): zero latency shadow price and zero deadline penalty; continuation priced on candidate route/pool with candidate writeId/staticWriteId (cold branch on empty cache), lifeLeftAfterResponseSec net of route queue wait; no warming, no nextT or current realized out/endMs in decisions, survival loaded only from baked prior or an explicit --wire-model artifact (never fitted on replay --input). auto is the causal static baseline.`,
];
const main = async (): Promise<void> => {
  const files = inputFiles(INPUT);
  if (files.length === 0) throw new Error(`no turns.ndjson under ${INPUT}`);
  const profiles = profilesOf();
  const slack = ACTIVE_POLICIES.includes('auto') ? await fitSlackQuantiles(files) : new Map<string, SlackQuantiles>();
  const needWireModel = ACTIVE_POLICIES.includes('wire-gap') || ACTIVE_POLICIES.includes('wire-gap-warm');
  const wireResolved = needWireModel ? resolveWireModelForRun() : { model: null, info: null };
  const wireModel = wireResolved.model;
  mkdirSync(outResolved, { recursive: true });
  const turnsFd = EMIT_TURNS === 'none' ? -1 : openSync(path.join(outResolved, 'turns.ndjson'), 'w');
  let rowBuffer: string[] = [];
  const flushRows = (): void => {
    if (turnsFd >= 0 && rowBuffer.length > 0) writeSync(turnsFd, rowBuffer.join('\n') + '\n');
    rowBuffer = [];
  };
  const ctx: RunCtx = {
    states: new Map(), sched: new Map(), accs: new Map(),
    wireClocks: new Map(), prevTraceByLineage: new Map(), pastOuts: [], pastDurMs: [], slack,
    frozenWaitBySession: new Map(), warmPending: new Map(),
    pushRow: turnsFd < 0 ? null : (r) => { rowBuffer.push(JSON.stringify(r)); if (rowBuffer.length >= 20_000) flushRows(); },
  };
  let turnCount = 0;
  let session = '';
  let prevSession = '';
  let prevT: CanonTurn | null = null;
  const it = turnStream(files, LIMIT_TURNS)[Symbol.asyncIterator]();
  let cur = await it.next();
  while (!cur.done) {
    const t = cur.value;
    const nxt = await it.next();
    if (t.session !== session) {
      if (prevSession !== '') flushAllTrailingWarms(ctx);
      ctx.warmPending.clear();
      prevSession = session; session = t.session; prevT = null;
      /* Session-scoped keys only: clearing is semantics-preserving and
         bounds clone cost. Harness scope keeps cross-session static entries. */
      ctx.wireClocks.clear(); ctx.prevTraceByLineage.clear(); ctx.frozenWaitBySession.clear();
      ctx.pastOuts = []; ctx.pastDurMs = [];
      if (STATIC_SCOPE === 'session') { ctx.states.clear(); ctx.sched.clear(); }
      else {
        for (const st of ctx.states.values()) {
          for (const k of st.keys()) if (k.endsWith(`|${prevSession}`)) st.delete(k);
          pruneCacheState(st, t.startMs);
        }
      }
    }
    turnCount += 1;
    const lineagePrevT = ctx.prevTraceByLineage.get(lineageOf(t)) ?? null;
    runTurn(ctx, profiles, t, lineagePrevT, wireModel);
    ctx.prevTraceByLineage.set(lineageOf(t), t);
    ctx.pastOuts = [...ctx.pastOuts.slice(-31), t.out];
    ctx.pastDurMs = [...ctx.pastDurMs.slice(-31), durMs(t)];
    prevT = t;
    cur = nxt;
  }
  flushAllTrailingWarms(ctx);
  flushRows();
  if (turnsFd >= 0) closeSync(turnsFd);
  for (const acc of ctx.accs.values()) closeOpenSpan(acc);
  const rows = summaryRows(ctx, profiles);
  if (ACTIVE_POLICIES.includes('wire-gap-warm')) {
    ASSUMPTIONS.push(`wire-gap-warm is opt-in and separate from pure-$ wire-gap: warms only the live explicit-cache pool after a live turn, scheduled at min(0.9TTL, TTL-10s) from request start, max_tokens ${WARM_MAX_TOKENS_ZERO ? '0 (or 1 on guarded shapes)' : '1'}, gate mode ${WARM_MODE}, streaming=${WARM_STREAMING}, max idle/stream warm age 30m/60m; every warm is a real billed cache-read refresh via priceStatefulTurn (never warmerTouchesMs), billed into costUsd/testCostUsd (net savings) and reported separately in warmCount/warmCostUsd while real-turn hitRateTokens excludes warm pings; warms must finish before next real arrival and are dropped otherwise; trailing idle warms up to 30m cap are billed at lineage end; non-frozen live tier has zero modeled queue wait so cross-session rate-limit contention is bounded to lineage serialization.`);
  }
  writeFileSync(path.join(outResolved, 'summary.json'), JSON.stringify({ turns: turnCount, pricingDate: PRICING_DATE, policies: rows }, null, 2));
  writeFileSync(path.join(outResolved, 'manifest.json'), JSON.stringify({
    input: INPUT, files, pricingDate: PRICING_DATE, profiles: PROFILE_IDS, suite: SUITE, policies: ACTIVE_POLICIES,
    flags: {
      deadlinePenalty: PENALTY, implicitTtlSeconds: IMPLICIT_TTL_SEC ?? null, emitTurns: EMIT_TURNS,
      tokenScale: TOKEN_SCALE, outputScale: OUTPUT_SCALE, staticScope: STATIC_SCOPE,
      openaiInstructions: OPENAI_INSTRUCTIONS,
      batchCacheScale: BATCH_CACHE_SCALE, batchPool: BATCH_POOL, tierWaitSeconds: TIER_WAIT, limitTurns: LIMIT_TURNS ?? null,
      harnessFilter: [...HARNESSES],
      clock: CLOCK, wireMinMargin: WIRE_MIN_MARGIN, wireSwitchKappa: WIRE_KAPPA,
      sessionWaitBudgetSec: SESSION_WAIT_BUDGET_SEC, warmingConfig: ACTIVE_POLICIES.includes('wire-gap-warm') ? { ...WARM_CONFIG, streaming: WARM_STREAMING } : null, wireModelCells: wireModel?.cellsBuilt ?? null, wireModelSource: wireResolved.info, wirePriorNOverride: WIRE_PRIOR_N ?? null,
    },
    basis: 'pure vendor PAYG list price; snapshotCostOverrideUsd=0 (no Merlin snapshot/hold overhead)',
    tiers: Object.fromEntries(profiles.map((p) => [p.id, tierManifest(p)])),
    slackQuantiles: Object.fromEntries(slack), assumptions: ASSUMPTIONS,
  }, null, 2));
  console.log(`wrote ${outResolved} turns=${turnCount} policies=${rows.length}`);
};
await main();
