/* Replay canonical sessions. Oxford and every fixed wire arm use the calculator's
   event loop and bill. The CLI only selects arms, adapts files and reports. */
import { createHash } from 'node:crypto';
import { appendFileSync, createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';
import {
  ESTIMATION_DEFAULTS, chooseTurn, cloneCacheState, createCacheState, expectedFrozenCost,
  slackFeasibleProbability, type CacheState,
} from '../apps/web/src/data/batch-estimation.ts';
import { DIRECT_PROFILES } from '../apps/web/src/data/batch-catalog-direct.ts';
import type { ProviderProfile, Route } from '../apps/web/src/data/batch-catalog-shared.ts';
import type { SlackQuantiles } from '../apps/web/src/data/batch-workloads.ts';
import {
  DEFAULT_WIRE_MIN_MARGIN, WIRE_POOL_SWITCH_KAPPA, isWireRoutable,
  wireGapModelFromData, type WireActionCandidate, type WireGapModelData,
} from '../apps/web/src/data/wire-router.ts';
import {
  DEFAULT_WIRE_EVAL_SETTINGS as defaults, advanceWireClock, evalWireTurn, replayWireSession, tierOf, wireArrivalMs,
  type WireEvalSettings, type WireLineageClock, type WireReplayEvent, type WireReplayTurn as Turn, type WireTurnEval,
} from '../apps/web/src/data/wire-eval.ts';
import type { ForecastTransition, OxfordForecast } from '../apps/web/src/data/oxford-forecast.ts';
import { fixedArms, isolatedProfile } from '../apps/web/src/data/wire-policies.ts';
import { warmingConfig } from '../apps/web/src/data/wire-warming.ts';
import { ALL } from './lib/replay-catalog.ts';
import { collectNdjsonFiles, sessionInTrain } from './lib/wire-telemetry-io.ts';

const arg = (name: string, fallback = ''): string =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const flag = (name: string) => process.argv.includes(`--${name}`) || arg(name) !== '';
const numberArg = (name: string, fallback: number): number => {
  const value = Number(arg(name, String(fallback)));
  if (!Number.isFinite(value) || value < 0) throw new Error(`--${name} requires a non-negative number`);
  return value;
};
const listArg = (name: string, fallback: string[]) => [...new Set(arg(name, fallback.join(','))
  .split(',').map(s => s.trim()).filter(Boolean))];
const choice = <T extends string>(name: string, ...values: T[]): T => {
  const value = arg(name, values[0]) as T;
  if (!values.includes(value)) throw new Error(`--${name} must be ${values.join('|')}, got '${value}'`);
  return value;
};
const input = arg('input');
const out = path.resolve(arg('out'));
if (!input || !arg('out')) throw new Error('--input=<canonical-ndjson-dir-or-file> and --out=<dir> are required');
if (out === path.join(process.env.HOME ?? '', 'merlin-history-sim/out')) throw new Error('refusing to overwrite baseline history-sim');
if (flag('batch-pool')) throw new Error('Use --pools=isolated|catalog to select route pools');
const suite = choice('suite', 'latest');
const pools = choice('pools', 'isolated', 'catalog');
const clock = choice('clock', 'wire', 'trace');
const emitTurns = choice('emit-turns', 'none', 'live', 'all');
const limit = flag('limit-turns') ? Math.trunc(numberArg('limit-turns', 0)) : Infinity;
const harnesses = new Set(listArg('harness', []));
const profileIds = listArg('profiles', DIRECT_PROFILES.filter(isWireRoutable).map(p => p.id));
const profiles = profileIds.map(id => {
  const profile = ALL.get(id);
  if (!profile) throw new Error(`Unknown profile '${id}'`);
  return pools === 'isolated' ? isolatedProfile(profile) : profile;
});
const registry = profiles.map(profile => {
  const fixed = fixedArms(profile);
  const autoRoutes = Object.values(fixed).filter(c => c.route !== 'live' && !c.writeId && !c.staticWriteId).map(c => c.route);
  return { profile, fixed, autoRoutes };
});
const fixedNames = [...new Set(registry.flatMap(r => Object.keys(r.fixed)))];
const valid = [...fixedNames, 'auto', 'wire-gap', 'wire-gap-warm'];
const policies = listArg('policies', [...fixedNames, clock === 'wire' ? 'wire-gap' : 'auto']);
if (!profiles.length || !policies.length) throw new Error('Select at least one profile and policy');
for (const name of policies) {
  if (!valid.includes(name)) throw new Error(`Unknown policy '${name}' (valid: ${valid.join(',')})`);
  if (clock === 'trace' && name.startsWith('wire-gap')) throw new Error(`${name} requires --clock=wire; --clock=trace is unsupported`);
}

const tierWaitSeconds: WireEvalSettings['tierWaitSeconds'] = { ...defaults.tierWaitSeconds };
for (const part of listArg('tier-wait', [])) {
  const [route, seconds, extra] = part.split(':');
  const key = route as Route;
  if (!seconds || extra !== undefined || !Number.isFinite(+seconds) || +seconds < 0 || !profiles.some(p => tierOf(p, key))) {
    throw new Error(`Invalid --tier-wait entry '${part}'; expected route:seconds`);
  }
  tierWaitSeconds[key] = +seconds;
}
const settings: WireEvalSettings = {
  ...defaults, tierWaitSeconds, pricingDate: arg('pricing-date', defaults.pricingDate),
  deadlinePenaltyUsd: numberArg('deadline-penalty', defaults.deadlinePenaltyUsd),
  batchCacheScale: numberArg('batch-cache-scale', defaults.batchCacheScale),
  implicitTtlSeconds: flag('implicit-ttl-sec') ? numberArg('implicit-ttl-sec', 0) : defaults.implicitTtlSeconds,
  tokenScale: numberArg('token-scale', defaults.tokenScale), outputScale: numberArg('output-scale', defaults.outputScale),
  staticScope: choice('static-scope', 'session'), openaiInstructions: choice('openai-instructions', 'developer', 'top-level'),
};
const sessionWaitBudgetSec = numberArg('session-wait-budget-sec', 0);
// Only the wire event loop reserves a shared budget in simulated arrival order.
if (sessionWaitBudgetSec && (clock === 'trace' || policies.includes('auto'))) {
  throw new Error('--session-wait-budget-sec requires --clock=wire without auto');
}
const margin = numberArg('wire-min-margin', DEFAULT_WIRE_MIN_MARGIN);
const kappa = numberArg('wire-kappa', WIRE_POOL_SWITCH_KAPPA);
const priorN = flag('wire-prior-n') ? numberArg('wire-prior-n', 0) : undefined;
if (flag('warming-mode')) throw new Error('Warming uses the conditional gap model; remove --warming-mode');
const warming = warmingConfig({
  maxTokensZeroSupported: !flag('warming-max-tokens-one'), streaming: flag('warming-streaming'),
});

/* Both priors describe the same training turns. Never fill a missing fold
   with the pooled forecast: it includes both evaluation datasets. */
const externalPrior = process.argv.some(a => /^--wire-(model|forecast)(=|$)/.test(a));
if (externalPrior && (!arg('wire-model') || !arg('wire-forecast'))) {
  throw new Error('Supply both --wire-model=FILE and --wire-forecast=FILE');
}
if (externalPrior && clock !== 'wire') throw new Error('External Oxford priors require --clock=wire');
const artifact = <T>(name: string, bundled: string) => {
  const file = arg(name);
  const text = readFileSync(file || new URL(`../apps/web/src/data/${bundled}`, import.meta.url), 'utf8');
  return { data: JSON.parse(text) as T, source: file || `bundled:${bundled}`, sha256: createHash('sha256').update(text).digest('hex') };
};
const positiveInt = (n: number) => Number.isSafeInteger(n) && n > 0;
const validOutcome = (o: ForecastTransition) => o && positiveInt(o.count) && (o.next === 'tool' || o.next === 'user')
  && (o.kind === 'append' ? positiveInt(o.growth)
    : (o.kind === 'mutation' || o.kind === 'compaction') && Number.isFinite(o.ratio) && o.ratio >= 0);
const validateTransitions = ({ transitions }: OxfordForecast, { counts }: WireGapModelData) => {
  let total = 0;
  for (const key of ['user', 'tool'] as const) {
    const row = transitions?.[key], { n, term } = counts.termByTrigger[key];
    if (!row || !positiveInt(row.count) || row.count !== n - term || !Array.isArray(row.outcomes)
        || !row.outcomes.every(validOutcome) || row.outcomes.reduce((sum, o) => sum + o.count, 0) !== row.count) {
      throw new Error(`Invalid --wire-forecast ${key} transitions or inconsistent --wire-model counts`);
    }
    total += row.count;
  }
  if (total !== counts.globalN - counts.globalTerm) throw new Error('Inconsistent Oxford transition total');
};
const validateSources = ({ target, provenance: { sources } }: OxfordForecast, { provenance, counts }: WireGapModelData) => {
  const expected = ['fi16', 'pi-local'].filter(id => id !== target);
  if ((target !== 'pooled' && expected.length !== 1) || !Array.isArray(sources)
      || sources.length !== expected.length || provenance.sources.length !== expected.length) {
    throw new Error('Invalid Oxford forecast target or training sources');
  }
  for (const id of expected) {
    const model = provenance.sources.find(s => s?.id === id || (id === 'fi16' && s?.id === 'freeinference-16w'));
    const s = sources.find(s => s?.source === id);
    if (!s || !model || typeof model.label !== 'string' || !model.label.trim() || typeof s.datasetSha256 !== 'string'
        || !/^[a-f0-9]{64}$/.test(s.datasetSha256) || !positiveInt(s.sessions) || !positiveInt(s.turns) || s.sessions > s.turns
        || s.sessions !== model.sessions || s.turns !== model.turns) throw new Error(`Mismatched Oxford source provenance: ${id}`);
  }
  if (sources.reduce((sum, s) => sum + s.turns, 0) !== counts.globalN) throw new Error('Inconsistent Oxford training turn count');
};
const validatePair = (forecast: OxfordForecast, data: WireGapModelData) => {
  const { split, createdAt, fineTunedFrom, priorStrength } = data.provenance;
  if (forecast?.schemaVersion !== 1 || !forecast.provenance || !Number.isFinite(Date.parse(createdAt))
      || fineTunedFrom !== undefined || priorStrength !== undefined || (split !== 'train' && split !== 'all')
      || forecast.provenance.split !== split) throw new Error('Invalid Oxford schema, pretraining provenance or split');
  validateSources(forecast, data);
  validateTransitions(forecast, data);
};
const loadPrior = () => {
  const gap = artifact<WireGapModelData>('wire-model', 'wire-gap-prior.json');
  const future = artifact<OxfordForecast>('wire-forecast', 'oxford-results/forecast.json');
  const { model } = wireGapModelFromData(gap.data, priorN === undefined ? undefined : { priorN });
  const forecast = future.data;
  validatePair(forecast, gap.data);
  const info = { ...gap.data.provenance, source: gap.source, priorSha256: gap.sha256 };
  const forecastInfo = { ...forecast.provenance, source: future.source, forecastSha256: future.sha256, target: forecast.target };
  return { model, forecast, info, forecastInfo };
};
const files = collectNdjsonFiles(input);
if (!files.length) throw new Error(`No turns.ndjson under ${input}`);
const prior = clock === 'wire' ? loadPrior() : undefined;
const turnsFile = path.join(out, 'turns.ndjson');
if (emitTurns !== 'none' && files.some(file => path.resolve(file) === turnsFile)) throw new Error('Refusing to overwrite replay input');
async function* sessions() {
  const seen = new Set<string>();
  let turns: Turn[] = [], count = 0;
  for (const file of files) {
    const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
    for await (const line of lines) {
      if (count >= limit) { if (turns.length) yield turns; return; }
      if (!line.trim()) continue;
      const t = JSON.parse(line) as Turn;
      if (harnesses.size && !harnesses.has(t.harness)) continue;
      if (!turns.length || turns[0].session !== t.session) {
        if (turns.length) yield turns;
        if (!t.session || seen.has(t.session)) throw new Error(`Missing or non-contiguous session '${t.session}'`);
        seen.add(t.session); turns = [];
      }
      turns.push(t); count++;
    }
  }
  if (turns.length) yield turns;
}

/* Only the separate auto comparator fits train-set slack to the next user request. */
const trigger = (t: Turn) => t.stepTrigger === 'user' ? 'user' : 'tool';
const quantiles = (values: number[]): SlackQuantiles => {
  values.sort((a, b) => a - b);
  const q = (p: number) => values[Math.floor(p * values.length)];
  return [q(0.1), q(0.25), q(0.5), q(0.75), q(0.9)];
};
const slack = new Map<string, SlackQuantiles>();
if (policies.includes('auto')) {
  const groups = { user: [] as number[], tool: [] as number[] };
  for await (const turns of sessions()) {
    if (!sessionInTrain(turns[0].session)) continue;
    let next: number | undefined;
    for (const t of turns.reverse()) {
      if (next !== undefined) groups[trigger(t)].push(Math.max(0, next - t.startMs) / 1000);
      if (trigger(t) === 'user') next = t.startMs;
    }
  }
  for (const [key, values] of Object.entries(groups)) if (values.length) slack.set(key, quantiles(values));
}

const delayBounds = [1, 5, 30, 60, 300, 900, 1800, 3600, 7200, 21_600, 86_400, Infinity];
const counts = (): Record<string, number> => ({});
const newAcc = () => ({
  turns: 0, testTurns: 0, costUsd: 0, testCostUsd: 0, readTokens: 0, writeTokens: 0, ordinaryTokens: 0,
  outTokens: 0, totTokens: 0, waitSec: 0, batchTurns: 0, nonLiveTurns: 0, routeCounts: counts(),
  diagCachedTokens: 0, writesByClass: counts(), addedDelaySecSum: 0, delayHist: delayBounds.map(() => 0),
  responseLagSecSum: 0, sessionWallSecSum: 0, sessionWallCount: 0,
  warmCount: 0, warmCostUsd: 0, testWarmCostUsd: 0, warmReadTokens: 0, warmWriteTokens: 0, warmDelaySec: 0, warmStops: counts(),
});
type Acc = ReturnType<typeof newAcc>;
type Arm = { profile: ProviderProfile; policy: string; fixed?: WireActionCandidate; autoRoutes: Route[]; acc: Acc };
const arms: Arm[] = registry.flatMap(({ profile, fixed, autoRoutes }) => policies
  .filter(name => !fixedNames.includes(name) || fixed[name])
  .map(policy => ({ profile, policy, fixed: fixed[policy], autoRoutes, acc: newAcc() })));
const increment = (map: Record<string, number>, key: string, n = 1) => { map[key] = (map[key] ?? 0) + n; };
const rows: string[] = [];
const flushRows = () => {
  if (rows.length) appendFileSync(turnsFile, rows.join('\n') + '\n');
  rows.length = 0;
};
type Event = Pick<WireReplayEvent, 't' | 'turnIndex' | 'sourceIndex' | 'submittedMs' | 'committed'>;
const observe = ({ profile, policy, acc }: Arm, { t, turnIndex, sourceIndex, submittedMs, committed }: Event) => {
  const { outcome, priced, inputTokens, execEndMs } = committed;
  const { readTokens: read, writeTokens: write, ordinaryTokens: ordinary } = outcome;
  if (read + write + ordinary !== inputTokens) throw new Error(`Token mismatch: ${t.session}/${t.step} ${profile.id}/${policy}`);
  const route = priced.tier.id, output = Math.max(0, Math.round(t.out * settings.outputScale));
  acc.outTokens += output; acc.diagCachedTokens += Math.max(0, t.diagCached);
  if (route === 'batch') acc.batchTurns++;
  if (route !== 'live') acc.nonLiveTurns++;
  increment(acc.routeCounts, route);
  for (const w of outcome.writeClasses) increment(acc.writesByClass, w.classId, w.tokens);
  const delay = Math.max(0, execEndMs - t.endMs) / 1000;
  acc.addedDelaySecSum += delay; acc.delayHist[delayBounds.findIndex(bound => delay < bound)]++;
  acc.responseLagSecSum += (execEndMs - submittedMs) / 1000;
  if (emitTurns === 'none' || (emitTurns === 'live' && policy !== 'live-default')) return;
  if (rows.length >= 20_000) flushRows();
  rows.push(JSON.stringify({
    session: t.session, lineageId: t.lineageId || t.session, step: t.step, turnIndex, sourceIndex, profile: profile.id, policy, route,
    read, write, writeClass: outcome.writeClassId ?? null, ordinary, out: output, costUsd: priced.expectedCost,
    waitSec: priced.waitSeconds, submittedMs, execStartMs: outcome.execStartMs, execEndMs, stepTrigger: t.stepTrigger,
  }));
};

/* Only trace and auto comparisons need a separate cursor. */
const cursor = () => ({
  ready: -Infinity, previous: new Map<string, { state: CacheState; t: Turn; clock: WireLineageClock; age: number }>(),
});
type Cursor = ReturnType<typeof cursor>;
const autoTurn = ({ profile, autoRoutes }: Arm, state: CacheState, t: Turn, prevT: Turn | null, submitted: number) => {
  const evaluate = (route: Route) => evalWireTurn(cloneCacheState(state), profile, route, t, prevT, submitted, {}, settings);
  const live = evaluate('live');
  const q = slack.get(trigger(t));
  const shift = Math.max(0, submitted - t.startMs) / 1000;
  const events = [live, ...autoRoutes.map(evaluate)];
  const prices = events.map(({ priced }) => {
    if (priced === live.priced) return priced;
    const p = q && priced.waitSeconds > 0 ? slackFeasibleProbability(q, priced.waitSeconds + shift) : 1;
    return { ...priced, expectedCost: expectedFrozenCost(priced.expectedCost, live.priced.expectedCost, p, settings.deadlinePenaltyUsd) };
  });
  return events[prices.indexOf(chooseTurn(prices, live.priced, ESTIMATION_DEFAULTS.cacheMarginZ))];
};
const comparisonTurn = (arm: Arm, c: Cursor, t: Turn, sourceIndex: number): Event => {
  const lineage = t.lineageId, prev = c.previous.get(lineage);
  const turnIndex = prev?.age ?? 0, state = prev?.state ?? createCacheState();
  const submittedMs = clock === 'trace' ? Math.max(t.startMs, c.ready) : wireArrivalMs(prev?.clock, prev?.t, t);
  const prevT = prev?.t ?? null;
  let committed: WireTurnEval;
  if (arm.policy === 'auto') committed = autoTurn(arm, state, t, prevT, submittedMs);
  else committed = evalWireTurn(state, arm.profile, arm.fixed!.route, t, prevT, submittedMs, arm.fixed!, settings);
  c.ready = committed.execEndMs;
  c.previous.set(lineage, { t, state: committed.state, age: turnIndex + 1, clock: advanceWireClock(prev?.clock, c.ready, submittedMs) });
  return { t, turnIndex, sourceIndex, submittedMs, committed };
};
const comparison = (arm: Arm, turns: Turn[]) => {
  const c = cursor();
  let start = Infinity, end = -Infinity, totalCostUsd = 0, readTokens = 0, writeTokens = 0;
  let ordinaryTokens = 0, totalTokens = 0, waitSecTotal = 0;
  for (const [index, t] of turns.entries()) {
    const event = comparisonTurn(arm, c, t, index);
    observe(arm, event);
    const { priced, outcome, inputTokens, execEndMs } = event.committed;
    start = Math.min(start, event.submittedMs); end = Math.max(end, execEndMs);
    totalCostUsd += priced.expectedCost; waitSecTotal += priced.waitSeconds;
    readTokens += outcome.readTokens; writeTokens += outcome.writeTokens;
    ordinaryTokens += outcome.ordinaryTokens; totalTokens += inputTokens;
  }
  return { totalCostUsd, readTokens, writeTokens, ordinaryTokens, totalTokens, waitSecTotal, wallHours: (end - start) / 3_600_000 };
};
const observeWarm = (acc: Acc, bill: ReturnType<typeof replayWireSession>, test: boolean) => {
  acc.warmCount += bill.warmPings; acc.warmCostUsd += bill.warmCostUsd;
  acc.warmReadTokens += bill.warmReadTokens; acc.warmWriteTokens += bill.warmWriteTokens;
  acc.warmDelaySec += bill.warmDelaySec;
  if (test) acc.testWarmCostUsd += bill.warmCostUsd;
  for (const [reason, count] of Object.entries(bill.warmStops)) increment(acc.warmStops, reason, count);
};
const billArm = (arm: Arm, turns: Turn[], test: boolean) => {
  const { profile, fixed, policy, acc } = arm;
  if (!prior || policy === 'auto') return comparison(arm, turns);
  const bill = replayWireSession({
    profile, fixed, turns, settings, model: prior.model, forecast: prior.forecast, kappa, margin, sessionWaitBudgetSec,
    warming: policy === 'wire-gap-warm' ? warming : undefined, onTurn: event => observe(arm, event),
  });
  if (policy === 'wire-gap-warm') observeWarm(acc, bill, test);
  return bill;
};
const replay = (arm: Arm, turns: Turn[], test: boolean) => {
  const { acc } = arm;
  const bill = billArm(arm, turns, test);
  if (test) { acc.testTurns += turns.length; acc.testCostUsd += bill.totalCostUsd; }
  acc.turns += turns.length; acc.costUsd += bill.totalCostUsd; acc.waitSec += bill.waitSecTotal;
  acc.readTokens += bill.readTokens; acc.writeTokens += bill.writeTokens;
  acc.ordinaryTokens += bill.ordinaryTokens; acc.totTokens += bill.totalTokens;
  acc.sessionWallCount++; acc.sessionWallSecSum += bill.wallHours * 3600;
};

const p90Delay = (acc: Acc) => {
  let cum = 0;
  const index = acc.delayHist.findIndex(n => (cum += n) >= 0.9 * acc.turns);
  return Math.min(delayBounds[index], 1e9);
};
const summary = ({ acc, profile, policy, fixed }: Arm) => {
  const live = arms.find(a => a.profile === profile && a.policy === 'live-default')?.acc;
  const pct = (base: number | undefined, value: number) => base ? 100 * (1 - value / base) : 0;
  return {
    k: `${profile.id}|${policy}`, profileId: profile.id, policy, policyClass: fixed ? 'fixed' : 'causal',
    ...acc, delayHist: undefined, meanProviderWaitSec: acc.waitSec / acc.turns,
    meanResponseLagSec: acc.responseLagSecSum / acc.turns, meanSessionWallHours: acc.sessionWallSecSum / 3600 / acc.sessionWallCount,
    meanTraceSlipSec: acc.addedDelaySecSum / acc.turns, p90TraceSlipSecUpper: p90Delay(acc),
    hitRateTokens: acc.totTokens ? acc.readTokens / acc.totTokens : 0,
    savingsVsLiveDefaultPct: pct(live?.costUsd, acc.costUsd), testSavingsVsLiveDefaultPct: pct(live?.testCostUsd, acc.testCostUsd),
  };
};
const tierManifest = (p: ProviderProfile) => p.tiers.map(tier => ({
  id: tier.id, cachePool: tier.cachePool ?? 'shared', typicalWaitSeconds: tier.typicalWaitSeconds,
  freezeWhileWaiting: tier.freezeWhileWaiting, minTokens: tier.cache.minTokens,
  recomputeTokens: tier.cache.recomputeTokens, writes: tier.cache.writes, futureWrite: tier.cache.futureWrite, bands: tier.bands,
}));
const manifest = {
  input, files, pricingDate: settings.pricingDate, profiles: profileIds, suite, policies,
  fixed: Object.fromEntries(registry.map(r => [r.profile.id, r.fixed])),
  flags: {
    ...settings, deadlinePenalty: settings.deadlinePenaltyUsd, implicitTtlSeconds: settings.implicitTtlSeconds ?? null,
    pools, emitTurns, limitTurns: limit, harnessFilter: [...harnesses], clock, wireMinMargin: margin, wireSwitchKappa: kappa,
    sessionWaitBudgetSec, warmingConfig: policies.includes('wire-gap-warm') ? warming : null,
    wireModelCells: prior?.model.cellsBuilt ?? null, wireModelSource: prior?.info ?? null, wirePriorNOverride: priorN ?? null,
    wireForecastSource: prior?.forecastInfo ?? null,
  },
  basis: 'Pure vendor PAYG list price; no snapshot or hold overhead.',
  tiers: Object.fromEntries(profiles.map(p => [p.id, tierManifest(p)])), slackQuantiles: Object.fromEntries(slack),
  assumptions: [
    'Token counts are scaled, not retokenised. Cache retention and batch hits are estimates, not guarantees.',
    'Wire arrivals follow each lineage response plus trace silence. Trace mode serializes the session.',
    'Oxford has no latency penalty. Bundled priors pool both datasets; replay input independence is not verified.',
    'Only auto fits slack on replay training sessions.',
    'Warm is opt-in for Anthropic Live. Charges include trailing pings, excluded from real-turn tokens and hit rates.',
    'Arrivals win timer ties. In-flight pings delay their lineage only; wall time ends at the last real response.',
  ],
};
mkdirSync(out, { recursive: true });
if (emitTurns !== 'none') writeFileSync(turnsFile, '');
let count = 0;
for await (const turns of sessions()) {
  const test = !sessionInTrain(turns[0].session);
  for (const arm of arms) replay(arm, turns, test);
  count += turns.length;
}
flushRows();
if (!count) throw new Error('No matching turns');
const result = { turns: count, pricingDate: settings.pricingDate, policies: arms.map(summary) };
writeFileSync(path.join(out, 'summary.json'), JSON.stringify(result, null, 2));
writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`wrote ${out} turns=${count} policies=${arms.length}`);
