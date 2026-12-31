import { parentPort, workerData } from 'node:worker_threads';
import type { Planning } from '../../apps/web/src/data/oxford-plan.ts';
import { replayWireSession, type WireConversationOptions, type WireEvalSettings, type WireReplayEvent } from '../../apps/web/src/data/wire-eval.ts';
import { wireCandidateKey, wireGapModelFromData } from '../../apps/web/src/data/wire-router.ts';
import { billOf, fixedArms, profiles, type Bills } from '../oxford-session.ts';
import { ALL } from './replay-catalog.ts';
import type { Folds, Trace } from './routing-input.ts';

export type Policy = { planning?: Partial<Planning>; kappa?: number; margin?: number };
type Options = WireConversationOptions;
export type Variant = { name: string; policy: Policy; catalog?: boolean; settings?: Partial<WireEvalSettings>; provider?: string };
export type Cell = { profileId: string; scenario: string; settings: WireEvalSettings };
export type Config = { cells: Cell[]; variants: Variant[]; folds: Folds; sessionWaitBudgetSec: number };

const controls = (opts: Options): Bills => Object.fromEntries(Object.entries(fixedArms(opts.profile))
  .map(([name, fixed]) => [name, billOf(replayWireSession({ ...opts, fixed }))]));

// Same submission ordinal, not event order: queue changes reorder lineages.
const decide = (opts: Options) => {
  const actions: string[] = [];
  const onTurn = ({ sourceIndex, decision }: WireReplayEvent) => {
    if (!decision || actions[sourceIndex]) throw new Error('Missing or duplicate decision');
    actions[sourceIndex] = wireCandidateKey(decision.candidates[decision.chosenIndex]);
  };
  const start = performance.now();
  const bill = billOf(replayWireSession({ ...opts, onTurn }));
  const elapsedMs = performance.now() - start;
  if (actions.length !== opts.turns.length) throw new Error('Incomplete decision log');
  return { actions, bill, elapsedMs };
};

const cellOptions = ({ profileId, settings }: Cell, variants: Variant[]) => {
  const isolated = profiles.find(p => p.id === profileId), catalog = ALL.get(profileId);
  if (!isolated || !catalog) throw new Error(`Unknown profile: ${profileId}`);
  return variants.filter(v => !v.provider || v.provider === isolated.provider).map(v => ({
    name: v.name, reprice: Boolean(v.catalog || v.settings), profile: v.catalog ? catalog : isolated,
    settings: { ...settings, ...v.settings }, ...v.policy,
  }));
};

type Shared = Omit<Options, 'profile' | 'settings'>;
const evaluate = (variants: ReturnType<typeof cellOptions>, shared: Shared) => {
  const baseline = { ...shared, ...variants[0] };
  const fixed = controls(baseline);
  const reference = decide(baseline);
  return variants.map((variant, index) => {
    const opts = { ...shared, ...variant };
    const { actions, bill, elapsedMs } = index ? decide(opts) : reference;
    const changed = actions.reduce((n, key, i) => n + Number(key !== reference.actions[i]), 0);
    const bills: Bills = { ...variant.reprice ? controls(opts) : fixed, oxford: bill };
    return { name: variant.name, bills, changed, elapsedMs, baseUsd: reference.bill.usd, baseLiveUsd: fixed['live-default'].usd };
  });
};
export type Result = ReturnType<typeof evaluate>[number];

const startWorker = ({ cells, variants, folds, sessionWaitBudgetSec }: Config) => {
  const matrix = cells.map(cell => cellOptions(cell, variants));
  const prior = ({ data, forecast }: Folds['fi16']) => ({ model: wireGapModelFromData(data).model, forecast });
  const models = { fi16: prior(folds.fi16), 'pi-local': prior(folds['pi-local']) };
  parentPort!.on('message', ({ turns, source }: Trace) => {
    const shared = { turns, ...models[source], sessionWaitBudgetSec };
    parentPort!.postMessage(matrix.map(options => evaluate(options, shared)));
  });
};
if (parentPort) startWorker(workerData as Config);
