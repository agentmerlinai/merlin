import { createHash } from 'node:crypto';
import { createReadStream, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { ForecastSource, OxfordForecast } from '../../apps/web/src/data/oxford-forecast.ts';
import type { WireReplayTurn } from '../../apps/web/src/data/wire-eval.ts';
import { sha256, slices, sourceOf, type Paths, type Slice } from '../oxford-replay.ts';
import { runTrainWireModel } from '../train-wire-model.ts';
import { collectNdjsonFiles, sessionInTrain } from './wire-telemetry-io.ts';

export type Sampling = { seed: string; split: 'train' | 'test'; turns: number };
export type Trace = { slice: Slice; source: ForecastSource; turns: WireReplayTurn[]; rank: string };
export const sliceIds = Object.keys(slices) as Slice[];
const sources = [...new Set(sliceIds.map(sourceOf))];
const stratum = () => ({ traces: [] as Trace[], turns: 0, eligibleSessions: 0, eligibleTurns: 0 });
type Stratum = ReturnType<typeof stratum>;
const byRank = (a: Trace, b: Trace) => a.rank < b.rank ? -1 : Number(a.rank > b.rank);

/* Keep the lowest random ranks through the first whole session crossing the
   quota. A higher rank discarded now cannot enter the final prefix later. */
const retain = (group: Stratum, trace: Trace, quota: number) => {
  const { traces } = group;
  group.eligibleSessions++;
  group.eligibleTurns += trace.turns.length;
  if (group.turns >= quota && byRank(trace, traces[traces.length - 1]) > 0) return;
  traces.push(trace);
  group.turns += trace.turns.length;
  if (group.turns < quota) return;
  traces.sort(byRank);
  while (group.turns - traces[traces.length - 1].turns.length >= quota) group.turns -= traces.pop()!.turns.length;
};

const finish = (slice: Slice, group: Stratum, quota: number) => {
  const { traces, eligibleSessions, eligibleTurns } = group;
  if (!traces.length) throw new Error(`No eligible sessions in ${slice}`);
  traces.sort(byRank);
  // Choose the nearer side of the quota, but never lose an entire slice.
  const last = traces[traces.length - 1].turns.length;
  if (traces.length > 1 && group.turns - quota > last / 2) group.turns -= traces.pop()!.turns.length;
  const sampleSha256 = sha256(traces.map(t => t.rank));
  return { slice, eligibleSessions, eligibleTurns, sessions: traces.length, turns: group.turns, sampleSha256 };
};

async function* rows(path: string, digest: ReturnType<typeof createHash>) {
  for (const file of collectNdjsonFiles(path)) {
    const stream = createReadStream(file);
    stream.on('data', bytes => digest.update(bytes));
    for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
      if (line.trim()) yield JSON.parse(line) as WireReplayTurn;
    }
  }
}

const scan = async (source: ForecastSource, path: string, sampling: Sampling, seen: Set<string>, save: (t: Trace) => void) => {
  const digest = createHash('sha256');
  let trace: Trace | undefined, previous: string | undefined;
  for await (const turn of rows(path, digest)) {
    const { session, harness } = turn;
    if (!session) throw new Error('Missing session');
    if (session !== previous) {
      if (trace) save(trace);
      if (seen.has(session)) throw new Error('Overlapping sources or non-contiguous session');
      seen.add(session);
      previous = session;
      const slice = sliceIds.find(id => sourceOf(id) === source && [harness, '*'].includes(slices[id]));
      trace = slice && sessionInTrain(session) === (sampling.split === 'train')
        ? { slice, source, turns: [], rank: sha256([sampling.seed, slice, session]) } : undefined;
    }
    trace?.turns.push(turn);
  }
  if (trace) save(trace);
  return digest.digest('hex');
};

export const sample = async (paths: Paths, sampling: Sampling) => {
  const quota = sampling.turns / sliceIds.length;
  const groups = new Map(sliceIds.map(slice => [slice, stratum()]));
  const seen = new Set<string>();
  const save = (t: Trace) => retain(groups.get(t.slice)!, t, quota);
  const datasetSha256 = { fi16: '', 'pi-local': '' };
  for (const source of sources) datasetSha256[source] = await scan(source, paths[source], sampling, seen, save);
  const strata = sliceIds.map(slice => finish(slice, groups.get(slice)!, quota));
  const traces = sliceIds.flatMap(slice => groups.get(slice)!.traces);
  return { traces, datasetSha256, strata };
};

/* An all-sessions opposite fold still exposes the other target's held-out
   sessions to shared hyperparameter selection. Both priors must use train. */
const loadForecast = (directory: string, target: ForecastSource, source: ForecastSource, hashes: Paths) => {
  const path = join(directory, `forecast-${target}.json`);
  const forecast = JSON.parse(readFileSync(path, 'utf8')) as OxfordForecast;
  const { split, sources } = forecast.provenance;
  if (forecast.schemaVersion !== 1 || forecast.target !== target || split !== 'train' || sources.length !== 1
      || sources[0].source !== source || sources[0].datasetSha256 !== hashes[source]) {
    throw new Error(`Wrong fold: ${path}. Refit scripts/fit-oxford-forecast.ts --split=train on the same data.`);
  }
  return forecast;
};

export const fitFolds = async (paths: Paths, hashes: Paths, directory: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'routing-fit-'));
  const fit = async (target: ForecastSource, source: ForecastSource) => {
    const forecast = loadForecast(directory, target, source, hashes);
    const { data } = await runTrainWireModel(['--mode=pretrain', '--split=train', `--sources=${source}=${paths[source]}`,
      `--out=${join(dir, `${target}.json`)}`]);
    const { schemaVersion, config, counts } = data;
    const metadata = { target, source, split: data.provenance.split, schemaVersion, config,
      modelSha256: sha256({ schemaVersion, config, counts }), forecastSha256: sha256(forecast) };
    return { data, forecast, metadata };
  };
  try {
    return { fi16: await fit('fi16', 'pi-local'), 'pi-local': await fit('pi-local', 'fi16') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
export type Folds = Awaited<ReturnType<typeof fitFolds>>;
