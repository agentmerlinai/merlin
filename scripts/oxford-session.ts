/* One session, one independent state per arm. */
import type { ProviderProfile } from '../apps/web/src/data/batch-catalog-shared.ts';
import { DEFAULT_WIRE_EVAL_SETTINGS, replayWireSession, type WireReplayTurn, type WireEvalSettings } from '../apps/web/src/data/wire-eval.ts';
import type { OxfordForecast } from '../apps/web/src/data/oxford-forecast.ts';
import { DEFAULT_PLANNING } from '../apps/web/src/data/oxford-plan.ts';
import { fixedArms, isolatedProfile } from '../apps/web/src/data/wire-policies.ts';
import { DEFAULT_WIRE_MIN_MARGIN, WIRE_POOL_SWITCH_KAPPA, type WireGapModel } from '../apps/web/src/data/wire-router.ts';
import { ALL } from './lib/replay-catalog.ts';

export { fixedArms };
export const profiles = ['openai-gpt-6.3-astra', 'anthropic-sonnet-5.6', 'gemini-carbon'].map(id => {
  const profile = ALL.get(id);
  if (!profile) throw new Error(`Missing benchmark profile: ${id}`);
  return isolatedProfile(profile);
});
export const queues = { b600: 600, '3h': 10_800 };
export const defaults = DEFAULT_WIRE_EVAL_SETTINGS;
export const policy = {
  pools: 'isolated', kappa: WIRE_POOL_SWITCH_KAPPA, margin: DEFAULT_WIRE_MIN_MARGIN, sessionWaitBudgetSec: 0,
  planning: DEFAULT_PLANNING,
};
export type RunOptions = { policy: typeof policy; warm: boolean };
export type Bill = { usd: number; read: number; input: number; wallHours: number };
export type Bills = Record<string, Bill>;
type Session = {
  turns: readonly WireReplayTurn[]; profile: ProviderProfile; model: WireGapModel; settings: WireEvalSettings; forecast: OxfordForecast;
};

export const billOf = (bill: ReturnType<typeof replayWireSession>): Bill => {
  if (bill.readTokens + bill.ordinaryTokens + bill.writeTokens !== bill.totalTokens) throw new Error('Token imbalance');
  return { usd: bill.totalCostUsd, read: bill.readTokens, input: bill.totalTokens, wallHours: bill.wallHours };
};

export const evaluateSession = ({ forecast, ...session }: Session, { policy, warm }: RunOptions) => {
  const bills: Bills = {};
  const shared = { ...session, sessionWaitBudgetSec: policy.sessionWaitBudgetSec };
  for (const [name, fixed] of Object.entries(fixedArms(session.profile))) {
    bills[name] = billOf(replayWireSession({ ...shared, fixed }));
  }
  const bill = replayWireSession({ ...session, ...policy, forecast, ...(warm ? { warming: {} } : {}) });
  bills.oxford = billOf(bill); // Already includes all fired pings.
  return { bills, warmPings: bill.warmPings, warmCostUsd: bill.warmCostUsd };
};
