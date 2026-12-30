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

const addSamples = (counts: WireGapCounts, samples: Iterable<WireGapSample>): number => {
  let added = 0;
  for (const sample of samples) {
    addWireGapSample(counts, sample);
    added += 1;
  }
  return added;
};

const consumeCanonical = async (
  files: readonly string[], split: Split, counts: WireGapCounts,
): Promise<Consumption> => {
  const extractor = new WireSampleExtractor(split === 'train' ? { includeSession: sessionInTrain } : {});
  const sessionIds = new Set<string>();
  let turns = 0;
  let samples = 0;
  const onTurn = ({ sessionId }: { sessionId: string; arrivalMs: number }): void => {
    sessionIds.add(sessionId);
    turns += 1;
  };
  for await (const event of canonicalEventsFromFiles(files, onTurn)) samples += addSamples(counts, extractor.observe(event));
  samples += addSamples(counts, extractor.flushAll());
  return { turns, sessionIds, samples };
};

const trainSource = async (
  spec: SourceSpec, split: Split, counts: WireGapCounts,
): Promise<{ summary: WireSourceSummary; sessionIds: Set<string> }> => {
  const consumed = await consumeCanonical(nonEmptyFiles(spec.path), split, counts);
  const base = path.basename(path.resolve(spec.path));
  const summary = { id: spec.id, label: base === 'turns.ndjson' ? spec.id : base, turns: consumed.turns, sessions: consumed.sessionIds.size };
  return { summary, sessionIds: consumed.sessionIds };
};

const pretrain = async (argv: readonly string[], out: string) => {
  const split = splitArg(argv, 'all');
  const priorN = positiveNumberArg(argv, 'prior-n', DEFAULT_PRIOR_N);
  const allowOverlap = flagArg(argv, 'allow-overlap');
  const counts = emptyWireGapCounts();
  const seen = new Map<string, Set<string>>();
  const summaries: WireSourceSummary[] = [];
  for (const spec of parseSources(argv)) {
    const trained = await trainSource(spec, split, counts);
    mergeSourceOverlapGuard(seen, spec.id, trained.sessionIds, allowOverlap);
    summaries.push(trained.summary);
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
  const local = await consumeCanonical(nonEmptyFiles(telemetryPath), split, localCounts);
  const notes = `local fine-tune telemetry=${telemetryPath} localTurns=${local.turns} localSessions=${local.sessionIds.size} localSamples=${local.samples}`;
  const provenance = {
    createdAt: new Date().toISOString(), sources: priorData.provenance.sources, split,
    priorStrength, fineTunedFrom: priorPath, notes,
  };
  const data = fineTuneWireGapModelData(priorData, localCounts, { priorStrength, provenance });
  return writeModel(out, 'finetune', data);
};

const writeModel = (out: string, mode: TrainMode, data: WireGapModelData) => {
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
