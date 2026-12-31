import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_PRIOR_N, addWireGapSample, emptyWireGapCounts, fineTuneWireGapModelData,
  wireGapModelDataProblems, wireGapModelToData,
} from '../apps/web/src/data/wire-router.ts';
import type {
  WireGapCounts, WireGapModelData, WireGapSample,
} from '../apps/web/src/data/wire-router.ts';
import { DEFAULT_PRIOR_STRENGTH, WireSampleExtractor } from '../apps/web/src/data/wire-gap-learn.ts';
import {
  canonicalEventsFromFiles, collectNdjsonFiles, sessionInTrain,
  type WireSourceSummary,
} from './lib/wire-telemetry-io.ts';

type TrainMode = 'pretrain' | 'finetune';
type Split = 'all' | 'train';
type SourceSpec = { id: string; path: string };
type Consumption = { turns: number; sessionIds: Set<string>; samples: number };

const arg = (argv: readonly string[], name: string, fallback: string): string => {
  const prefix = `--${name}=`;
  const hit = argv.find((value) => value.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
};

const hasArg = (argv: readonly string[], name: string): boolean =>
  argv.some((value) => value === `--${name}` || value.startsWith(`--${name}=`));

const flagArg = (argv: readonly string[], name: string): boolean => {
  if (!hasArg(argv, name)) return false;
  const value = arg(argv, name, '');
  if (value === '' || value === '1') return true;
  if (value === '0') return false;
  throw new Error(`--${name} accepts presence, =1, or =0`);
};

const requiredArg = (argv: readonly string[], name: string): string => {
  const value = arg(argv, name, '');
  if (!value) throw new Error(`--${name}=<value> is required`);
  return value;
};

const positiveNumberArg = (argv: readonly string[], name: string, fallback: number): number => {
  const value = Number(arg(argv, name, String(fallback)));
  if (!Number.isFinite(value) || value <= 0) throw new Error(`--${name} must be a positive finite number`);
  return value;
};

const splitArg = (argv: readonly string[], fallback: Split): Split => {
  const value = arg(argv, 'split', fallback);
  if (value !== 'all' && value !== 'train') throw new Error(`--split must be all|train, got '${value}'`);
  return value;
};

const parseSources = (argv: readonly string[]): SourceSpec[] => {
  const specs = requiredArg(argv, 'sources').split(',').map((part): SourceSpec => {
    const separator = part.indexOf('=');
    const id = part.slice(0, separator).trim();
    const sourcePath = part.slice(separator + 1).trim();
    if (separator <= 0 || !id || !sourcePath) throw new Error(`invalid --sources entry '${part}'; expected <id>=<path>`);
    return { id, path: sourcePath };
  });
  const ids = new Set<string>();
  for (const spec of specs) {
    if (ids.has(spec.id)) throw new Error(`duplicate --sources id '${spec.id}'`);
    ids.add(spec.id);
  }
  return specs;
};

type Overlap = { sourceIds: Set<string>; sessionIds: Set<string> };

const findOverlap = (
  seen: ReadonlyMap<string, Set<string>>, sourceId: string, current: ReadonlySet<string>,
): Overlap => {
  const overlap: Overlap = { sourceIds: new Set(), sessionIds: new Set() };
  for (const [otherId, sessions] of seen) {
    if (otherId === sourceId) continue;
    for (const sessionId of current) {
      if (!sessions.has(sessionId)) continue;
      overlap.sourceIds.add(otherId);
      overlap.sessionIds.add(sessionId);
    }
  }
  return overlap;
};

export const mergeSourceOverlapGuard = (
  seenSessionsBySource: Map<string, Set<string>>,
  sourceId: string,
  sessionIds: Iterable<string>,
  allowOverlap: boolean,
): void => {
  const current = new Set(sessionIds);
  if (!allowOverlap) {
    const overlap = findOverlap(seenSessionsBySource, sourceId, current);
    if (overlap.sessionIds.size > 0) {
      const sources = [...overlap.sourceIds].sort().join(', ');
      throw new Error(`source '${sourceId}' overlaps source(s) ${sources} on ${overlap.sessionIds.size} session(s); use --allow-overlap to permit`);
    }
  }
  const target = seenSessionsBySource.get(sourceId) ?? new Set<string>();
  for (const sessionId of current) target.add(sessionId);
  seenSessionsBySource.set(sourceId, target);
};

const nonEmptyFiles = (input: string): string[] => {
  const files = collectNdjsonFiles(input);
  if (files.length === 0) throw new Error(`no turns.ndjson files found under '${input}'`);
  return files;
};

export const forEachWireSample = async (
  input: string, split: Split, visit: (sample: WireGapSample, session: string, harness: string) => void,
): Promise<Consumption> => {
  const extractor = new WireSampleExtractor();
  const sessions = new Map<string, string>();
  let turns = 0, samples = 0;
  const emit = (id: string, labels: WireGapSample[]) => {
    for (const label of labels) visit(label, id, sessions.get(id) ?? '');
    samples += labels.length;
  };
  for await (const ev of canonicalEventsFromFiles(nonEmptyFiles(input))) {
    if (split === 'train' && !sessionInTrain(ev.sessionId)) continue;
    if (!sessions.has(ev.sessionId)) sessions.set(ev.sessionId, ev.harness);
    turns++;
    emit(ev.sessionId, extractor.observe(ev));
  }
  for (const id of sessions.keys()) emit(id, extractor.closeSession(id));
  if (samples !== turns) throw new Error(`Expected ${turns} labelled samples, got ${samples}`);
  return { turns, sessionIds: new Set(sessions.keys()), samples };
};

const consumeCanonical = (input: string, split: Split, counts: WireGapCounts) =>
  forEachWireSample(input, split, sample => addWireGapSample(counts, sample));

/* Never publish filesystem labels, custom source names or extra metadata from a prior. */
const PUBLIC_LABELS = new Map([['freeinference-16w', 'freeinference'], ['fi16', 'freeinference'], ['pi-local', 'pi']]);
export const publicWireSource = (
  { id, turns, sessions }: Pick<WireSourceSummary, 'id' | 'turns' | 'sessions'>, index: number,
): WireSourceSummary => {
  if (![turns, sessions].every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error('Invalid wire source counts');
  const label = PUBLIC_LABELS.get(id);
  const alias = `source-${index + 1}`;
  return { id: label ? id : alias, label: label ?? alias, turns, sessions };
};

const pretrain = async (argv: readonly string[], out: string) => {
  const split = splitArg(argv, 'all');
  const priorN = positiveNumberArg(argv, 'prior-n', DEFAULT_PRIOR_N);
  const allowOverlap = flagArg(argv, 'allow-overlap');
  const counts = emptyWireGapCounts();
  const seen = new Map<string, Set<string>>();
  const summaries: WireSourceSummary[] = [];
  for (const spec of parseSources(argv)) {
    const { turns, sessionIds, samples } = await consumeCanonical(spec.path, split, counts);
    if (!samples) throw new Error(`No samples for source '${spec.id}' in split '${split}'`);
    mergeSourceOverlapGuard(seen, spec.id, sessionIds, allowOverlap);
    summaries.push(publicWireSource({ id: spec.id, turns, sessions: sessionIds.size }, summaries.length));
  }
  const provenance = { createdAt: new Date().toISOString(), sources: summaries, split };
  return writeModel(out, 'pretrain', wireGapModelToData(counts, { priorN }, provenance));
};

const readPrior = (file: string): WireGapModelData => {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`failed to read prior model '${file}': ${detail}`, { cause: error });
  }
  const problems = wireGapModelDataProblems(data);
  if (problems.length > 0) throw new Error(`invalid prior model '${file}': ${problems.join('; ')}`);
  return data as WireGapModelData;
};

