/* The calculator's opening preset and the homepage saving figure share one
   source: the best native slice-default pairing, generated at build time by
   scripts/gen-wire-gap-best.ts into wire-gap-best.json. Search space is the
   12 pairings a user gets by switching conversation (each conversation on
   its slice-default profile) at shipped settings — never an argmax over all
   profile pairings, which would open on a degenerate near-zero-base replay. */
import { DEFAULT_WIRE_EVAL_SETTINGS } from '../../data/wire-eval.ts';
import { DEFAULT_WIRE_MIN_MARGIN, WIRE_POOL_SWITCH_KAPPA } from '../../data/wire-router.ts';
import {
  DEFAULT_PROFILE_BY_SLICE, WIRE_CONVERSATIONS, inputsWithConversation, runWireCalculator, type WireCalculatorInputs,
} from './wire-gap-calculator-model.ts';
import bestJson from '../../data/wire-gap-best.json';

export type WireGapBest = {
  readonly conversationId: string;
  readonly profileId: string;
  readonly savingsVsLivePct: number;
  readonly savedUsd: number;
  readonly liveDefaultUsd: number;
  readonly totalUsd: number;
};

/* Build-time generated; scripts/gen-wire-gap-best.ts is the only writer.
   Guard-tested against a fresh derivation in tests/unit/wire-eval.test.ts. */
export const WIRE_GAP_BEST: WireGapBest = bestJson;

/* Shipped calculator settings; the template every searched pairing shares. */
export const wireCalculatorTemplate = (): WireCalculatorInputs => {
  const first = WIRE_CONVERSATIONS[0]!;
  return {
    conversationId: first.id,
    profileId: DEFAULT_PROFILE_BY_SLICE[first.sliceId],
    settings: { ...DEFAULT_WIRE_EVAL_SETTINGS },
    kappa: WIRE_POOL_SWITCH_KAPPA,
    margin: DEFAULT_WIRE_MIN_MARGIN,
    sessionWaitBudgetSec: 0,
  };
};

const bestOf = (a: WireGapBest, b: WireGapBest): WireGapBest => {
  if (b.savingsVsLivePct !== a.savingsVsLivePct) return b.savingsVsLivePct > a.savingsVsLivePct ? b : a;
  return b.savedUsd > a.savedUsd ? b : a;
};

/* Argmax savingsVsLivePct over the 12 native pairings; ties break on
   savedUsd, then stable conversation order (first pairing wins). */
export function findBestWireGap(): WireGapBest {
  const template = wireCalculatorTemplate();
  let best: WireGapBest | undefined;
  for (const conversation of WIRE_CONVERSATIONS) {
    const { result } = runWireCalculator(inputsWithConversation(template, conversation.id));
    const candidate: WireGapBest = {
      conversationId: conversation.id,
      profileId: DEFAULT_PROFILE_BY_SLICE[conversation.sliceId],
      savingsVsLivePct: result.savingsVsLivePct,
      savedUsd: result.liveDefaultCostUsd - result.totalCostUsd,
      liveDefaultUsd: result.liveDefaultCostUsd,
      totalUsd: result.totalCostUsd,
    };
    best = best === undefined ? candidate : bestOf(best, candidate);
  }
  if (!best) throw new Error('wire-gap best: no conversations to search');
  return best;
}

