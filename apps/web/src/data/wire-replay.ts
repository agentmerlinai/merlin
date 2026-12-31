/* Each lineage serializes its own cache lookups and writes. No other lineage
   can read that state, so resolve execution at submission, reserve wait then,
   and expose output and duration to the session only at completion. */
import { cloneCacheState, createCacheState, type CacheState } from './batch-estimation.ts';
import {
  advanceWireClock, causalDurationMs, causalOutTokens, durMs, evalWireTurn, evaluateWireDecision,
  validateWireScope, wireArrivalMs, wireWaitAllowed, type WireConversationOptions, type WireDecisionResult,
  type WireLineageClock, type WireReplayTurn, type WireTurnEval,
} from './wire-eval.ts';
import type { WireActionCandidate } from './wire-router.ts';
import {
  executeWarmPing, planNextWarm, warmAfterTurn, warmingConfig, warmTimerMs, type NextWarmInput, type WarmingConfig,
} from './wire-warming.ts';

export type WireReplayEvent = {
  t: WireReplayTurn;
  turnIndex: number; // Zero-based lineage age, independent of the gap window.
  sourceIndex: number;
  submittedMs: number;
  priorIdleGapSec: number;
  pastIdleGapsSec: readonly number[];
  committed: WireTurnEval;
  decision?: WireDecisionResult;
};
type Options = WireConversationOptions & {
  fixed?: WireActionCandidate;
  warming?: Partial<WarmingConfig>;
  onTurn?: (event: WireReplayEvent) => void;
};
type Lineage = { indices: number[]; turnIndex: number; state: CacheState; clock?: WireLineageClock; warm?: NextWarmInput };
type Event = { atMs: number; sourceIndex: number; line: Lineage; completion: boolean; timer?: NextWarmInput; arrivedMs?: number };
type History = { durations: number[]; outputs: number[]; usedFrozen: number };

const lineagesOf = (turns: readonly WireReplayTurn[]): Lineage[] => {
  const lines = new Map<string, Lineage>();
  for (const [i, t] of turns.entries()) {
    if (t.session !== turns[0].session) throw new Error('Replay requires a single session');
    durMs(t);
    let line = lines.get(t.lineageId);
    if (!line) {
      line = { indices: [], turnIndex: 0, state: createCacheState() };
      lines.set(t.lineageId, line);
    }
    line.indices.push(i);
  }
  return [...lines.values()];
};

const validateSettings = ({ settings, sessionWaitBudgetSec = 0 }: Options): void => {
  const waits = [sessionWaitBudgetSec, ...Object.values(settings?.tierWaitSeconds ?? {})];
  if (waits.some(sec => !Number.isFinite(sec) || sec < 0)) throw new Error('Invalid wire wait clock');
  validateWireScope(settings);
};

/* Pop earliest. A response ready exactly at submission is observable. */
const latestFirst = (a: Event, b: Event) => b.atMs - a.atMs
  || Number(a.completion) - Number(b.completion) || Number(!!b.timer) - Number(!!a.timer) || b.sourceIndex - a.sourceIndex;
const nextEvent = (events: Event[]) => {
  if (events.length > 1) events.sort(latestFirst);
  return events.pop();
};
const previous = (line: Lineage, turns: readonly WireReplayTurn[]) => line.turnIndex ? turns[line.indices[line.turnIndex - 1]] : null;
const arrivalOf = (line: Lineage, turns: readonly WireReplayTurn[]): Event => {
  const sourceIndex = line.indices[line.turnIndex];
  const atMs = wireArrivalMs(line.clock, previous(line, turns), turns[sourceIndex]);
  return { line, sourceIndex, atMs, completion: false };
};
const schedule = (line: Lineage, sourceIndex: number, events: Event[]) => {
  const timer = line.warm;
  if (timer) events.push({ line, sourceIndex, timer, atMs: warmTimerMs(timer), completion: false });
};
const complete = (event: Event, history: History, turns: readonly WireReplayTurn[], events: Event[]): void => {
  const { line, sourceIndex } = event;
  const t = turns[sourceIndex];
  history.durations.push(durMs(t));
  history.outputs.push(t.out);
  if (history.outputs.length > 32) {
    history.durations.shift();
    history.outputs.shift();
  }
  schedule(line, sourceIndex, events);
  if (++line.turnIndex < line.indices.length) events.push(arrivalOf(line, turns));
};

const commit = (opts: Options, event: Event, history: History, decision?: WireDecisionResult) => {
  const { line, sourceIndex, atMs } = event;
  const action = decision ? decision.candidates[decision.chosenIndex] : opts.fixed;
  if (!action) throw new Error('No wire action selected');
  const price = (state: CacheState, choice: WireActionCandidate) => evalWireTurn(
    state, opts.profile, choice.route, opts.turns[sourceIndex], previous(line, opts.turns), atMs, choice, opts.settings,
  );
  // A fixed action may be unaffordable. Do not mutate the cache on a rejected quote.
  const quote = opts.fixed && opts.sessionWaitBudgetSec ? cloneCacheState(line.state) : line.state;
  let ev = price(quote, action);
  if (!wireWaitAllowed(ev.priced, opts.sessionWaitBudgetSec, history.usedFrozen)) {
    if (decision) throw new Error('Decision exceeded the session wait budget');
    ev = price(line.state, { route: 'live' });
  }
  if (ev.priced.tier.freezeWhileWaiting) history.usedFrozen += ev.priced.waitSeconds;
  line.state = ev.state;
  line.clock = advanceWireClock(line.clock, ev.execEndMs, event.arrivedMs ?? atMs);
  if (decision) line.clock.poolIndex = decision.evals[decision.chosenIndex].poolIndex;
  return ev;
};

