/* Scenario paths share future requests, not cache state. Only the present
   action commits. Every simulated quote uses the same ledger as replay. */
import { cloneCacheState, type CacheState } from './batch-estimation.ts';
import { transitions } from './oxford-results/forecast.json';
import { forecastTransition, forecastWireTurn, type OxfordForecast } from './oxford-forecast.ts';
import { evalWireTurn, wireTriggerOf, wireWaitAllowed, type PricingPack, type WireDecisionInput, type WireReplayTurn, type WireTurnEval } from './wire-eval.ts';
import type { WireGapDistribution } from './wire-gap-distribution.ts';
import { appendWireGap, wireLineageFeatures, WIRE_ROLLOUT_STEPS } from './wire-router.ts';

export type Planning = { horizon: number; paths: number; follow: 'pinned' | 'greedy'; tail: boolean; progress: boolean };
export const DEFAULT_PLANNING: Planning = { horizon: WIRE_ROLLOUT_STEPS, paths: 1, follow: 'pinned', tail: false, progress: true };
export type PlanningOptions = { planning?: Partial<Planning>; forecast?: OxfordForecast };
type Context = { input: WireDecisionInput; pack: PricingPack; plan: Planning; forecast: Pick<OxfordForecast, 'transitions'> };
type Step = { t: WireReplayTurn; prev: WireReplayTurn; gapMs: number; weight: number };
type Cursor = { state: CacheState; ready: number; spent: number };

/* Cross marginal midpoint strata, not complementary ranks. Cyclic shifts
   preserve the grid at each step without enumerating an exponential tree. */
const draw = (ctx: Context, law: WireGapDistribution, prev: WireReplayTurn, path: number, k: number) => {
  const { input, plan, forecast } = ctx;
  const n = plan.paths;
  const gapRank = ((path + k) % n + 0.5) / n;
  const transitionRank = ((Math.floor(path / n) + n - k % n) % n + 0.5) / n;
  const gapMs = Math.round(1000 * law.quantile(gapRank));
  const transition = forecastTransition(forecast, wireTriggerOf(prev), transitionRank);
  const t = forecastWireTurn(prev, transition, { submittedMs: 0, outEst: input.outEst, durMsEst: input.durMsEst });
  return { t, prev, gapMs };
};

const scenario = (ctx: Context, law: WireGapDistribution, path: number): Step[] => {
  const { plan, input, pack } = ctx;
  let prev = pack.scoringTurn, weight = 1 / (plan.paths ** 2), past = input.pastIdleGapsSec;
  let trigger = wireTriggerOf(prev), age = input.turnIndex ?? 0;
  if (age) past = appendWireGap(past, input.priorIdleGapSec);
  const steps: Step[] = [];
  for (let k = 0; k < plan.horizon; k++) {
    weight *= 1 - input.model.terminalProbability(trigger, age++);
    if (!weight) break;
    const step = draw(ctx, law, prev, path, k);
    steps.push({ ...step, weight });
    prev = step.t;
    if (!plan.progress) continue;
    trigger = wireTriggerOf(prev);
    const priorIdleGapSec = step.gapMs / 1000;
    law = input.model.distribution(wireLineageFeatures({ trigger, turnIndex: age, priorIdleGapSec, pastIdleGapsSec: past }));
    past = appendWireGap(past, priorIdleGapSec);
  }
  if (plan.tail && steps.length) steps[steps.length - 1].weight /= Math.max(0.01, input.model.terminalProbability(trigger, age));
  return steps;
};

const frozen = (ev: WireTurnEval) => ev.priced.tier.freezeWhileWaiting ? ev.priced.waitSeconds : 0;
const futureQuote = ({ input, pack, plan }: Context, cursor: Cursor, step: Step, pinned: number) => {
  const submitted = cursor.ready + step.gapMs;
  const quote = (i: number, state: CacheState) => {
    const action = pack.candidates[i];
    return evalWireTurn(state, input.profile, action.route, step.t, step.prev, submitted, action, pack.settings);
  };
  const allowed = (i: number) => wireWaitAllowed(pack.candEvals[i].priced, input.sessionWaitBudgetSec, cursor.spent);
  if (plan.follow === 'pinned') return quote(allowed(pinned) ? pinned : pack.baselineIndex, cursor.state);
  let best = quote(pack.baselineIndex, cloneCacheState(cursor.state));
  for (let i = 0; i < pack.candidates.length; i++) {
    if (i === pack.baselineIndex || !allowed(i)) continue;
    const ev = quote(i, cloneCacheState(cursor.state));
    const delta = ev.priced.expectedCost - best.priced.expectedCost;
    if (delta < -1e-12 || (Math.abs(delta) <= 1e-12 && ev.execEndMs < best.execEndMs)) best = ev;
  }
  return best;
};

const continuation = (ctx: Context, i: number, steps: Step[]) => {
  const ev = ctx.pack.candEvals[i];
  const cursor = { state: cloneCacheState(ev.state), ready: ev.execEndMs, spent: (ctx.input.usedFrozenWaitSec ?? 0) + frozen(ev) };
  let cost = 0;
  for (const step of steps) {
    const next = futureQuote(ctx, cursor, step, i);
    cost += step.weight * next.priced.expectedCost;
    cursor.state = next.state;
    cursor.spent += frozen(next);
    cursor.ready = next.execEndMs;
  }
  return cost;
};

export const continuationScores = (input: WireDecisionInput, pack: PricingPack, law: WireGapDistribution, allowed: number[]) => {
  const plan = { ...DEFAULT_PLANNING, ...input.planning };
  if (![plan.paths, plan.horizon].every(n => Number.isSafeInteger(n) && n > 0 && n <= 64)) throw new Error('Invalid planning bounds');
  const ctx = { input, pack, plan, forecast: input.forecast ?? { transitions: transitions as OxfordForecast['transitions'] } };
  const scores = allowed.map(i => pack.evals[i].costNowUsd);
  for (let path = 0; path < plan.paths ** 2; path++) {
    const steps = scenario(ctx, law, path);
    for (let j = 0; j < allowed.length; j++) scores[j] += continuation(ctx, allowed[j], steps);
  }
  return scores;
};
