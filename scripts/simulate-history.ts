/* Replay copied Pi session history through the Merlin router and price the difference.
   Reads ONLY the copied tree (default ~/merlin-history-sim/input/sessions-2026-12-29).
   Emits per-turn facts (no message text) + aggregates. Pricing reuses priceTurn from
   batch-estimation.ts; extended profiles carry vendor prices fetched 2026-12-29
   (notebook page: merlin-router-history-simulator-plan). */
import { closeSync, createReadStream, mkdirSync, openSync, readdirSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { priceFor } from '../apps/web/src/data/batch-catalog.ts';
import { offPeakShareAt, type ProviderProfile, type Route } from '../apps/web/src/data/batch-catalog-shared.ts';
import {
  ESTIMATION_DEFAULTS, applyContextPolicy, chooseCacheWrite, chooseTurn, deadlineThresholdProbability, expectedFrozenCost,
  meetsDeadline, priceTurn, slackFeasibleProbability, switchCostUsd,
  type CacheSurvivalEstimate, type EstimationInputs, type TurnPrice,
} from '../apps/web/src/data/batch-estimation.ts';
import { TIE_MARGIN, type SlackQuantiles, type Step } from '../apps/web/src/data/batch-workloads.ts';
import { ALL, dayOf, profileFor } from './lib/replay-catalog.ts';

const HOME = process.env.HOME ?? '';
const arg = (name: string, fallback: string): string => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const hasArg = (name: string): boolean => process.argv.some((a) => a.startsWith(`--${name}=`));
const INPUT = arg('input', path.join(HOME, 'merlin-history-sim/input/sessions-2026-12-29'));
const OUT = arg('out', path.join(HOME, 'merlin-history-sim/out'));
const HOLD_RATE = (ESTIMATION_DEFAULTS.hostUsdPerSlotHour / 3600) * Number(arg('hold-util', '0.5'));
const MARGIN_Z = Number(arg('margin-z', '1'));
const MIN_SLACK_P = Number(arg('min-slack-prob', '0.5'));
const LEGACY_THRESHOLD = hasArg('min-slack-prob');
const DEADLINE_PENALTY = Number(arg('deadline-penalty', '0.03'));
const SCENARIO_ARG = arg('scenario', 'all');
const ALL_SCENARIOS = ['model-downshift', 'effort', 'masking', 'background-lane', 'ttl'] as const;
const SCENARIOS = new Set<string>(SCENARIO_ARG === 'all' ? [...ALL_SCENARIOS] : SCENARIO_ARG.split(',').map((x) => x.trim()).filter(Boolean));
const EXPLORATION_SHARE = Number(arg('exploration-share', '0'));
const CASCADE_ESCALATION = Number(arg('cascade-escalation', '0.5'));
const ESCALATION_BANDS = [0.25, 0.5, 0.75] as const;
const EFFORT_BANDS = [0.5, 0.7, 0.85] as const;
const MASKING_BANDS = [0.7, 0.8, 0.9] as const;
const FRONTIER = new Set(['openai-gpt-5.5', 'openai-gpt-5.4', 'openai-gpt-5.6-terra', 'openai-gpt-5.6-sol']);
const ALLOWANCE = new Set(['openai-codex', 'opencode-go', 'kimi-coding', 'xiaomi-token-plan-sgp', 'zai', 'opencode', 'xiaomi']);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
interface ModeResult {
  live: number; autoTrace: number; autoNone: number; autoInteract: number; batch: number; route: string; overhead: number;
  components: { ordinary: number; cacheRead: number; cacheWrite: number; output: number };
  pStar: number; thr: [number, number, number, number];
}
function evalsFor(profile: ProviderProfile, step: Step, input: EstimationInputs): TurnPrice[] {
  const out: TurnPrice[] = [];
  for (const t of profile.tiers) {
    out.push(priceTurn(profile, t.id, step, input));
    if (t.freezeWhileWaiting) out.push(priceTurn(profile, t.id, step, input, true, HOLD_RATE));
  }
  return out;
}
const label = (x: TurnPrice): string => x.tier.id + (x.hold ? '-hold' : '');
const liveOf = (evs: readonly TurnPrice[]): TurnPrice => evs.find((x) => x.tier.id === 'live' && !x.hold) ?? evs[0];
const componentsOf = (ev: TurnPrice): ModeResult['components'] => ({
  ordinary: ev.breakdown.ordinary, cacheRead: ev.breakdown.cacheRead,
  cacheWrite: ev.breakdown.cacheWrite, output: ev.breakdown.output,
});
function priceMode(profile: ProviderProfile, step: Step, base: EstimationInputs, slackSec: number, interactiveOk: boolean): ModeResult {
  const evs = evalsFor(profile, step, base);
  const liveEv = liveOf(evs);
  const batchEv = evs.find((x) => x.tier.id === 'batch' && !x.hold);
  const byDeadline = evs.filter((x) => meetsDeadline(x, slackSec));
  const trace = chooseTurn(byDeadline, liveEv, base.cacheMarginZ);
  const none = chooseTurn(evs, liveEv, base.cacheMarginZ);
  const chosen = interactiveOk ? chooseTurn(evs, liveEv, base.cacheMarginZ) : liveEv;
  const overhead = trace.expectedCost > 0 ? (trace.breakdown.snapshot + trace.breakdown.holding) / trace.expectedCost : 0;
  return { live: liveEv.expectedCost, autoTrace: trace.expectedCost, autoNone: none.expectedCost, autoInteract: chosen.expectedCost, batch: batchEv?.expectedCost ?? liveEv.expectedCost, route: label(trace), overhead, components: componentsOf(trace), pStar: 0, thr: [0, 0, 0, 0] };
}
interface RawTurn {
  ts: number; session: string; name: string; cwd: string; fam: string;
  provider: string; api: string; model: string; profile: ProviderProfile | null;
  basis: string; gapSec: number; slackSec: number; prevRole: string; stop: string;
  inp: number; read: number; write5m: number; write1h: number; write: number; out: number;
  actual: number; toolSec: number; share: number; totalIn: number;
  /* Anchor context from the branch-parent assistant turn (see toRaw). */
  prevTotalIn: number; anchorClass: string; ageSec: number; prefixShareEst: number;
  /* Pass-1 facts (no message text): tool error, position, compaction, branch. */
  toolError: boolean; turnIndex: number; isAfterCompaction: boolean; branchDepth: number; taskBoundary: boolean;
  /* Parent assistant total input regardless of model (cross-branch probes). */
  parentTotalIn: number; prevWriteClass: string; sameModelBranch: boolean;
}
interface Rec {
  ts: number; session: string; name: string; cwd: string; fam: string; provider: string; api: string; model: string;
  profile: string; basis: string; gapSec: number; slackSec: number; prevRole: string; stop: string;
  inp: number; read: number; write: number; write1h: number; out: number; actual: number;
  mLive: number; mAutoT: number; sLive: number; sAutoT: number; waitSec: number;
  eLive: number; eAutoT: number; eAutoN: number; eBatch: number; eOverhead: number; eRoute: string;
  eOrdinary: number; eCacheRead: number; eCacheWrite: number; eOutput: number;
  pStar: number; thr05: number; thrP: number; thr09: number; thr10: number;
  scEffort: [number, number, number]; scMask: [number, number, number]; scDown: [number, number, number];
  scTtl: number; scBg: number;
  toolError: boolean; turnIndex: number; isAfterCompaction: boolean; branchDepth: number; taskBoundary: boolean;
}
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
let write1hViolations = 0;
const sessionInTrain = (s: string): boolean => {
  let h = 5381;
  for (const ch of s) h = (((h << 5) + h) ^ ch.charCodeAt(0)) >>> 0;
  return h % 2 === 0;
};
const familyOf = (cwd: string): string => {
  const base = cwd.split('/').pop() ?? cwd;
  return base.replace(/-(main|review)$/, '').replace(/-(feat|fix)-.*$/, '').replace(/-[a-z0-9]{7,}$/, '');
};
interface Draft {
  idx: number; e: Record<string, unknown>; prevTs: number; prevOut: number; prevRole: string; name: string;
  prevTotalIn: number; prevWrite5m: number; prevWrite1h: number; prevKey: string;
  toolError: boolean; turnIndex: number; isAfterCompaction: boolean; branchDepth: number; taskBoundary: boolean;
}
type Lineage = {
  lastAts: number; lastAOut: number; lastRole: string; name: string; lastTotalIn: number;
  lastWrite5m: number; lastWrite1h: number; lastKey: string;
  depth: number; afterCompaction: boolean; turnIndex: number; lastToolError: boolean;
};
async function readFile(file: string): Promise<{ header: Record<string, unknown>; drafts: Draft[]; userStamps: { idx: number; ts: number }[]; endTs: number }> {
  const drafts: Draft[] = []; const userStamps: { idx: number; ts: number }[] = [];
  const empty: Lineage = { lastAts: 0, lastAOut: 0, lastRole: '', name: '', lastTotalIn: 0, lastWrite5m: 0, lastWrite1h: 0, lastKey: '', depth: 0, afterCompaction: false, turnIndex: 0, lastToolError: false };
  const state = new Map<string, Lineage>();
  let header: Record<string, unknown> = {}; let idx = 0; let endTs = 0; let curName = '';
  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let e: Record<string, unknown>;
    try { e = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
    idx += 1;
    const ts = typeof e.timestamp === 'string' ? Date.parse(e.timestamp) : NaN;
    if (e.type === 'session') { header = e; continue; }
    const id = str(e.id); const parent = typeof e.parentId === 'string' ? e.parentId : null;
    const inherited: Lineage = (parent && state.get(parent)) || { ...empty, name: curName };
    if (e.type === 'session_info' && typeof e.name === 'string') curName = e.name;
    const msg = (e.message ?? {}) as Record<string, unknown>;
    const mts = typeof msg.timestamp === 'number' ? msg.timestamp : ts;
    if (Number.isFinite(mts)) endTs = Math.max(endTs, mts);
    const role = str(msg.role);
    if (role === 'user' || role === 'custom_message') userStamps.push({ idx, ts: mts });
    if (e.type === 'message' && role === 'assistant') {
      drafts.push({
        idx, e, prevTs: inherited.lastAts, prevOut: inherited.lastAOut, prevRole: inherited.lastRole,
        name: inherited.name || curName, prevTotalIn: inherited.lastTotalIn + inherited.lastAOut,
        prevWrite5m: inherited.lastWrite5m, prevWrite1h: inherited.lastWrite1h, prevKey: inherited.lastKey,
        toolError: inherited.lastToolError, turnIndex: inherited.turnIndex,
        isAfterCompaction: inherited.afterCompaction, branchDepth: inherited.depth,
        taskBoundary: inherited.lastRole === 'user' || inherited.lastRole === '',
      });
    }
    const au = (msg.usage ?? {}) as Record<string, unknown>;
    const anum = (k: string): number => Number(au[k] ?? 0) || 0;
    const aWrite = anum('cacheWrite');
    const aWrite1h = Math.min(anum('cacheWrite1h'), aWrite);
    const next = {
      lastAts: role === 'assistant' ? mts : inherited.lastAts,
      lastAOut: role === 'assistant' ? anum('output') : inherited.lastAOut,
      lastRole: role || inherited.lastRole,
      name: curName || inherited.name,
      lastTotalIn: role === 'assistant' ? anum('input') + anum('cacheRead') + aWrite : inherited.lastTotalIn,
      lastWrite5m: role === 'assistant' ? aWrite - aWrite1h : inherited.lastWrite5m,
      lastWrite1h: role === 'assistant' ? aWrite1h : inherited.lastWrite1h,
      lastKey: role === 'assistant' ? `${str(msg.api)}/${str(msg.provider)}/${str(msg.model)}` : inherited.lastKey,
      depth: inherited.depth + 1,
      afterCompaction: inherited.afterCompaction || e.type === 'compaction' || e.type === 'branch_summary',
      turnIndex: inherited.turnIndex + (role === 'assistant' ? 1 : 0),
      lastToolError: role === 'toolResult' ? Boolean(msg.isError) : false,
    };
    if (id) state.set(id, next);
  }
  return { header, drafts, userStamps, endTs };
}
function slackFor(idx: number, assistantTs: number, userStamps: { idx: number; ts: number }[], endTs: number): number {
  const next = userStamps.find((u) => u.idx > idx);
  const target = next ? next.ts : endTs;
  return Number.isFinite(target) && target > assistantTs ? (target - assistantTs) / 1000 : 86400;
}
function toRaw(d: Draft, header: Record<string, unknown>, slackSec: number): RawTurn {
  const e = d.e; const msg = (e.message ?? {}) as Record<string, unknown>;
  const usage = (msg.usage ?? {}) as Record<string, unknown>;
  const num = (k: string): number => Number(usage[k] ?? 0) || 0;
  const cost = (usage.cost ?? {}) as Record<string, unknown>;
  const ts = typeof msg.timestamp === 'number' ? msg.timestamp : Date.parse(String(e.timestamp));
  const provider = str(msg.provider); const api = str(msg.api); const model = str(msg.model);
  const inp = num('input'); const read = num('cacheRead'); const write = num('cacheWrite'); const out = num('output');
  const write1hRaw = num('cacheWrite1h');
  if (write1hRaw > write) write1hViolations += 1;
  const write1h = Math.min(write1hRaw, write);
  const write5m = write - write1h;
  const totalIn = inp + read + write;
  const gapSec = d.prevTs ? Math.max(0, (ts - d.prevTs) / 1000) : 0;
  const genSec = d.prevOut / ESTIMATION_DEFAULTS.liveTokensPerSecond;
  const toolSec = Math.max(0, gapSec - genSec - ESTIMATION_DEFAULTS.liveFixedSeconds);
  const profile = profileFor(provider, api, model);
  const samePrev = Boolean(profile && d.prevKey && d.prevKey === `${api}/${provider}/${model}`);
  return {
    ts, session: str(header.id), name: d.name, cwd: str(header.cwd), fam: familyOf(str(header.cwd)),
    provider: `${api}/${provider}`, api, model, profile, basis: ALLOWANCE.has(provider) ? 'allowance' : 'cash',
    gapSec, slackSec, prevRole: d.prevRole, stop: str(msg.stopReason),
    inp, read, write5m, write1h, write, out, actual: Number(cost.total ?? 0) || 0,
    toolSec, share: profile?.clock ? offPeakShareAt(profile, ts) : ESTIMATION_DEFAULTS.offPeakShare, totalIn,
    prevTotalIn: samePrev ? d.prevTotalIn : 0, anchorClass: samePrev ? classOfWrite(d.prevWrite5m, d.prevWrite1h) : 'none', ageSec: gapSec, prefixShareEst: samePrev ? clamp01(d.prevTotalIn / Math.max(1, totalIn)) : 0,
    toolError: d.toolError, turnIndex: d.turnIndex, isAfterCompaction: d.isAfterCompaction, branchDepth: d.branchDepth, taskBoundary: d.taskBoundary,
    parentTotalIn: d.prevTotalIn, prevWriteClass: classOfWrite(d.prevWrite5m, d.prevWrite1h), sameModelBranch: samePrev,
  };
}
const classOfWrite = (write5m: number, write1h: number): string =>
  (write1h && write1h >= write5m ? '1h' : write5m && write5m >= write1h ? '5m' : 'implicit');
const BUCKET_EDGES = [0, 60, 300, 900, 1800, 3600, 14400] as const;
const BUCKET_LABELS = ['0-60s', '1-5m', '5-15m', '15-30m', '30-60m', '1-4h', '4h+'];
const bucketOf = (ageSec: number): number => {
  let b = 0;
  BUCKET_EDGES.forEach((edge, i) => { if (ageSec >= edge) b = i; });
  return b;
};
interface Probe { y: number; w: number; eligible: number }
const TURN_BANDS = [[0, 0, 'ti0'], [1, 2, 'ti1-2'], [3, 5, 'ti3-5'], [6, 10, 'ti6-10'], [11, Infinity, 'ti11+']] as const;
const PROBE_SIZE_BANDS = [[16_000, 'lt16k'], [64_000, '16-64k'], [256_000, '64-256k'], [Infinity, '256k+']] as const;
const turnBandOf = (i: number): string => (TURN_BANDS.find(([lo, hi]) => i >= lo && i <= hi)?.[2]) ?? 'ti11+';
const sizeBandOf = (tokens: number): string => (PROBE_SIZE_BANDS.find(([hi]) => tokens < hi)?.[1]) ?? '256k+';
interface ProbeDims { pid: string; cls: string; lin: 'same' | 'cross'; tb: string; sw: string }
const probeOf = (r: RawTurn): Probe | null => {
  if (!r.profile || !r.parentTotalIn || r.parentTotalIn <= 0) return null;
  const live = r.profile.tiers.find((t) => t.id === 'live') ?? r.profile.tiers[0];
  const eligible = Math.min(r.parentTotalIn, r.totalIn);
  if (!live || eligible < Math.max(live.cache.minTokens, 1)) return null;
  return { y: clamp01(r.read / eligible), w: eligible, eligible };
};
const probeDimsOf = (r: RawTurn, pr: Probe): ProbeDims => ({
  pid: r.profile?.id ?? 'unmapped',
  cls: r.prevWriteClass || 'implicit',
  lin: r.sameModelBranch ? 'same' : 'cross',
  tb: turnBandOf(r.turnIndex),
  sw: sizeBandOf(pr.eligible),
});
const probeKeys = (d: ProbeDims): string[] => [
  'all',
  `class:${d.cls}`,
  `lineage:${d.cls}|${d.lin}`,
  `p:${d.pid}|${d.cls}|${d.lin}`,
  `pt:${d.pid}|${d.cls}|${d.lin}|${d.tb}`,
  `full:${d.pid}|${d.cls}|${d.lin}|${d.tb}|${d.sw}`,
];
interface BucketAcc { w: number; wy: number; n: number }
const PRIOR_N = 200;
type FitLookup = (d: ProbeDims, ageSec: number) => CacheSurvivalEstimate | undefined;
interface SurvivalFit { lookup: FitLookup; keys: number; trainProbes: number }
const fitSurvival = (raws: readonly RawTurn[]): SurvivalFit => {
  const levels = new Map<string, BucketAcc[]>();
  const acc = (key: string, b: number, y: number, w: number): void => {
    let cells = levels.get(key);
    if (!cells) {
      cells = Array.from({ length: BUCKET_EDGES.length }, () => ({ w: 0, wy: 0, n: 0 }));
      levels.set(key, cells);
    }
    const c = cells[b];
    c.w += w; c.wy += w * y; c.n += 1;
  };
  let trainProbes = 0;
  for (const r of raws) {
    if (!r.profile || !sessionInTrain(r.session)) continue;
    const pr = probeOf(r);
    if (!pr) continue;
    trainProbes += 1;
    const b = bucketOf(r.ageSec);
    for (const key of probeKeys(probeDimsOf(r, pr))) acc(key, b, pr.y, pr.w);
  }
  const table = new Map<string, CacheSurvivalEstimate[]>();
  const rank = (key: string): number => {
    if (key === 'all') return 0;
    if (key.startsWith('class:')) return 1;
    if (key.startsWith('lineage:')) return 2;
    if (key.startsWith('p:')) return 3;
    if (key.startsWith('pt:')) return 4;
    return 5;
  };
  const parentKey = (key: string): string | undefined => {
    if (key === 'all') return undefined;
    if (key.startsWith('class:')) return 'all';
    const body = key.slice(key.indexOf(':') + 1);
    const parts = body.split('|');
    if (key.startsWith('lineage:')) return `class:${parts[0]}`;
    if (key.startsWith('p:')) return `lineage:${parts[1]}|${parts[2]}`;
    if (key.startsWith('pt:')) return `p:${parts[0]}|${parts[1]}|${parts[2]}`;
    return `pt:${parts[0]}|${parts[1]}|${parts[2]}|${parts[3]}`;
  };
  const build = (key: string): void => {
    const cells = levels.get(key);
    const parent = parentKey(key);
    const pcells = parent ? table.get(parent) : undefined;
    const out: CacheSurvivalEstimate[] = [];
    let prevP = 1;
    for (let b = 0; b < BUCKET_EDGES.length; b += 1) {
      const c = cells?.[b] ?? { w: 0, wy: 0, n: 0 };
      const parentP = pcells?.[b]?.p ?? prevP;
      const rawP = c.w ? c.wy / c.w : parentP;
      const p = Math.min((c.n * rawP + PRIOR_N * parentP) / (c.n + PRIOR_N), prevP);
      const sd = c.n ? Math.sqrt((p * (1 - p)) / c.n) : 0.5;
      out.push({ p, sd, n: c.n });
      prevP = p;
    }
    table.set(key, out);
  };
  for (const key of [...levels.keys()].sort((a, b) => rank(a) - rank(b))) build(key);
  if (!table.has('all')) build('all');
  const lookup: FitLookup = (d, age) => {
    const b = bucketOf(age);
    const chain = probeKeys(d).reverse();
    for (const key of chain) {
      const hit = table.get(key)?.[b];
      if (hit) return hit;
    }
    return table.get('all')?.[b];
  };
  return { lookup, keys: table.size, trainProbes };
};
interface CalibCell { n: number; w: number; pw: number; yw: number; maeW: number; costResidual: number; costAbs: number }
const emptyCalib = (): CalibCell => ({ n: 0, w: 0, pw: 0, yw: 0, maeW: 0, costResidual: 0, costAbs: 0 });
const addCalib = (c: CalibCell, pred: number, y: number, w: number, gapUsd: number): void => {
  c.n += 1; c.w += w; c.pw += w * pred; c.yw += w * y;
  c.maeW += w * Math.abs(pred - y);
  const residual = (pred - y) * w * gapUsd;
  c.costResidual += residual; c.costAbs += Math.abs(residual);
};
interface Validation {
  probes: number; mae: number; brier: number; tokenMae: number; costResidual: number; costAbs: number;
  calib: { label: string; n: number; pred: number; realized: number }[];
  perProfile: { profile: string; probes: number; mae: number; tokenMae: number; costResidual: number; costAbs: number }[];
  lineage: { label: string; probes: number; mae: number; tokenMae: number; costResidual: number }[];
}
const validateFit = (raws: readonly RawTurn[], lookup: FitLookup): Validation => {
  const acc = BUCKET_EDGES.map(() => emptyCalib());
  const byProfile = new Map<string, CalibCell>();
  const byLineage = new Map<string, CalibCell>();
  let maeW = 0, brierW = 0, wSum = 0, tokenMae = 0, costResidual = 0, costAbs = 0, probes = 0;
  for (const r of raws) {
    if (!r.profile || sessionInTrain(r.session)) continue;
    const pr = probeOf(r);
    if (!pr) continue;
    const dims = probeDimsOf(r, pr);
    const pred = lookup(dims, r.ageSec)?.p ?? 0;
    const livePrice = priceFor(r.profile, 'live', r.totalIn);
    const gapUsd = Math.max(0, livePrice.input - livePrice.cacheRead) / 1_000_000;
    probes += 1; wSum += pr.w;
    maeW += pr.w * Math.abs(pred - pr.y);
    brierW += pr.w * (pred - pr.y) ** 2;
    const tokenErr = pr.w * Math.abs(pred - pr.y);
    tokenMae += tokenErr;
    const residual = (pred - pr.y) * pr.w * gapUsd;
    costResidual += residual; costAbs += Math.abs(residual);
    addCalib(acc[bucketOf(r.ageSec)], pred, pr.y, pr.w, gapUsd);
    const pc = byProfile.get(dims.pid) ?? emptyCalib(); addCalib(pc, pred, pr.y, pr.w, gapUsd); byProfile.set(dims.pid, pc);
    const lc = byLineage.get(dims.lin) ?? emptyCalib(); addCalib(lc, pred, pr.y, pr.w, gapUsd); byLineage.set(dims.lin, lc);
  }
  const cellRow = (label: string, c: CalibCell) => ({
    label, probes: c.n, mae: c.w ? c.maeW / c.w : 0, tokenMae: c.n ? c.maeW / c.n : 0, costResidual: c.costResidual, costAbs: c.costAbs,
  });
  return {
    probes, mae: wSum ? maeW / wSum : 0, brier: wSum ? brierW / wSum : 0,
    tokenMae: probes ? tokenMae / probes : 0, costResidual, costAbs,
    calib: acc.map((c, i) => ({ label: BUCKET_LABELS[i], n: c.n, pred: c.w ? c.pw / c.w : 0, realized: c.w ? c.yw / c.w : 0 })),
    perProfile: [...byProfile.entries()].map(([profile, c]) => ({ profile, ...cellRow(profile, c) })),
    lineage: [...byLineage.entries()].map(([label, c]) => cellRow(label, c)),
  };
};
type SlackLookup = (key: string) => SlackQuantiles | undefined;
const fitSlack = (raws: readonly RawTurn[]): SlackLookup => {
  const groups = new Map<string, number[]>();
  const push = (k: string, v: number): void => {
    const a = groups.get(k) ?? [];
    a.push(v);
    groups.set(k, a);
  };
  for (const r of raws) {
    if (!sessionInTrain(r.session) || r.slackSec >= 86400) continue;
    push('all', r.slackSec);
    push(r.prevRole || 'none', r.slackSec);
  }
  const quantiles = new Map<string, SlackQuantiles>();
  for (const [k, a] of groups) {
    a.sort((x, y) => x - y);
    const q = (f: number): number => a[Math.min(a.length - 1, Math.floor(f * a.length))] ?? 0;
    quantiles.set(k, [q(0.1), q(0.25), q(0.5), q(0.75), q(0.9)]);
  }
  return (key) => quantiles.get(key) ?? quantiles.get('all');
};
type AdjTurnPrice = TurnPrice & { original?: TurnPrice };
function priceModeEstimated(profile: ProviderProfile, step: Step, base: EstimationInputs, slackSec: number): ModeResult {
  const evs = evalsFor(profile, step, base);
  const liveEv = liveOf(evs);
  const batchEv = evs.find((x) => x.tier.id === 'batch' && !x.hold);
  const q = step.slackQuantiles;
  const penalty = Math.max(0, base.deadlinePenaltyUsd);
  const probOf = (x: TurnPrice): number => {
    if (x.tier.id === 'live' || !x.tier.freezeWhileWaiting) return 1;
    if (q) return slackFeasibleProbability(q, x.waitSeconds);
    return x.waitSeconds <= slackSec ? 1 : 0;
  };
  const marginOf = (cand: TurnPrice): number =>
    Math.max(TIE_MARGIN * liveEv.expectedCost, Math.max(0, base.cacheMarginZ) * Math.hypot(cand.expectedCostSd, liveEv.expectedCostSd));
  const adjusted: AdjTurnPrice[] = evs.map((x) => {
    const p = probOf(x);
    const cost = x.tier.id !== 'live' && x.tier.freezeWhileWaiting
      ? expectedFrozenCost(x.expectedCost, liveEv.expectedCost, p, penalty)
      : x.expectedCost;
    return { ...x, expectedCost: cost, expectedCostSd: p * x.expectedCostSd, original: x };
  });
  const liveAdj = adjusted.find((x) => x.tier.id === 'live' && !x.hold) ?? adjusted[0];
  const legacyFeasible = evs.filter((x) => x.tier.id === 'live' || !x.tier.freezeWhileWaiting || probOf(x) >= MIN_SLACK_P);
  const trace = LEGACY_THRESHOLD ? chooseTurn(legacyFeasible, liveEv, base.cacheMarginZ) : chooseTurn(adjusted, liveAdj, base.cacheMarginZ);
  const traceOriginal = (trace as AdjTurnPrice).original ?? trace;
  const traceCost = trace.expectedCost;
  const none = chooseTurn(evs, liveEv, base.cacheMarginZ);
  const frozen = evs.filter((x) => x.tier.id !== 'live' && x.tier.freezeWhileWaiting);
  const cheapestFrozen = frozen.reduce<TurnPrice | null>((b, x) => (!b || x.expectedCost < b.expectedCost ? x : b), null);
  const pStar = cheapestFrozen
    ? deadlineThresholdProbability(cheapestFrozen.expectedCost, liveEv.expectedCost, marginOf(cheapestFrozen), penalty) : 1;
  const atThreshold = (threshold: number): number => {
    const filtered = evs.filter((x) => x.tier.id === 'live' || !x.tier.freezeWhileWaiting || probOf(x) >= threshold);
    return chooseTurn(filtered, liveEv, base.cacheMarginZ).expectedCost;
  };
  const thrP = LEGACY_THRESHOLD ? atThreshold(pStar) : traceCost;
  const thr: [number, number, number, number] = [atThreshold(0.5), thrP, atThreshold(0.9), atThreshold(1.0)];
  const overhead = traceOriginal.expectedCost ? (traceOriginal.breakdown.snapshot + traceOriginal.breakdown.holding) / traceOriginal.expectedCost : 0;
  return {
    live: liveEv.expectedCost, autoTrace: traceCost, autoNone: none.expectedCost, autoInteract: traceCost,
    batch: batchEv?.expectedCost ?? liveEv.expectedCost, route: label(trace), overhead,
    components: componentsOf(traceOriginal), pStar, thr,
  };
}
const downshiftCache = new Map<string, ProviderProfile | null>();
const downshiftFor = (profile: ProviderProfile, route: Route): ProviderProfile | null => {
  const key = `${profile.id}|${route}`;
  if (downshiftCache.has(key)) return downshiftCache.get(key) ?? null;
  const liveOfProfile = (p: ProviderProfile): number => {
    const t = p.tiers.find((x) => x.id === 'live') ?? p.tiers[0];
    return priceFor(p, t.id, 0).input;
  };
  const cur = liveOfProfile(profile);
  const candidates = [...ALL.values()].filter((p) => p.id !== profile.id
    && p.provider === profile.provider && p.tiers.some((t) => t.id === route)
    && liveOfProfile(p) < cur);
  const best = candidates.sort((a, b) => liveOfProfile(a) - liveOfProfile(b))[0] ?? null;
  downshiftCache.set(key, best);
  return best;
};
function scenarioCosts(
  r: RawTurn, profile: ProviderProfile, stepEst: Step, inputEst: EstimationInputs, ctx: ReplayCtx,
  route: Route, hold: boolean, baseline: number, noneCost: number,
): { effort: [number, number, number]; mask: [number, number, number]; down: [number, number, number]; ttl: number; bg: number } {
  const tier = profile.tiers.find((t) => t.id === route) ?? profile.tiers[0];
  const priced = (step: Step, inp: EstimationInputs = inputEst): number =>
    priceTurn(profile, tier.id, step, inp, hold, HOLD_RATE).expectedCost;
  const effort = EFFORT_BANDS.map((f) => (SCENARIOS.has('effort') ? priced({ ...stepEst, outputTokens: stepEst.outputTokens * f }) : baseline)) as [number, number, number];
  const mask = MASKING_BANDS.map((keep) => (SCENARIOS.has('masking')
    ? priced(applyContextPolicy(stepEst, { kind: 'tail-masking', keepShare: keep })) : baseline)) as [number, number, number];
  let ttl = baseline;
  if (SCENARIOS.has('ttl') && tier.cache.writes.length > 1 && stepEst.newTokenShare > 0) {
    const price = priceFor(profile, tier.id, stepEst.inputTokens);
    const prefixTokens = stepEst.inputTokens * (stepEst.prefixShare ?? 0);
    const gapSec = tier.freezeWhileWaiting ? tier.typicalWaitSeconds
      : r.toolSec * inputEst.toolScale + stepEst.outputTokens / inputEst.liveTokensPerSecond + inputEst.liveFixedSeconds;
    const pr = { y: 0, w: r.parentTotalIn, eligible: Math.min(r.parentTotalIn, stepEst.inputTokens) };
    const dims = probeDimsOf(r, pr);
    const survivalAt = (ttlClass: string, age: number): number =>
      ctx.lookup({ ...dims, cls: ttlClass }, age)?.p ?? 0;
    const write = chooseCacheWrite(tier, price, inputEst, prefixTokens, prefixTokens, gapSec, survivalAt);
    if (write) {
      const ttlStep: Step = { ...stepEst, writeSharesByClass: { [write.id]: r.write / Math.max(1, r.totalIn) } };
      ttl = priced(ttlStep, { ...inputEst, cacheWriteIds: { [tier.id]: write.id } });
    }
  }
  const down: [number, number, number] = [baseline, baseline, baseline];
  if (SCENARIOS.has('model-downshift') && FRONTIER.has(profile.id) && r.taskBoundary) {
    const cand = downshiftFor(profile, tier.id);
    if (cand) {
      const candRoute: Route = cand.tiers.some((t) => t.id === tier.id) ? tier.id : 'live';
      const candShare = cand.clock ? offPeakShareAt(cand, r.ts) : inputEst.offPeakShare;
      const candInput: EstimationInputs = {
        ...inputEst, profileId: cand.id, cacheWriteIds: {}, offPeakShare: candShare,
        survival: (q) => {
          if (r.anchorClass === 'none' || r.parentTotalIn <= 0) return undefined;
          const pr = { y: 0, w: r.parentTotalIn, eligible: Math.min(r.parentTotalIn, stepEst.inputTokens) };
          return ctx.lookup({ ...probeDimsOf(r, pr), pid: cand.id, cls: q.ttlClass }, q.ageSec);
        },
      };
      const cachedPrefix = stepEst.inputTokens * (stepEst.prefixShare ?? 0);
      const cheap = priceTurn(cand, candRoute, stepEst, candInput).expectedCost
        + switchCostUsd(profile, cand, cachedPrefix, candInput);
      if (cheap < baseline) {
        const explored = (1 - Math.min(1, Math.max(0, EXPLORATION_SHARE))) * cheap
          + Math.min(1, Math.max(0, EXPLORATION_SHARE)) * baseline;
        ESCALATION_BANDS.forEach((e, i) => { down[i] = explored + e * baseline; });
      }
    }
  }
  return { effort, mask, down, ttl, bg: SCENARIOS.has('background-lane') ? noneCost : baseline };
}
interface ReplayCtx { lookup: FitLookup; slackQ: SlackLookup }
function priceRec(r: RawTurn, ctx: ReplayCtx): Rec {
  const totalIn = r.totalIn;
  const base: Rec = {
    ts: r.ts, session: r.session, name: r.name, cwd: r.cwd, fam: r.fam,
    provider: r.provider, api: r.api, model: r.model, profile: r.profile?.id ?? 'unpriceable', basis: r.basis,
    gapSec: r.gapSec, slackSec: r.slackSec, prevRole: r.prevRole, stop: r.stop,
    inp: r.inp, read: r.read, write: r.write, write1h: r.write1h, out: r.out, actual: r.actual,
    mLive: 0, mAutoT: 0, sLive: 0, sAutoT: 0, waitSec: 0,
    eLive: 0, eAutoT: 0, eAutoN: 0, eBatch: 0, eOverhead: 0, eRoute: 'unmapped',
    eOrdinary: 0, eCacheRead: 0, eCacheWrite: 0, eOutput: 0,
    pStar: 0, thr05: 0, thrP: 0, thr09: 0, thr10: 0,
    scEffort: [0, 0, 0], scMask: [0, 0, 0], scDown: [0, 0, 0], scTtl: 0, scBg: 0,
    toolError: r.toolError, turnIndex: r.turnIndex, isAfterCompaction: r.isAfterCompaction,
    branchDepth: r.branchDepth, taskBoundary: r.taskBoundary,
  };
  const profile = r.profile;
  if (!profile) {
    base.mLive = r.actual; base.mAutoT = r.actual; base.sLive = r.actual; base.sAutoT = r.actual;
    base.eLive = r.actual; base.eAutoT = r.actual; base.eAutoN = r.actual; base.eBatch = r.actual;
    base.pStar = 1; base.thr05 = r.actual; base.thrP = r.actual; base.thr09 = r.actual; base.thr10 = r.actual;
    base.scEffort = [r.actual, r.actual, r.actual]; base.scMask = [r.actual, r.actual, r.actual];
    base.scDown = [r.actual, r.actual, r.actual]; base.scTtl = r.actual; base.scBg = r.actual;
    return base;
  }
  const mkStep = (): Step => ({
    id: 'replay', workload: 'triage', label: 'replay',
    inputTokens: Math.max(totalIn, 1), outputTokens: r.out,
    liveCache: totalIn ? r.read / totalIn : 0, batchCache: totalIn ? r.read / totalIn : 0,
    newTokenShare: totalIn ? r.write / totalIn : 0, toolSeconds: r.toolSec,
  });
  /* No forecast mode: shares are recorded (measured) or fitted on train
     traffic (estimated). batchCacheScale=0.5 row is a labelled sensitivity
     bound on the unobserved batch counterfactual, never a default. */
  const mkInput = (scale: number): EstimationInputs => ({
    ...ESTIMATION_DEFAULTS, profileId: profile.id, cacheMode: 'measured', batchCacheScale: scale,
    offPeakShare: r.share, pricingDate: dayOf(r.ts), cacheMarginZ: MARGIN_Z,
  });
  const interactiveOk = r.prevRole === 'toolResult';
  const m = priceMode(profile, mkStep(), mkInput(1), r.slackSec, interactiveOk);
  const s = priceMode(profile, mkStep(), mkInput(0.5), r.slackSec, interactiveOk);
  base.mLive = m.live; base.mAutoT = m.autoTrace; base.sLive = s.live; base.sAutoT = s.autoTrace;
  const tot = Math.max(totalIn, 1);
  const liveTier = profile.tiers.find((t) => t.id === 'live');
  const implicitWrites = liveTier?.cache.writes[0]?.id === 'implicit';
  /* Observed Pi write classes map onto catalog classes by TTL rank
     (shortest TTL gets the 5m tokens, longest the 1h tokens) so keys
     always match tier.cache.writes ids (e.g. OpenAI '30m'/'12h'). */
  const writeSharesByClass: Partial<Record<string, number>> = (() => {
    if (implicitWrites) return r.write ? { implicit: r.write / tot } : {};
    const writes = [...(liveTier?.cache.writes ?? [])].sort((a, b) => a.ttlSeconds - b.ttlSeconds);
    const short = writes[0];
    const long = writes[writes.length - 1];
    return {
      ...(short && r.write5m ? { [short.id]: r.write5m / tot } : {}),
      ...(long && long !== short && r.write1h ? { [long.id]: r.write1h / tot } : {}),
    };
  })();
  const stepEst: Step = {
    id: 'replay', workload: 'triage', label: 'replay-estimated',
    inputTokens: Math.max(totalIn, 1), outputTokens: r.out,
    liveCache: 0, batchCache: 0, newTokenShare: r.write / tot, toolSeconds: r.toolSec,
    prefixShare: r.prefixShareEst, writeSharesByClass, slackQuantiles: ctx.slackQ(r.prevRole || 'none'),
  };
  const inputEst: EstimationInputs = {
    ...ESTIMATION_DEFAULTS, profileId: profile.id, cacheMode: 'estimated',
    offPeakShare: r.share, pricingDate: dayOf(r.ts), cacheMarginZ: MARGIN_Z,
    deadlinePenaltyUsd: DEADLINE_PENALTY,
    survival: (q) => {
      if (r.anchorClass === 'none' || r.parentTotalIn <= 0) return undefined;
      const pr = { y: 0, w: r.parentTotalIn, eligible: Math.min(r.parentTotalIn, totalIn) };
      return ctx.lookup({ ...probeDimsOf(r, pr), cls: q.ttlClass }, q.ageSec);
    },
  };
  const e = priceModeEstimated(profile, stepEst, inputEst, r.slackSec);
  base.eLive = e.live; base.eAutoT = e.autoTrace; base.eAutoN = e.autoNone; base.eBatch = e.batch; base.eOverhead = e.overhead; base.eRoute = e.route;
  base.eOrdinary = e.components.ordinary; base.eCacheRead = e.components.cacheRead; base.eCacheWrite = e.components.cacheWrite; base.eOutput = e.components.output;
  base.pStar = e.pStar; base.thr05 = e.thr[0]; base.thrP = e.thr[1]; base.thr09 = e.thr[2]; base.thr10 = e.thr[3];
  const routeTier = e.route.replace('-hold', '');
  const sc = scenarioCosts(r, profile, stepEst, inputEst, ctx, routeTier as Route, e.route.endsWith('-hold'), e.autoTrace, e.autoNone);
  base.scEffort = sc.effort; base.scMask = sc.mask; base.scDown = sc.down; base.scTtl = sc.ttl; base.scBg = sc.bg;
  const tTier = profile.tiers.find((t) => t.id === e.route.replace('-hold', '')); base.waitSec = e.route.includes('batch') || e.route.includes('background') ? (tTier?.typicalWaitSeconds ?? 0) : 0;
  return base;
}
interface Acc { key: string; turns: number; mapped: number; actual: number; live: number; mLive: number; auto: number; batch: number; autoNone: number; autoInteract: number; mAuto: number; sAuto: number; eLive: number; eAuto: number; eAutoN: number; lossTurns: number; lossUsd: number; lossVsLiveUsd: number; winUsd: number; frozen: number; waitHrs: number; tokens: number; eOrdinary: number; eCacheRead: number; eCacheWrite: number; eOutput: number }
const newAcc = (key: string): Acc => ({ key, turns: 0, mapped: 0, actual: 0, live: 0, mLive: 0, auto: 0, batch: 0, autoNone: 0, autoInteract: 0, mAuto: 0, sAuto: 0, eLive: 0, eAuto: 0, eAutoN: 0, lossTurns: 0, lossUsd: 0, lossVsLiveUsd: 0, winUsd: 0, frozen: 0, waitHrs: 0, tokens: 0, eOrdinary: 0, eCacheRead: 0, eCacheWrite: 0, eOutput: 0 });
function add(map: Map<string, Acc>, key: string, r: Rec): void {
  const a = map.get(key) ?? newAcc(key); map.set(key, a);
  a.turns += 1; a.mapped += r.profile === 'unpriceable' ? 0 : 1;
  /* Headline aggregates are estimated-mode (fitted on train traffic);
     measured columns stay the optimistic bound. */
  a.actual += r.actual; a.live += r.eLive; a.mLive += r.mLive; a.auto += r.eAutoT; a.batch += r.eBatch; a.autoNone += r.eAutoN; a.autoInteract += r.eAutoT; a.mAuto += r.mAutoT; a.sAuto += r.sAutoT; a.eLive += r.eLive; a.eAuto += r.eAutoT; a.eAutoN += r.eAutoN;
  if (r.eAutoT > r.actual) { a.lossTurns += 1; a.lossUsd += r.eAutoT - r.actual; } else a.winUsd += r.actual - r.eAutoT;
  if (r.eAutoT > r.eLive) a.lossVsLiveUsd += r.eAutoT - r.eLive;
  if (r.eRoute.includes('batch') || r.eRoute.includes('background')) { a.frozen += 1; a.waitHrs += r.waitSec / 3600; }
  a.tokens += r.inp + r.read + r.write + r.out;
  a.eOrdinary += r.eOrdinary; a.eCacheRead += r.eCacheRead; a.eCacheWrite += r.eCacheWrite; a.eOutput += r.eOutput;
}
const jeruDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayKey = (ts: number): string => jeruDay.format(new Date(ts));
function isoWeekKey(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayN = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayN + 3);
  const firstThu = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const fDayN = (firstThu.getUTCDay() + 6) % 7;
  firstThu.setUTCDate(firstThu.getUTCDate() - fDayN + 3);
  const week = 1 + Math.round((date.getTime() - firstThu.getTime()) / 604800000);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
const fmt = (n: number): string => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const usd = (n: number): string => `$${fmt(n)}`;
function table(rows: Acc[], cols: [string, (a: Acc) => string][], limit = 30): string {
  const head = `| ${cols.map((c) => c[0]).join(' | ')} |`;
  const sep = `| ${cols.map(() => '---').join(' | ')} |`;
  const body = rows.slice(0, limit).map((a) => `| ${cols.map((c) => c[1](a)).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}
const stdCols = (keyName: string): [string, (a: Acc) => string][] => [
  [keyName, (a) => a.key], ['turns', (a) => String(a.turns)], ['actual $', (a) => usd(a.actual)],
  ['Merlin live $', (a) => usd(a.live)], ['Auto $', (a) => usd(a.auto)], ['saving $', (a) => usd(a.actual - a.auto)],
  ['saving %', (a) => a.actual > 0 ? `${fmt((1 - a.auto / a.actual) * 100)}%` : 'n/a'],
  ['loss turns', (a) => String(a.lossTurns)], ['loss $', (a) => usd(a.lossUsd)], ['frozen', (a) => String(a.frozen)],
];
const csvOf = (rows: Acc[]): string => [
  'key,turns,mapped,actual,live,measuredLive,auto,batch,autoNone,autoInteract,measuredAuto,measured05Auto,estimatedLive,estimatedAuto,estimatedAutoNone,lossTurns,lossUsd,lossVsLiveUsd,winUsd,frozen,waitHrs,tokens,eOrdinary,eCacheRead,eCacheWrite,eOutput',
  ...rows.map((a) => [a.key.replace(/,/g, ';'), a.turns, a.mapped, a.actual.toFixed(4), a.live.toFixed(4), a.mLive.toFixed(4), a.auto.toFixed(4), a.batch.toFixed(4), a.autoNone.toFixed(4), a.autoInteract.toFixed(4), a.mAuto.toFixed(4), a.sAuto.toFixed(4), a.eLive.toFixed(4), a.eAuto.toFixed(4), a.eAutoN.toFixed(4), a.lossTurns, a.lossUsd.toFixed(4), a.lossVsLiveUsd.toFixed(4), a.winUsd.toFixed(4), a.frozen, a.waitHrs.toFixed(2), a.tokens, a.eOrdinary.toFixed(4), a.eCacheRead.toFixed(4), a.eCacheWrite.toFixed(4), a.eOutput.toFixed(4)].join(',')),
].join('\n');
function writeMap(name: string, map: Map<string, Acc>): Acc[] {
  const rows = [...map.values()].sort((x, y) => y.actual - x.actual);
  writeFileSync(path.join(OUT, `${name}.csv`), `${csvOf(rows)}\n`);
  return rows;
}
interface Totals { turns: number; mappedTurns: number; actual: number; unpriceableActual: number; errors: number; tok: Record<string, number> }
function collectFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...collectFiles(p));
    else if (p.endsWith('.jsonl')) out.push(p);
  }
  return out.sort();
}
async function main(): Promise<void> {
  if (!existsSyncSafe(INPUT)) throw new Error(`input tree not found: ${INPUT}`);
  mkdirSync(OUT, { recursive: true });
  const files = collectFiles(INPUT);
  const raws: RawTurn[] = []; const manifest: { file: string; size: number; turns: number }[] = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const { header, drafts, userStamps, endTs } = await readFile(file);
    const begin = raws.length;
    for (const d of drafts) {
      const msg = (d.e.message ?? {}) as Record<string, unknown>;
      const mts = typeof msg.timestamp === 'number' ? msg.timestamp : Date.parse(String(d.e.timestamp));
      raws.push(toRaw(d, header, slackFor(d.idx, mts, userStamps, endTs)));
    }
    manifest.push({ file: path.relative(INPUT, file), size: statSync(file).size, turns: raws.length - begin });
    if ((i + 1) % 2000 === 0) console.log(`simulate-history: ${i + 1}/${files.length} files, ${raws.length} turns`);
  }
  if (write1hViolations > 0) throw new Error(`cacheWrite1h exceeds cacheWrite on ${write1hViolations} turns: Pi usage semantics changed, aborting instead of guessing the write split`);
  const fit = fitSurvival(raws);
  const slackQ = fitSlack(raws);
  const validation = validateFit(raws, fit.lookup);
  const recs: Rec[] = raws.map((r) => priceRec(r, { lookup: fit.lookup, slackQ }));
  const turnsFd = openSync(path.join(OUT, 'turns.ndjson'), 'w');
  for (let i = 0; i < recs.length; i += 2_000) {
    writeSync(turnsFd, `${recs.slice(i, i + 2_000).map((r) => JSON.stringify(r)).join('\n')}\n`);
  }
  closeSync(turnsFd);
  writeFileSync(path.join(OUT, 'manifest.json'), `${JSON.stringify({ input: INPUT, files: files.length, turns: recs.length, listing: manifest }, null, 1)}\n`);
  const grains = {
    conversations: new Map<string, Acc>(), projects: new Map<string, Acc>(), families: new Map<string, Acc>(),
    daily: new Map<string, Acc>(), weekly: new Map<string, Acc>(), monthly: new Map<string, Acc>(),
    byModel: new Map<string, Acc>(), byProvider: new Map<string, Acc>(), byProfile: new Map<string, Acc>(), byRoute: new Map<string, Acc>(), byBasis: new Map<string, Acc>(), byStop: new Map<string, Acc>(),
  };
  for (const r of recs) {
    const day = dayKey(r.ts);
    add(grains.conversations, `${r.session}`, r); add(grains.projects, r.cwd, r); add(grains.families, r.fam, r);
    add(grains.daily, day, r); add(grains.weekly, isoWeekKey(day), r); add(grains.monthly, day.slice(0, 7), r);
    add(grains.byModel, r.model, r); add(grains.byProvider, r.provider, r); add(grains.byProfile, r.profile, r);
    add(grains.byRoute, r.eRoute, r); add(grains.byBasis, r.basis, r); add(grains.byStop, r.stop || 'n/a', r);
    const conv = grains.conversations.get(r.session); if (conv && r.name) conv.key = `${r.session} (${r.name})`;
  }
  const sorted = Object.fromEntries(Object.entries(grains).map(([n, m]) => [n, writeMap(n, m)])) as Record<keyof typeof grains, Acc[]>;
  const tot: Totals = { turns: recs.length, mappedTurns: 0, actual: 0, unpriceableActual: 0, errors: 0, tok: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 } };
  for (const r of recs) {
    tot.actual += r.actual; tot.mappedTurns += r.profile === 'unpriceable' ? 0 : 1;
    if (r.profile === 'unpriceable') tot.unpriceableActual += r.actual;
    if (r.stop === 'error' || r.stop === 'aborted') tot.errors += 1;
    tot.tok.input += r.inp; tot.tok.cacheRead += r.read; tot.tok.cacheWrite += r.write; tot.tok.output += r.out;
  }
  const headline = grains.byBasis;
  const sumBasis = (basis: string, f: (a: Acc) => number): number => f(headline.get(basis) ?? newAcc(basis));
  const lossRecs = recs.filter((r) => r.eAutoT > r.actual + 1e-9);
  const sumLoss = lossRecs.reduce((s, r) => s + r.eAutoT - r.actual, 0);
  const overheadLoss = lossRecs.filter((r) => r.eOverhead > 0.5).reduce((s, r) => s + r.eAutoT - r.actual, 0);
  const frozenLoss = lossRecs.filter((r) => r.eRoute.includes('batch') || r.eRoute.includes('background')).length;
  const topLossBy = (keyFn: (r: Rec) => string, n: number): [string, number, number][] => {
    const m = new Map<string, { usd: number; turns: number }>();
    for (const r of lossRecs) { const k = keyFn(r); const cur = m.get(k) ?? { usd: 0, turns: 0 }; cur.usd += r.eAutoT - r.actual; cur.turns += 1; m.set(k, cur); }
    return [...m.entries()].sort((a, b) => b[1].usd - a[1].usd).slice(0, n).map(([k, v]) => [k, v.turns, v.usd]);
  };
  const unpriceableByModel = [...grains.byModel.values()].filter((a) => recs.some((r) => r.model === a.key && r.profile === 'unpriceable')).sort((a, b) => b.actual - a.actual).slice(0, 15);
  const sumRec = (f: (r: Rec) => number): number => recs.reduce((s, r) => s + f(r), 0);
  const components = {
    ordinary: sumRec((r) => r.eOrdinary), cacheRead: sumRec((r) => r.eCacheRead),
    cacheWrite: sumRec((r) => r.eCacheWrite), output: sumRec((r) => r.eOutput),
  };
  const thrTotals = {
    t05: sumRec((r) => r.thr05), tP: sumRec((r) => r.thrP), t09: sumRec((r) => r.thr09), t10: sumRec((r) => r.thr10),
  };
  const pStarVals = recs.map((r) => r.pStar).filter((p) => p > 0 && p < 1).sort((a, b) => a - b);
  const pStarMedian = pStarVals[Math.floor(pStarVals.length / 2)] ?? 0;
  const scSums = {
    effort: [0, 1, 2].map((i) => sumRec((r) => r.scEffort[i])),
    mask: [0, 1, 2].map((i) => sumRec((r) => r.scMask[i])),
    down: [0, 1, 2].map((i) => sumRec((r) => r.scDown[i])),
    ttl: sumRec((r) => r.scTtl),
    bg: sumRec((r) => r.scBg),
  };
  const scCounts = {
    downTurns: recs.filter((r) => r.scDown[0] !== r.eAutoT).length,
    ttlTurns: recs.filter((r) => r.scTtl !== r.eAutoT).length,
    bgFrozen: recs.filter((r) => r.scBg < r.eAutoT - 1e-12).length,
  };
  const bridge = {
    mLive: sumRec((r) => r.mLive),
    mAutoT: sumRec((r) => r.mAutoT), sAutoT: sumRec((r) => r.sAutoT),
    eLive: sumRec((r) => r.eLive), eAutoT: sumRec((r) => r.eAutoT), eAutoN: sumRec((r) => r.eAutoN),
  };
  const errNet = recs.filter((r) => r.stop === 'error' || r.stop === 'aborted').reduce((s, r) => s + r.eAutoT - r.actual, 0);
  const overheadTurns = lossRecs.filter((r) => r.eOverhead > 0.5).length;
  const w1hTurns = raws.filter((r) => r.write1h > 0).length;
  const w1hTokens = raws.reduce((s, r) => s + r.write1h, 0);
  const longGapShare = raws.length ? raws.filter((r) => r.gapSec >= 300).length / raws.length : 0;
  const slackByRole = new Map<string, number[]>();
  for (const r of raws) {
    if (!sessionInTrain(r.session) || r.slackSec >= 86400) continue;
    const a = slackByRole.get(r.prevRole || 'none') ?? [];
    a.push(r.slackSec);
    slackByRole.set(r.prevRole || 'none', a);
  }
  const slackSummary = [...slackByRole.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 3).map(([k, a]) => {
    const s = [...a].sort((x, y) => x - y);
    return `${k} p50=${fmt(s[Math.floor(s.length / 2)] ?? 0)}s`;
  }).join('; ');
  const eFrozen = recs.filter((r) => r.eRoute.includes('batch') || r.eRoute.includes('background')).length;
  const driftTop = [...sorted.byModel].filter((a) => a.mapped > 0).sort((a, b) => Math.abs(b.mLive - b.actual) - Math.abs(a.mLive - a.actual)).slice(0, 4).map((a) => `${a.key} ${usd(a.mLive - a.actual)}`).join('; ');
  const gateByModel = new Map<string, { e: number; m: number; actual: number }>();
  for (const r of recs) {
    if (r.profile === 'unpriceable') continue;
    const g = gateByModel.get(r.model) ?? { e: 0, m: 0, actual: 0 };
    g.e += r.eLive; g.m += r.mLive; g.actual += r.actual;
    gateByModel.set(r.model, g);
  }
  const gateRows = [...gateByModel.entries()].sort((a, b) => b[1].actual - a[1].actual).slice(0, 5);
  const gatePass = gateRows.every(([, g]) => !g.m || Math.abs(g.e - g.m) / g.m <= 0.02);
  const wouldWin = recs.filter((r) => r.eAutoN < 0.98 * r.eLive);
  const wouldWinUsd = wouldWin.reduce((s, r) => s + r.eLive - r.eAutoN, 0);
  const forfeitUsd = wouldWin.reduce((s, r) => s + r.eAutoT - r.eAutoN, 0);
  const bridgeLines: string[] = [
    '## Decomposition bridge (shadow totals)',
    '',
    `| recorded actual | ${usd(tot.actual)} |`,
    `| measured live (mLive) | ${usd(bridge.mLive)} |`,
    `| measured Auto (mAutoT, optimistic bound) | ${usd(bridge.mAutoT)} |`,
    `| estimated live (eLive) | ${usd(bridge.eLive)} |`,
    `| estimated Auto, probabilistic deadline (eAutoT, headline) | ${usd(bridge.eAutoT)} |`,
    `| estimated Auto, no deadline (eAutoN) | ${usd(bridge.eAutoN)} |`,
    '',
    `- Bridges: estimator residual eLive-mLive = ${usd(bridge.eLive - bridge.mLive)}; price drift mLive-actual = ${usd(bridge.mLive - tot.actual)}; routing eAutoT-eLive = ${usd(bridge.eAutoT - bridge.eLive)}. Identity: eAutoT-actual = residual + drift + routing. No hit rate is assumed anywhere: measured shares are recorded, estimated shares are fitted on train sessions and scored on held-out sessions (validation below).`,
    `- Deadline: ${wouldWin.length} turns would win without a deadline (eAutoN beats eLive by >2%), worth ${usd(wouldWinUsd)} vs own live; the deadline rule forfeits ${usd(forfeitUsd)} of it. Estimated mode ${LEGACY_THRESHOLD ? `uses legacy threshold P(slack >= wait) >= ${MIN_SLACK_P}` : `uses expected cost with live fallback and deadlinePenaltyUsd ${usd(DEADLINE_PENALTY)}`} against fitted 5-point slack quantiles (p10/25/50/75/90).`, 
    `- Write actualization: cacheWrite1h>0 on ${w1hTurns} turns (${fmt(w1hTokens)} tokens); cacheWrite1h>cacheWrite violations: ${write1hViolations} (run aborts if nonzero). All other written tokens are the 5m class or implicit.`,
    '',
  ];
  const thresholdLines: string[] = [
    '## Deadline threshold curve (estimated Auto)',
    '',
    `Rule: ${LEGACY_THRESHOLD ? `legacy feasibility gate P(slack >= wait) >= ${MIN_SLACK_P}` : `expected cost of freezing = p·frozen + (1-p)·(live + $${DEADLINE_PENALTY} lateness penalty)`}; p* is the per-turn cost-derived break-even threshold (median ${pStarMedian.toFixed(3)} across turns with a frozen candidate).`,
    '',
    '| feasibility threshold | Auto $ | saving vs eLive $ |',
    '| --- | --- | --- |',
    ...([['0.5', thrTotals.t05], ['p* (cost-derived, per turn)', thrTotals.tP], ['0.9', thrTotals.t09], ['1.0 (never freeze)', thrTotals.t10]] as const)
      .map(([label, total]) => `| ${label} | ${usd(total)} | ${usd(bridge.eLive - total)} |`),
    '',
  ];
  const scenarioLines: string[] = [
    '## Scenarios (assumed levers; no fabricated quality claims)',
    '',
    `Enabled: ${[...SCENARIOS].join(', ') || 'none'}. Assumptions: explorationShare ${EXPLORATION_SHARE}; cascade escalation bands ${ESCALATION_BANDS.join('/')} (default ${CASCADE_ESCALATION}); effort cuts ${EFFORT_BANDS.join('/')} scale output tokens; masking keepShares ${MASKING_BANDS.join('/')} apply tail-masking (prefix cache kept); model downshift applies only to frontier profiles (${[...FRONTIER].join(', ')}) at task boundaries to the cheapest same-provider profile offering the same tier, pricing switch cost and no quality evaluation; background lane is Auto without an interactive deadline and is separate from the interactive headline; ttl picks the lowest-cost cache write class per step from gap survival.`,
    '',
    '| scenario | band | USD | delta vs headline eAutoT $ |',
    '| --- | --- | --- | --- |',
    ...(SCENARIOS.has('model-downshift') ? ESCALATION_BANDS.map((e, i) => `| model-downshift (${scCounts.downTurns} turns) | escalation ${e} | ${usd(scSums.down[i])} | ${usd(scSums.down[i] - bridge.eAutoT)} |`) : []),
    ...(SCENARIOS.has('effort') ? EFFORT_BANDS.map((f, i) => `| effort | cut to ${f} | ${usd(scSums.effort[i])} | ${usd(scSums.effort[i] - bridge.eAutoT)} |`) : []),
    ...(SCENARIOS.has('masking') ? MASKING_BANDS.map((k, i) => `| masking | keep ${k} | ${usd(scSums.mask[i])} | ${usd(scSums.mask[i] - bridge.eAutoT)} |`) : []),
    ...(SCENARIOS.has('background-lane') ? [`| background-lane | no interactive deadline | ${usd(scSums.bg)} | ${usd(scSums.bg - bridge.eAutoT)} |`] : []),
    ...(SCENARIOS.has('ttl') ? [`| ttl (${scCounts.ttlTurns} turns changed) | gap-survival choice | ${usd(scSums.ttl)} | ${usd(scSums.ttl - bridge.eAutoT)} |`] : []),
    '',
  ];
  const componentLines: string[] = [
    '## Estimated Auto cost components (headline route)',
    '',
    `| component | USD | share of Auto |`,
    `| --- | --- | --- |`,
    ...(['ordinary', 'cacheRead', 'cacheWrite', 'output'] as const).map((k) => `| ${k} | ${usd(components[k])} | ${bridge.eAutoT > 0 ? fmt((components[k] / bridge.eAutoT) * 100) : '0'}% |`),
    `| other (storage/fee/snapshot/holding) | ${usd(bridge.eAutoT - components.ordinary - components.cacheRead - components.cacheWrite - components.output)} | ${bridge.eAutoT > 0 ? fmt(((bridge.eAutoT - components.ordinary - components.cacheRead - components.cacheWrite - components.output) / bridge.eAutoT) * 100) : '0'}% |`,
    `| total estimated Auto | ${usd(bridge.eAutoT)} | 100% |`,
    '',
  ];
  const validationLines: string[] = [
    '## Cache estimator validation (session-split replay)',
    '',
    `- Survival fitted on train sessions (${fit.trainProbes} probes, ${fit.keys} keys over age × write class × same/cross-branch × turnIndex band × prefill-size band, hierarchical shrinkage, monotone in age); scored on held-out test sessions: ${validation.probes} probes, token-weighted MAE ${validation.mae.toFixed(4)}, Brier ${validation.brier.toFixed(4)}, token MAE ${fmt(validation.tokenMae)} tokens/turn, cost-weighted residual ${usd(validation.costResidual)} (abs ${usd(validation.costAbs)}).`,
    '| age bucket | probes | predicted read share | realized read share |',
    '| --- | --- | --- | --- |',
    ...validation.calib.map((c) => `| ${c.label} | ${c.n} | ${c.pred.toFixed(3)} | ${c.realized.toFixed(3)} |`),
    '',
    '### Held-out calibration by profile (component MAE + cost-weighted residual)',
    '',
    '| profile | probes | share MAE | token MAE | cost residual $ | abs cost residual $ |',
    '| --- | --- | --- | --- | --- | --- |',
    ...validation.perProfile.sort((a, b) => Math.abs(b.costResidual) - Math.abs(a.costResidual)).slice(0, 15)
      .map((p) => `| ${p.profile} | ${p.probes} | ${p.mae.toFixed(4)} | ${fmt(p.tokenMae)} | ${usd(p.costResidual)} | ${usd(p.costAbs)} |`),
    '',
    '| lineage | probes | share MAE | token MAE | cost residual $ |',
    '| --- | --- | --- | --- | --- |',
    ...validation.lineage.map((p) => `| ${p.label} | ${p.probes} | ${p.mae.toFixed(4)} | ${fmt(p.tokenMae)} | ${usd(p.costResidual)} |`),
    '',
    `- Estimated-live gate (eLive within 2% of mLive, top-5 models by actual): ${gatePass ? 'PASS' : 'FAIL'} — ${gateRows.map(([k, g]) => `${k} ${g.m ? fmt((Math.abs(g.e - g.m) / g.m) * 100) : 'n/a'}%`).join('; ')}.`,
    `- Routing margin: max(flat 2%, z*sd) with z=${MARGIN_Z} (--margin-z=${MARGIN_Z}); slack quantiles fitted per prevRole on train sessions (trace-slack p50: ${slackSummary}; batch waits are 1920s/3600s, so frozen tiers admit on ${eFrozen} estimated turns under ${LEGACY_THRESHOLD ? `min-slack-prob ${MIN_SLACK_P}` : `deadlinePenaltyUsd ${usd(DEADLINE_PENALTY)}`} — interactive turns honestly cannot wait out a batch window). DeepSeek-flash has no batch tier in the catalog: its estimated-measured gap is estimator residual, not routing loss.`, 
    '',
  ];
  const lines = [
    '# Merlin Auto vs recorded Pi spend — history replay simulation',
    '',
    `Input: ${INPUT} (${files.length} files). Catalog pinned ${ESTIMATION_DEFAULTS.pricingDate}; extended profiles vendor-verified 2026-12-29.`,
    `Headline: bracket, not a point forecast — estimated mode (survival fitted on train sessions, per-class writes, uncertainty margin, probabilistic deadline) is the fitted estimate; measured mode (recorded shares, batchCache carried at live scale) is the optimistic bound. No hit rate is assumed; see the bridge and validation sections. No message text was read into outputs.`, 
    '',
    '## Reconciliation and coverage',
    '',
    `- Turns simulated: ${tot.turns}; mapped to a Merlin profile: ${tot.mappedTurns} (${fmt(tot.mappedTurns / Math.max(tot.turns, 1) * 100)}%).`,
    `- Recorded actual spend (usage.cost.total): ${usd(tot.actual)}. Unpriceable models carried at recorded cost: ${usd(tot.unpriceableActual)} over ${tot.turns - tot.mappedTurns} turns.`,
    `- Tokens: input ${fmt(tot.tok.input)}, cacheRead ${fmt(tot.tok.cacheRead)}, cacheWrite ${fmt(tot.tok.cacheWrite)}, output ${fmt(tot.tok.output)}.`,
    `- Error/aborted turns included in both sides: ${tot.errors}. Net Auto-actual on these turns: ${usd(errNet)} — errors do not drive the headline loss (see byStop.csv).`,
    `- Pricing-engine check: measured-mode live repricing reproduces recorded spend where Pi's catalog price equals the vendor price (gpt-5.5 measuredLive $${fmt(recs.filter((r) => r.model === 'gpt-5.5').reduce((s, r) => s + r.mLive, 0))} vs recorded $${fmt(recs.filter((r) => r.model === 'gpt-5.5').reduce((s, r) => s + r.actual, 0))}). Estimated-live residual (eLive-mLive) is in the bridge; the long-age survival overprediction behind part of it is in the validation table. Drift per model: byModel.csv measuredLive column (largest: ${driftTop} — recorded-rate artifacts: DeepSeek shadow ignores the real off-peak clock; legacy Pi rates elsewhere; long-context bands are immaterial to both residual and drift).`, 
    '',
    '## Three totals (cash vs allowance vs shadow)',
    '',
    '| basis | actual $ | Auto $ | saving $ |',
    '| --- | --- | --- | --- |',
    ...['cash', 'allowance'].map((b) => `| ${b} | ${usd(sumBasis(b, (a) => a.actual))} | ${usd(sumBasis(b, (a) => a.auto))} | ${usd(sumBasis(b, (a) => a.actual - a.auto))} |`),
    `| shadow (all) | ${usd(tot.actual)} | ${usd([...headline.values()].reduce((s, a) => s + a.auto, 0))} | ${usd(tot.actual - [...headline.values()].reduce((s, a) => s + a.auto, 0))} |`,
    '',
    'Cash saving is real only at the margin: subscription/allowance turns save allowance units, cash only when the allowance binds or overflows to PAYG.',
    '',
    '## Sensitivity (shadow totals)',
    '',
    `- Auto, no deadline: ${usd([...headline.values()].reduce((s, a) => s + a.autoNone, 0))}`,
    `- Auto, interactive (user turns pinned live): ${usd([...headline.values()].reduce((s, a) => s + a.autoInteract, 0))}`,
    `- All-batch (estimated, where offered; else live): ${usd([...headline.values()].reduce((s, a) => s + a.batch, 0))}`, 
    `- Measured cache mode, trace deadline, batchCacheScale=1: ${usd(recs.reduce((s, r) => s + r.mAutoT, 0))}`,
    `- Measured cache mode, batchCacheScale=0.5: ${usd(recs.reduce((s, r) => s + r.sAutoT, 0))}`,
    `- Estimated cache mode, probabilistic deadline: ${usd(bridge.eAutoT)}`,
    `- Estimated cache mode, no deadline: ${usd(bridge.eAutoN)}`,
    '',
    ...bridgeLines,
    ...componentLines,
    ...thresholdLines,
    ...scenarioLines,
    ...validationLines,
    '## Where Auto loses money',
    '',
    `- Losing turns (Auto > recorded actual): ${lossRecs.length} turns, ${usd(sumLoss)} gross loss.`,
    `- Of the loss, ${usd(overheadLoss)} sits on ${overheadTurns} turns where snapshot+holding exceeds half the Auto price. Auto never exceeds its own live baseline (margin gate), so loss vs recorded decomposes into estimator residual and price drift (bridge above), not freeze overhead; freeze overhead is already netted inside winning batch prices.`, 
    `- Frozen-route losing turns: ${frozenLoss}. Non-frozen losses come from repricing at catalog rates, gateway fees (live reroute on OpenRouter pays the credit fee), and priority/ultrafast picks (see byRoute).`,
    '',
    '### Top losing conversations',
    '',
    '| conversation | loss turns | loss $ |', '| --- | --- | --- |',
    ...topLossBy((r) => r.name ? `${r.session} (${r.name})` : r.session, 20).map(([k, t, u]) => `| ${k} | ${t} | ${usd(u)} |`),
    '',
    '### Top losing projects',
    '',
    '| project | loss turns | loss $ |', '| --- | --- | --- |',
    ...topLossBy((r) => r.cwd, 20).map(([k, t, u]) => `| ${k} | ${t} | ${usd(u)} |`),
    '',
    '### Top losing models',
    '',
    '| model | loss turns | loss $ |', '| --- | --- | --- |',
    ...topLossBy((r) => r.model, 20).map(([k, t, u]) => `| ${k} | ${t} | ${usd(u)} |`),
    '',
    '## By project (top 25)', '', table(sorted.projects, stdCols('project'), 25), '',
    '## By model (top 30)', '', table(sorted.byModel, stdCols('model'), 30), '',
    '## By provider (api/provider)', '', table(sorted.byProvider, stdCols('provider'), 30), '',
    '## By Merlin profile', '', table(sorted.byProfile, stdCols('profile'), 30), '',
    '## By chosen route', '', table(sorted.byRoute, stdCols('route'), 30), '',
    '## Monthly', '', table([...sorted.monthly].sort((a, b) => a.key.localeCompare(b.key)), stdCols('month'), 24), '',
    '## Unpriceable models (carried at recorded cost)', '', table(unpriceableByModel, stdCols('model'), 15), '',
    '### Largest measured-live drift vs recorded (per model)',
    '',
    '| model | actual $ | measuredLive $ | drift $ |', '| --- | --- | --- | --- |',
    ...[...sorted.byModel].sort((a, b) => Math.abs(b.mLive - b.actual) - Math.abs(a.mLive - a.actual)).slice(0, 15).map((a) => `| ${a.key} | ${usd(a.actual)} | ${usd(a.mLive)} | ${usd(a.mLive - a.actual)} |`),
    '',
    'Full CSVs per grain: conversations, projects, families, daily, weekly, monthly, byModel, byProvider, byProfile, byRoute, byBasis, byStop. Per-turn facts: turns.ndjson.',
    '',
    `Method limits: two passes — parse all turns, fit survival/slack on train sessions, then price. Estimated mode reconstructs the eligible prefix from the branch-parent assistant turn (parentId-faithful, same api/provider/model; rendered prompt and breakpoint offsets are not stored, so prefix is approximate while timestamps, write classes, and written tokens are exact). Batch cache in estimated mode is the fitted survival at age+wait, not sampled ground truth: turns ran live, so measured batchCache remains the optimistic bound and real batch sampling is future work. Long-age survival is weakly identified: only ${fmt(longGapShare * 100)}% of turns have gap >= 300s. ToolSeconds is proxied from inter-request gaps. DeepSeek off-peak uses the UTC weekday window; CN holidays not modeled. Catalog prices are pinned at 2026-12-23/29, not historical (price drift is reported separately in the bridge). Feasibility (queue/host fit) is reported via frozen counts and added wait hours in CSVs, not gated per turn. Deadline admission uses 5-point fitted slack quantiles (p10/25/50/75/90) and expected cost with live fallback plus deadlinePenaltyUsd; --min-slack-prob=0.5 restores the legacy threshold gate. Survival probes are keyed by age × write class × same/cross-branch × turnIndex band × prefill-size band with hierarchical shrinkage; held-out calibration is train/test split by session hash. Cost components in the component table come from the chosen headline route's breakdown (other = storage/fee/snapshot/holding). Scenario costs assume the stated levers (bands in the assumptions line) with no quality evaluation; model downshift is limited to frontier profiles at task boundaries and replaces the headline route cost, effort/masking reprice the headline route, background-lane is the no-deadline Auto total, and ttl reclassifies written tokens to the gap-survival best write class. Scenario totals are shadow estimates, not point forecasts.`,
  ];
  writeFileSync(path.join(OUT, 'report.md'), `${lines.join('\n')}\n`);
  writeFileSync(path.join(OUT, 'summary.json'), `${JSON.stringify({ input: INPUT, files: files.length, turns: tot.turns, mappedTurns: tot.mappedTurns, actual: tot.actual, unpriceableActual: tot.unpriceableActual, tokens: tot.tok, lossTurns: lossRecs.length, lossUsd: sumLoss, params: { holdUtil: HOLD_RATE, pricingDate: ESTIMATION_DEFAULTS.pricingDate, marginZ: MARGIN_Z, minSlackProb: MIN_SLACK_P, deadlinePenaltyUsd: DEADLINE_PENALTY, deadlineRule: LEGACY_THRESHOLD ? 'threshold' : 'expected-cost' }, bridge, components, deadlineThresholds: { t05: thrTotals.t05, tP: thrTotals.tP, t09: thrTotals.t09, t10: thrTotals.t10, pStarMedian },
    scenarios: {
      enabled: [...SCENARIOS],
      assumptions: { explorationShare: EXPLORATION_SHARE, cascadeEscalation: CASCADE_ESCALATION, escalationBands: ESCALATION_BANDS, effortBands: EFFORT_BANDS, maskingBands: MASKING_BANDS, frontierProfiles: [...FRONTIER] },
      modelDownshift: SCENARIOS.has('model-downshift') ? { bands: scSums.down, escalationBands: ESCALATION_BANDS, turnsSwitched: scCounts.downTurns } : null,
      effort: SCENARIOS.has('effort') ? { bands: scSums.effort, effortBands: EFFORT_BANDS } : null,
      masking: SCENARIOS.has('masking') ? { bands: scSums.mask, keepBands: MASKING_BANDS } : null,
      backgroundLane: SCENARIOS.has('background-lane') ? { total: scSums.bg, turnsWithFrozen: scCounts.bgFrozen } : null,
      ttl: SCENARIOS.has('ttl') ? { total: scSums.ttl, turnsChanged: scCounts.ttlTurns } : null,
    },
    validation: { probes: validation.probes, mae: validation.mae, brier: validation.brier, gatePass } }, null, 1)}\n`);
  console.log(`simulate-history: done. ${tot.turns} turns, actual ${usd(tot.actual)}, report at ${path.join(OUT, 'report.md')}`);
}
const existsSyncSafe = (p: string): boolean => { try { return statSync(p).isDirectory(); } catch { return false; } };
await main();
