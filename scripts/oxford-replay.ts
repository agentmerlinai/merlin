import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import type { ForecastSource as Source, OxfordForecast } from '../apps/web/src/data/oxford-forecast.ts';
import type { WireReplayTurn } from '../apps/web/src/data/wire-eval.ts';
import { wireGapModelFromData, type WireGapModelData } from '../apps/web/src/data/wire-router.ts';
import { canonical, fitOxfordForecasts } from './fit-oxford-forecast.ts';
import { sessionInTrain } from './lib/wire-telemetry-io.ts';
import { runTrainWireModel } from './train-wire-model.ts';
import { defaults, evaluateSession, policy, profiles, queues, type RunOptions } from './oxford-session.ts';

export const slices = { 'cc-fi16': 'claude-code', 'codex-fi16': 'codex', 'pi-fi16': 'pi', 'pi-local': '*' };
export type Slice = keyof typeof slices;
export type Paths = Record<Source, string>;
const opposite: Record<Source, Source> = { fi16: 'pi-local', 'pi-local': 'fi16' };
const sources = Object.keys(opposite) as Source[];
export const sourceOf = (slice: Slice): Source => slice === 'pi-local' ? 'pi-local' : 'fi16';
const target = (source: Source, harness: string) => (Object.keys(slices) as Slice[])
  .find(slice => sourceOf(slice) === source && (slices[slice] === '*' || slices[slice] === harness));

type Trace = { slice: Slice; turns: WireReplayTurn[] };
export type Observation = { slice: Slice; train: boolean; turns: number; cells: ReturnType<typeof evaluateSession>[] };
export const matrix = Object.entries(queues).flatMap(([scenario, batch]) => profiles.map(profile => ({
  profile, scenario, settings: { ...defaults, tierWaitSeconds: { ...defaults.tierWaitSeconds, batch } },
})));

type Fold = { prior: WireGapModelData; forecast: OxfordForecast };
type Models = Record<Source, Fold>;
type WorkerInput = { models: Models; options: RunOptions };
const startWorker = ({ models, options }: WorkerInput) => {
  const load = ({ prior, forecast }: Fold) => ({ model: wireGapModelFromData(prior).model, forecast });
  const fitted = { fi16: load(models.fi16), 'pi-local': load(models['pi-local']) };
  parentPort!.on('message', (traces: Trace[]) => {
    const observations = traces.map(({ slice, turns }): Observation => ({
      slice, turns: turns.length, train: sessionInTrain(turns[0].session),
      cells: matrix.map(({ profile, settings }) => evaluateSession({ profile, settings, turns, ...fitted[sourceOf(slice)] }, options)),
    }));
    parentPort!.postMessage(observations);
  });
};
if (!isMainThread) startWorker(workerData as WorkerInput);

const fit = async (paths: Paths): Promise<Models> => {
  const dir = mkdtempSync(join(tmpdir(), 'oxford-fit-'));
  try {
    const forecasts = await fitOxfordForecasts(paths, 'all');
    const train = async (target: Source) => {
      const source = opposite[target];
      const forecast = forecasts.find(f => f.target === target);
      if (!forecast || forecast.provenance.sources.length !== 1 || forecast.provenance.sources[0].source !== source
          || forecast.provenance.split !== 'all') throw new Error(`Invalid forecast fold: ${target}`);
      const { data: prior } = await runTrainWireModel([
        '--mode=pretrain', '--split=all', `--sources=${source}=${paths[source]}`, `--out=${join(dir, `${source}.json`)}`,
      ]);
      return { prior, forecast };
    };
    return { fi16: await train('fi16'), 'pi-local': await train('pi-local') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

async function* sessions(paths: Paths, hashes: Paths): AsyncGenerator<Trace> {
  const seen = new Set<string>();
  for (const source of sources) {
    const digest = createHash('sha256');
    let current: Trace | undefined;
    let previous: string | undefined;
    for await (const t of canonical(paths[source], digest)) {
      if (previous !== t.session) {
        if (current) yield current;
        if (seen.has(t.session)) throw new Error('Overlapping sources or non-contiguous session');
        seen.add(t.session);
        previous = t.session;
        const slice = target(source, t.harness);
        current = slice && { slice, turns: [] };
      }
      if (current) current.turns.push(t);
    }
    if (current) yield current;
    hashes[source] = digest.digest('hex');
  }
}

/* Keep sessions intact and bound queued input even for large local telemetry. */
async function* jobs(paths: Paths, hashes: Paths) {
  let traces: Trace[] = [], turns = 0, index = 0;
  for await (const trace of sessions(paths, hashes)) {
    if (turns >= 2400 || (traces.length && sourceOf(traces[0].slice) !== sourceOf(trace.slice))) {
      yield { index: index++, traces };
      traces = [];
      turns = 0;
    }
    traces.push(trace);
    turns += trace.turns.length;
  }
  if (turns) yield { index, traces };
}

const run = async (workers: Worker[], queue: ReturnType<typeof jobs>) => {
  const batches: Observation[][] = [];
  let count = 0;
  const drain = async (worker: Worker) => {
    for (let job = await queue.next(); !job.done; job = await queue.next()) {
      worker.postMessage(job.value.traces);
      const [observations] = await once(worker, 'message') as [Observation[]];
      batches[job.value.index] = observations;
      if (++count % 50 === 0) console.log(`${count} jobs complete in ${Math.round(process.uptime())}s`);
    }
  };
  try {
    await Promise.all(workers.map(drain));
    return batches.flat();
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
  }
};

export const sha256 = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const modelInfo = ({ prior, forecast }: Fold, hashes: Paths) => {
  const { provenance, ...model } = prior;
  const { source, datasetSha256 } = forecast.provenance.sources[0];
  if (datasetSha256 !== hashes[source]) throw new Error(`Dataset changed during replay: ${source}`);
  if (provenance.sources.length !== 1 || provenance.sources[0].id !== source || provenance.split !== forecast.provenance.split) {
    throw new Error(`Inconsistent prior and forecast: ${forecast.target}`);
  }
  return { source, split: provenance.split, schema: model.schemaVersion, config: model.config,
    modelSha256: sha256(model), forecastSha256: sha256(forecast) };
};

export const replay = async (paths: Paths, concurrency: number, options: RunOptions = { policy, warm: false }) => {
  const models = await fit(paths);
  const datasetSha256: Paths = { fi16: '', 'pi-local': '' };
  const workers = Array.from({ length: concurrency }, () => new Worker(new URL(import.meta.url), { workerData: { models, options } }));
  const data = await run(workers, jobs(paths, datasetSha256));
  const folds = Object.fromEntries(sources.map(target => [target, modelInfo(models[target], datasetSha256)]));
  return { data, datasetSha256, folds, options };
};
