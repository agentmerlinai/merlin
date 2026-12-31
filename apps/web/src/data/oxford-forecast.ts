import type { WireDecisionInput, WireReplayTurn } from './wire-eval.ts';
import type { WireTrigger } from './wire-router.ts';

export type ForecastSource = 'fi16' | 'pi-local';
export type ForecastTransition = { next: WireTrigger; count: number } & (
  | { kind: 'append'; growth: number }
  | { kind: 'mutation' | 'compaction'; ratio: number }
);
export type OxfordForecast = {
  schemaVersion: 1;
  target: ForecastSource | 'pooled';
  provenance: {
    split: 'all' | 'train';
    sources: { source: ForecastSource; datasetSha256: string; sessions: number; turns: number }[];
  };
  transitions: Record<WireTrigger, { count: number; outcomes: ForecastTransition[] }>;
};

/* Conditional on continuation. Use count / row.count for exact enumeration,
   or stratify q independently of the idle-gap quantile for bounded paths. */
export const forecastTransition = (model: Pick<OxfordForecast, 'transitions'>, trigger: WireTrigger, q: number): ForecastTransition => {
  if (!(q >= 0 && q <= 1)) throw new RangeError('Transition quantile must be in [0, 1]');
  const row = model.transitions[trigger];
  let rank = Math.min(row.count - 1, Math.floor(q * row.count));
  for (const outcome of row.outcomes) {
    if (rank < outcome.count) return outcome;
    rank -= outcome.count;
  }
  throw new Error(`Invalid ${trigger} transition counts`);
};

type Estimates = Pick<WireDecisionInput, 'submittedMs' | 'outEst' | 'durMsEst'>;

/* Caller supplies simulated submission time and estimates from completed history.
   Do not inherit observed outputs, raw tokenizer fields or mutation flags. Only
   an append supplies evidence of identity; size alone never proves a match. */
export const forecastWireTurn = (
  prev: WireReplayTurn, transition: ForecastTransition, { submittedMs, outEst, durMsEst }: Estimates,
): WireReplayTurn => {
  const { session, lineageId, harness, step, roleTokens, staticPrefixTokens } = prev;
  // Replay scales adjacent LCP by the previous tokenizer, static size by the current one.
  const priorUnits = Object.values(roleTokens ?? {}).reduce((a, b) => a + Math.max(0, b), 0) || prev.tot;
  const tot = transition.kind === 'append' ? prev.tot + transition.growth : Math.max(1, Math.round(prev.tot * transition.ratio));
  const staticTokens = priorUnits > 0 ? Math.floor(staticPrefixTokens * prev.tot / priorUnits) : 0;
  return {
    session, lineageId, harness, step: step + 1, stepTrigger: transition.next, tot,
    startMs: submittedMs, endMs: submittedMs + durMsEst, out: outEst, diagCached: 0,
    staticPrefixTokens: Math.min(tot, staticTokens),
    lcpTokensVsPrevSameSession: transition.kind === 'append' ? priorUnits : 0,
    mutation: transition.kind === 'append' ? 'append' : 'mutation',
    mutationCause: transition.kind === 'compaction' ? 'compaction' : null,
  };
};
