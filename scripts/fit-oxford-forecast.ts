/* node --import tsx scripts/fit-oxford-forecast.ts --fi16=DIR --pi-local=DIR [--out=DIR] [--split=all|train]
   Fold filenames name the excluded target, not the source. */
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import type { ForecastSource, ForecastTransition, OxfordForecast } from '../apps/web/src/data/oxford-forecast.ts';
import type { WireReplayTurn } from '../apps/web/src/data/wire-eval.ts';
import { medianOf, type WireTrigger } from '../apps/web/src/data/wire-router.ts';
import { collectNdjsonFiles, sessionInTrain } from './lib/wire-telemetry-io.ts';
import { mergeSourceOverlapGuard } from './train-wire-model.ts';

type Split = OxfordForecast['provenance']['split'];
type Kind = ForecastTransition['kind'];
type Samples = Record<WireTrigger, Map<string, number[]>>;
type Prior = { trigger: WireTrigger; tot: number };
const results = fileURLToPath(new URL('../apps/web/src/data/oxford-results/', import.meta.url));

/* Only labelled compactions. Treat switches, unexplained shrinkage and missing
   evidence as mutation. Local Pi marks ordinary transitions as 'none'. */
const classify = (prev: Prior, t: WireReplayTurn): Kind => {
  if (t.mutationCause === 'compaction' || t.mutation === 'compaction') return 'compaction';
  if (t.tot <= prev.tot || !prev.tot) return 'mutation';
  const localAppend = t.mutation === 'none' && t.lcpTokensVsPrevSameSession >= prev.tot;
  return t.mutation === 'append' || localAppend ? 'append' : 'mutation';
};

const observe = (samples: Samples, prev: Prior, next: WireTrigger, t: WireReplayTurn) => {
  const kind = classify(prev, t);
  const key = `${kind}:${next}`;
  const row = samples[prev.trigger];
  const values = row.get(key) ?? [];
  values.push(kind === 'append' ? t.tot - prev.tot : t.tot / Math.max(1, prev.tot));
  row.set(key, values);
};

export async function* canonical(path: string, digest: ReturnType<typeof createHash>) {
  const files = collectNdjsonFiles(path);
  if (!files.length) throw new Error('No canonical turns.ndjson files');
  for (const file of files) {
    const stream = createReadStream(file);
    stream.on('data', bytes => digest.update(bytes));
    for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
      if (!line.trim()) continue;
      const t = JSON.parse(line) as WireReplayTurn;
      if (!t.session || !Number.isSafeInteger(t.tot) || t.tot < 0) throw new Error('Invalid canonical session or token count');
      yield t;
    }
  }
}

const fitSource = async (source: ForecastSource, path: string, split: Split, seen: Map<string, Set<string>>) => {
  const digest = createHash('sha256');
  const samples: Samples = { user: new Map(), tool: new Map() };
  const sessions = new Map<string, Map<string, Prior>>();
  let turns = 0;
  for await (const t of canonical(path, digest)) {
    if (split === 'train' && !sessionInTrain(t.session)) continue;
    const lineages = sessions.get(t.session) ?? new Map<string, Prior>();
    const key = t.lineageId || t.session;
    const prior = lineages.get(key);
    const trigger = t.stepTrigger === 'user' ? 'user' : 'tool';
    if (prior) observe(samples, prior, trigger, t);
    lineages.set(key, { trigger, tot: t.tot });
    sessions.set(t.session, lineages);
    turns++;
  }
  mergeSourceOverlapGuard(seen, source, sessions.keys(), false);
  return { samples, summary: { source, turns, sessions: sessions.size, datasetSha256: digest.digest('hex') } };
};

type Fit = Awaited<ReturnType<typeof fitSource>>;
const summarize = (fits: Fit[], trigger: WireTrigger) => {
  const outcomes: ForecastTransition[] = [];
  let count = 0;
  for (const kind of ['append', 'mutation', 'compaction'] as const) {
    for (const next of ['tool', 'user'] as const) {
      const values = fits.flatMap(f => f.samples[trigger].get(`${kind}:${next}`) ?? []);
      if (!values.length) continue;
      const stats = { next, count: values.length };
      const median = medianOf(values);
      outcomes.push(kind === 'append' ? { ...stats, kind, growth: median } : { ...stats, kind, ratio: median });
      count += values.length;
    }
  }
  if (!count) throw new Error(`No ${trigger} transitions in training sources`);
  return { count, outcomes };
};

export const fitOxfordForecasts = async (paths: Record<ForecastSource, string>, split: Split = 'all') => {
  const seen = new Map<string, Set<string>>();
  const fi = await fitSource('fi16', paths.fi16, split, seen);
  const pi = await fitSource('pi-local', paths['pi-local'], split, seen);
  const model = (target: OxfordForecast['target'], ...fits: Fit[]): OxfordForecast => ({
    schemaVersion: 1, target, provenance: { split, sources: fits.map(f => f.summary) },
    transitions: { user: summarize(fits, 'user'), tool: summarize(fits, 'tool') },
  });
  return [model('pooled', fi, pi), model('fi16', pi), model('pi-local', fi)];
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const string = { type: 'string' } as const;
  const { values } = parseArgs({ options: { fi16: string, 'pi-local': string, out: string, split: string } });
  const { fi16, 'pi-local': local, out = results, split = 'all' } = values;
  if (!fi16 || !local) throw new Error('Required: --fi16=DIR --pi-local=DIR');
  if (split !== 'all' && split !== 'train') throw new Error('--split must be all|train');
  const forecasts = await fitOxfordForecasts({ fi16, 'pi-local': local }, split);
  mkdirSync(out, { recursive: true });
  for (const model of forecasts) {
    const suffix = model.target === 'pooled' ? '' : `-${model.target}`;
    writeFileSync(join(out, `forecast${suffix}.json`), `${JSON.stringify(model, null, 2)}\n`);
  }
}
