/* Pure model for the wire-gap calculator: replays real recorded example
   conversations through the shared Oxford replay simulator only. No React,
   DOM, clock, or randomness imports so SSR and hydration start identical. */
/* Direct pure-module import (no @merlin/ui barrel) keeps this model free of React/CSS runtime imports. */
import { formatTimeText } from '../../../../../packages/ui/src/components/Time/format.ts';
import { profileById, type ProviderProfile } from '../../data/batch-catalog.ts';
import {
  DEFAULT_WIRE_EVAL_SETTINGS, replayWireSession, runWireConversation, type WireConversationOptions,
  type WireConversationResult, type WireEvalSettings, type WireReplayTurn,
} from '../../data/wire-eval.ts';
import { fixedArms, isolatedProfile } from '../../data/wire-policies.ts';
import {
  DEFAULT_WIRE_MIN_MARGIN, WIRE_POOL_SWITCH_KAPPA, compileWireGapModel, type WireActionCandidate, type WireGapModel,
} from '../../data/wire-router.ts';
import { WIRE_SLICE_LABELS, type WireSliceId } from './wire-slices.ts';
import { conversations as exampleConversations } from '../../data/wire-gap-examples.json';
import { counts as priorCounts, config as priorConfig } from '../../data/wire-gap-prior.json';

/* Named JSON import lets Rollup tree-shake the top-level schemaVersion key out
   of client bundles (pages-static gate reserves it for the docs model). */
const MODEL: WireGapModel = compileWireGapModel(priorCounts, priorConfig);

export type WireCalculatorInputs = {
  conversationId: string;
  profileId: string;
  settings: WireEvalSettings;
  kappa: number;
  margin: number;
  sessionWaitBudgetSec: number;
};

export type WireCalculatorConversation = {
  readonly id: string;
  readonly sliceId: WireSliceId;
  readonly sourceId: string;
  readonly harness: string;
  readonly turnCount: number;
  readonly turns: readonly WireReplayTurn[];
  readonly label: string;
};

export type WireCalculatorResult = {
  readonly result: WireConversationResult;
  readonly strongestFixed: { label: string; totalCostUsd: number; wallHours: number };
  readonly suffixOnly: boolean;
  readonly profile: ProviderProfile;
  readonly conversation: WireCalculatorConversation;
  /* Labels aligned with result.rows; each inner array aligns with row.candidates. */
  readonly labels: readonly (readonly string[])[];
};

const conversationLabel = (c: { sliceId: WireSliceId; harness: string; turnCount: number }): string =>
  `${WIRE_SLICE_LABELS[c.sliceId]} · ${c.harness} · ${c.turnCount} turns`;

type ExampleConversationRaw = Omit<WireCalculatorConversation, 'label'>;

/* JSON literals widen sliceId to string; examples are generated from the slice set. */
export const WIRE_CONVERSATIONS: readonly WireCalculatorConversation[] = (
  exampleConversations as unknown as readonly ExampleConversationRaw[]
).map((c) => ({ ...c, label: conversationLabel(c) }));


/* Conversation slice sets the starting profile so each replay opens on its
   native provider; the user may change provider/model freely afterwards. */
export const DEFAULT_PROFILE_BY_SLICE: Record<WireSliceId, string> = {
  'cc-fi16': 'anthropic-sonnet-5.6',
  'codex-fi16': 'openai-gpt-6.3-astra',
  'pi-fi16': 'anthropic-sonnet-5.6',
  'pi-local': 'anthropic-sonnet-5.6',
};
for (const profileId of Object.values(DEFAULT_PROFILE_BY_SLICE)) profileById(profileId);

export const conversationById = (id: string): WireCalculatorConversation => {
  const found = WIRE_CONVERSATIONS.find((c) => c.id === id);
  if (!found) throw new Error(`wire calculator: unknown conversation "${id}"`);
  return found;
};

/* Lower median by length, ties in source order. No price or outcome inputs. */
const byLength = [...WIRE_CONVERSATIONS].sort((a, b) => a.turnCount - b.turnCount);
const representative = byLength.at(Math.floor((byLength.length - 1) / 2));
if (!representative) throw new Error('Wire calculator needs an example conversation');

export const DEFAULT_WIRE_CALCULATOR_INPUTS: WireCalculatorInputs = {
  conversationId: representative.id,
  profileId: DEFAULT_PROFILE_BY_SLICE[representative.sliceId],
  settings: { ...DEFAULT_WIRE_EVAL_SETTINGS },
  kappa: WIRE_POOL_SWITCH_KAPPA,
  margin: DEFAULT_WIRE_MIN_MARGIN,
  sessionWaitBudgetSec: 0,
};

/* Pure: returns new inputs with the conversation and its slice-default profile. */
export const inputsWithConversation = (inputs: WireCalculatorInputs, id: string): WireCalculatorInputs => {
  const conversation = conversationById(id);
  return { ...inputs, conversationId: conversation.id, profileId: DEFAULT_PROFILE_BY_SLICE[conversation.sliceId] };
};

/* Compare whole policies, never the cheapest action on each recorded turn. */
const strongestFixedOf = (options: WireConversationOptions) => Object.values(fixedArms(options.profile))
  .map(fixed => {
    const { totalCostUsd, wallHours } = replayWireSession({ ...options, fixed });
    return { label: candidateLabel(fixed, options.profile), totalCostUsd, wallHours };
  })
  .reduce((a, b) => b.totalCostUsd < a.totalCostUsd ? b : a);

export function runWireCalculator(inputs: WireCalculatorInputs): WireCalculatorResult {
  const conversation = conversationById(inputs.conversationId);
  const profile = isolatedProfile(profileById(inputs.profileId));
  const options = {
    profile, turns: conversation.turns, model: MODEL, settings: inputs.settings,
    kappa: inputs.kappa, margin: inputs.margin, sessionWaitBudgetSec: inputs.sessionWaitBudgetSec,
  };
  const result = runWireConversation(options);
  const labels = result.rows.map((row) => row.candidates.map((c) => candidateLabel(c, profile)));
  return { result, profile, conversation, labels, strongestFixed: strongestFixedOf(options), suffixOnly: !!inputs.settings.suffixOnly };
}

/* Exact TTL durations via shared formatter (NBSP, `min` never bare `m`). */
export const ttlText = (sec: number): string => formatTimeText({ kind: 'duration', seconds: Math.max(0, sec) });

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