const finetune = async (argv: readonly string[], out: string) => {
  const priorPath = requiredArg(argv, 'prior');
  const telemetryPath = requiredArg(argv, 'telemetry');
  const priorStrength = positiveNumberArg(argv, 'prior-strength', DEFAULT_PRIOR_STRENGTH);
  const split = splitArg(argv, 'train');
  const priorData = readPrior(priorPath);
  const localCounts = emptyWireGapCounts();
  const local = await consumeCanonical(telemetryPath, split, localCounts);
  const notes = `local fine-tune localTurns=${local.turns} localSessions=${local.sessionIds.size} localSamples=${local.samples}`;
  const provenance = {
    createdAt: new Date().toISOString(), sources: priorData.provenance.sources.map(publicWireSource), split, priorStrength, notes,
  };
  const data = fineTuneWireGapModelData(priorData, localCounts, { priorStrength });
  // Blending inherits prior metadata, including private paths from older training runs.
  return writeModel(out, 'finetune', { ...data, provenance });
};

/* Model validation accepts trailing segments in feature keys and extra fields on
   terminal cells. The zero-local-sample path copies those cells from the prior. */
const checkPublicCounts = ({ cells, termByTrigger, termByTurn }: WireGapCounts) => {
  const keys = [...Object.keys(cells), ...Object.keys(termByTurn)];
  if (keys.some(key => !/^[a-z]+(?::[a-z]+)?(?:\|\d){0,2}$/.test(key))) throw new Error('Noncanonical wire count key');
  const terminals = [...Object.values(termByTrigger), ...Object.values(termByTurn)];
  if (terminals.some(cell => Object.keys(cell).length !== 2)) throw new Error('Unexpected wire terminal metadata');
};

const writeModel = (out: string, mode: TrainMode, data: WireGapModelData) => {
  const problems = wireGapModelDataProblems(data);
  if (problems.length) throw new Error(`invalid trained model: ${problems.join('; ')}`);
  checkPublicCounts(data.counts);
  const outResolved = path.resolve(out);
  mkdirSync(path.dirname(outResolved), { recursive: true });
  writeFileSync(outResolved, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`wrote ${outResolved} mode=${mode} sources=${data.provenance.sources.length}`);
  return { out: outResolved, data };
};

export const runTrainWireModel = async (
  argv: readonly string[],
): Promise<{ out: string; data: WireGapModelData }> => {
  const mode = arg(argv, 'mode', '');
  if (mode !== 'pretrain' && mode !== 'finetune') throw new Error(`--mode must be pretrain|finetune, got '${mode}'`);
  const out = requiredArg(argv, 'out');
  return mode === 'pretrain' ? pretrain(argv, out) : finetune(argv, out);
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await runTrainWireModel(process.argv.slice(2));
}