const submit = (opts: Options, event: Event, history: History, config?: WarmingConfig): WireReplayEvent => {
  const { line, sourceIndex, atMs: submittedMs } = event;
  const { clock, turnIndex } = line;
  const prevT = previous(line, opts.turns);
  const t = opts.turns[sourceIndex];
  const priorIdleGapSec = clock ? ((event.arrivedMs ?? submittedMs) - clock.readyMs) / 1000 : 0;
  const pastIdleGapsSec = clock?.gapsSec ?? [];
  const prediction = opts.fixed && !config ? undefined : evaluateWireDecision({
    t, prevT, submittedMs, priorIdleGapSec, pastIdleGapsSec, turnIndex, state: line.state, incumbentPool: clock?.poolIndex,
    durMsEst: causalDurationMs(history.durations), outEst: causalOutTokens(history.outputs), usedFrozenWaitSec: history.usedFrozen,
    profile: opts.profile, model: opts.model, settings: opts.settings, margin: opts.margin, kappa: opts.kappa,
    sessionWaitBudgetSec: opts.sessionWaitBudgetSec, planning: opts.planning, forecast: opts.forecast,
  });
  const decision = opts.fixed ? undefined : prediction;
  const committed = commit(opts, event, history, decision);
  if (config && prediction) line.warm = warmAfterTurn(opts.profile, committed, prediction, config, opts.settings);
  return { t, sourceIndex, turnIndex, submittedMs, priorIdleGapSec, pastIdleGapsSec, committed, decision };
};

const newBill = () => ({
  totalCostUsd: 0, readTokens: 0, totalTokens: 0, wallHours: 0, waitSecTotal: 0, writeTokens: 0, ordinaryTokens: 0,
  warmPings: 0, warmCostUsd: 0, warmReadTokens: 0, warmWriteTokens: 0, warmDelaySec: 0, warmStops: {} as Record<string, number>,
});
type Bill = ReturnType<typeof newBill>;
const fireTimer = ({ line, sourceIndex, timer }: Event, events: Event[], bill: Bill) => {
  if (!timer || timer !== line.warm) return; // Superseded by a real arrival.
  const { fire, reason } = planNextWarm(timer);
  if (!fire) {
    bill.warmStops[reason] = (bill.warmStops[reason] ?? 0) + 1;
    line.warm = undefined;
    return;
  }
  const ping = executeWarmPing(timer, fire);
  bill.warmPings++;
  bill.totalCostUsd += ping.costUsd;
  bill.warmCostUsd += ping.costUsd;
  bill.warmReadTokens += ping.readTokens;
  bill.warmWriteTokens += ping.writeTokens;
  line.warm = { ...timer, entry: ping.entry, prevReadyMs: ping.execEndMs };
  schedule(line, sourceIndex, events);
};

/* A request cancels an unfired timer, never an in-flight charge. Requeue at
   completion so other lineages can run. Keep the original gap for cadence. */
const deferOverlap = (event: Event, events: Event[], bill: Bill): boolean => {
  const ready = event.line.warm?.prevReadyMs;
  // Bound the queue to one timer per lineage during bursts of short gaps.
  const cancelled = events.findIndex(e => e.timer === event.line.warm);
  if (cancelled >= 0) events.splice(cancelled, 1);
  event.line.warm = undefined;
  if (ready === undefined || ready <= event.atMs) return false;
  bill.warmDelaySec += (ready - event.atMs) / 1000;
  events.push({ ...event, atMs: ready, arrivedMs: event.atMs });
  return true;
};
const billTurn = (bill: Bill, { outcome, priced, inputTokens }: WireTurnEval): void => {
  bill.totalCostUsd += priced.expectedCost;
  bill.waitSecTotal += priced.waitSeconds;
  bill.readTokens += outcome.readTokens;
  bill.writeTokens += outcome.writeTokens;
  bill.ordinaryTokens += outcome.ordinaryTokens;
  bill.totalTokens += inputTokens;
};

export const replayWireSession = (opts: Options) => {
  validateSettings(opts);
  const config = opts.warming && warmingConfig(opts.warming);
  const events = lineagesOf(opts.turns).map(line => arrivalOf(line, opts.turns));
  const history: History = { durations: [], outputs: [], usedFrozen: 0 };
  const bill = newBill();
  let start = Infinity, end = -Infinity;
  for (let event = nextEvent(events); event; event = nextEvent(events)) {
    if (event.completion) { complete(event, history, opts.turns, events); continue; }
    if (event.timer) { fireTimer(event, events, bill); continue; }
    if (event.line.warm && deferOverlap(event, events, bill)) continue;
    const turn = submit(opts, event, history, config);
    start = Math.min(start, turn.submittedMs);
    end = Math.max(end, turn.committed.execEndMs);
    billTurn(bill, turn.committed);
    opts.onTurn?.(turn);
    events.push({ ...event, atMs: turn.committed.execEndMs, completion: true });
  }
  bill.wallHours = opts.turns.length ? (end - start) / 3_600_000 : 0;
  return bill;
};
