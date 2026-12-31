/* First: node --import tsx scripts/fit-oxford-forecast.ts --fi16=DIR --pi-local=DIR --out=FOLDS --split=train
   Then:  node --import tsx scripts/routing-experiments.ts --fi16=DIR --pi-local=DIR --forecasts=FOLDS --out=FILE
   [--turns=10000 --seed=20261231 --workers=8 --wait-budget-sec=0 --split=train --mode=tune]
   [--base='{"planning":{"paths":3},"kappa":0}' --ablations='{"short":{"planning":{"horizon":2}}}']
   After tuning: freeze --base, use --split=test --mode=sensitivity|approximation. */
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker } from 'node:worker_threads';
import { matrix, sha256, slices } from './oxford-replay.ts';
import { fixedArms, policy, profiles } from './oxford-session.ts';
import { ALL } from './lib/replay-catalog.ts';
import { fitFolds, sample, type Sampling, type Trace } from './lib/routing-input.ts';
import { report, type Observation } from './lib/routing-report.ts';
import type { Config, Policy, Variant } from './lib/routing-worker.ts';

const reference: Policy = { planning: { horizon: 16, paths: 4, tail: false } };
const dense: Policy = { planning: { paths: 4 } };
const ablations: Record<string, Policy> = {
  ...Object.fromEntries([1, 2, 4, 8].map(horizon => [`h${horizon}`, { planning: { horizon } }])),
  onePath: { planning: { paths: 1 } }, pinned: { planning: { follow: 'pinned' } }, greedy: { planning: { follow: 'greedy' } },
  finite: { planning: { tail: false } }, tail: { planning: { tail: true } }, stationary: { planning: { progress: false } },
  progressed: { planning: { progress: true } }, noKappa: { kappa: 0 }, kappa02: { kappa: 0.2 },
  noMargin: { margin: 0 }, margin02: { margin: 0.02 }, unpenalized: { kappa: 0, margin: 0 }, reference,
};
const sensitivities = (base: Policy): Variant[] => [
  { name: 'catalog', policy: base, catalog: true },
  { name: 'strictBlocks', policy: base, settings: { strictBlocks: true } },
  { name: 'suffixOnly', policy: base, provider: 'OpenAI', settings: { suffixOnly: true } },
  { name: 'fullLongRefresh', policy: base, provider: 'OpenAI', settings: { fullLongRefresh: true } },
  ...[0, 300, 43200, 86400].flatMap(implicitTtlSeconds => [false, true].map(implicitRefresh => ({
    name: `implicit-${implicitTtlSeconds}-${implicitRefresh ? 'refresh' : 'fixed'}`, policy: base,
    provider: 'Gemini', settings: { implicitTtlSeconds, implicitRefresh },
  }))),
];

const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object');
  return value as Record<string, unknown>;
};
const positive = (n: unknown) => Number.isSafeInteger(n) && Number(n) > 0;
const nonnegative = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const validate = (value: unknown): Policy => {
  const knobs = record(value);
  for (const [key, n] of Object.entries(knobs)) {
    if (key !== 'planning' && (!['kappa', 'margin'].includes(key) || !nonnegative(n))) throw new Error(`Invalid ${key}`);
  }
  for (const [key, n] of Object.entries(record(knobs.planning === undefined ? {} : knobs.planning))) {
    if (['horizon', 'paths'].includes(key) && positive(n)) continue;
    if (['tail', 'progress'].includes(key) && typeof n === 'boolean') continue;
    if (key === 'follow' && (n === 'pinned' || n === 'greedy')) continue;
    throw new Error(`Invalid planning.${key}`);
  }
  return knobs;
};
const variantsFor = (mode: string, base: Policy, custom?: string): Variant[] => {
  if (custom !== undefined && mode !== 'tune') throw new Error('--ablations is for development tuning only');
  const baseline = { name: 'baseline', policy: base };
  if (mode === 'sensitivity') return [baseline, ...sensitivities(base)];
  const list = mode === 'approximation' ? { dense, reference } : custom === undefined ? ablations : record(JSON.parse(custom));
  return [baseline, ...Object.entries(list).map(([name, value]) => {
    if (!name || name === baseline.name) throw new Error('Use unique non-empty ablation labels other than baseline');
    const patch = validate(value);
    return { name, policy: { ...base, ...patch, planning: { ...base.planning, ...patch.planning } } };
  })];
};

const string = { type: 'string' } as const;
export const options = (args: string[]) => {
  const { values } = parseArgs({ args, options: { fi16: string, 'pi-local': string, forecasts: string, out: string,
    mode: string, split: string, seed: string, turns: string, workers: string, 'wait-budget-sec': string, base: string, ablations: string } });
  const { fi16, 'pi-local': local, forecasts, out, mode = 'tune', split = 'train', seed = '20261231' } = values;
  if (!fi16 || !local || !forecasts || !out) throw new Error('Required: --fi16=DIR --pi-local=DIR --forecasts=DIR --out=FILE');
  if (split !== 'train' && split !== 'test') throw new Error('--split must be train|test');
  if (!['tune', 'sensitivity', 'approximation'].includes(mode)) throw new Error('Invalid --mode');
  if (mode === 'tune' && split !== 'train') throw new Error('Never tune on held-out sessions');
  const workers = Number(values.workers ?? Math.min(8, availableParallelism()));
  const sessionWaitBudgetSec = Number(values['wait-budget-sec'] ?? 0);
  const turns = Number(values.turns ?? 10000);
  if (!positive(turns) || !positive(workers) || !nonnegative(sessionWaitBudgetSec)) throw new Error('Invalid turns, workers or wait budget');
  const sampling: Sampling = { split, turns, seed };
  const variants = variantsFor(mode, validate(JSON.parse(values.base ?? '{}')), values.ablations);
  return { paths: { fi16, 'pi-local': local }, forecasts, out, mode, sampling, workers, sessionWaitBudgetSec, variants };
};

const root = fileURLToPath(new URL('../', import.meta.url));
const files = (dir: string, pattern: RegExp) => readdirSync(join(root, dir)).filter(f => pattern.test(f)).map(f => join(dir, f));
const engineHash = () => {
  const sources = [...files('apps/web/src/data', /^(batch|wire|oxford)-.*\.ts$/),
    ...files('scripts', /^(oxford-|routing-|fit-oxford-|train-wire-).*\.ts$/),
    ...files('scripts/lib', /^(routing-|replay-catalog|wire-telemetry-io).*\.ts$/)];
  return sha256(sources.sort().map(path => [path, readFileSync(join(root, path), 'utf8')]));
};
const provenance = () => ({
  revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  node: process.version, engineSha256: engineHash(), catalogSha256: sha256(profiles.map(p => ALL.get(p.id))),
  isolatedSha256: sha256(profiles), defaults: policy, slices, fixed: Object.fromEntries(profiles.map(p => [p.id, fixedArms(p)])),
  selection: 'sessionInTrain; nearest whole-session prefix by SHA256([seed,slice,session]), equal turn quota per slice',
  comparison: 'changed vs baseline by source ordinal; deltaPp = 100*(variant - baseline)/baseline Live; positive costs more',
  timing: 'replaySec includes controls and worker startup; workerMs sums Oxford replay time, including action logging, across threads',
});

const replay = async (traces: Trace[], concurrency: number, workerData: Config) => {
  const workers = Array.from({ length: Math.min(concurrency, traces.length) }, () =>
    new Worker(new URL('./lib/routing-worker.ts', import.meta.url), { workerData }));
  const results: Observation[] = [];
  // Start expensive sessions first; merge in fixed order regardless of worker count.
  const queue = traces.sort((a, b) => b.turns.length - a.turns.length).entries();
  const drain = async (worker: Worker) => {
    for (const [i, trace] of queue) {
      worker.postMessage(trace);
      const [cells] = await once(worker, 'message') as [Observation['cells']];
      results[i] = { slice: trace.slice, turns: trace.turns.length, cells };
    }
  };
  try {
    await Promise.all(workers.map(drain));
    return results;
  } finally {
    await Promise.all(workers.map(w => w.terminate()));
  }
};

const save = (out: string, result: unknown) => {
  const json = JSON.stringify(result, (key, value: unknown) => {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`Non-finite statistic: ${key}`);
    return value;
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${json}\n`);
};
const main = async () => {
  const { paths, forecasts, out, workers, ...config } = options(process.argv.slice(2));
  const provenanceInfo = provenance();
  const { traces, datasetSha256, strata } = await sample(paths, config.sampling);
  const folds = await fitFolds(paths, datasetSha256, forecasts);
  const cells = matrix.map(({ scenario, settings, profile }) => ({ scenario, settings, profileId: profile.id }));
  const metadata = { ...provenanceInfo, ...config, cells, datasetSha256, strata, folds: Object.values(folds).map(f => f.metadata) };
  const turns = strata.reduce((n, s) => n + s.turns, 0);
  console.log({ sessions: traces.length, turns, workers, variants: config.variants.length });
  const start = performance.now();
  const observations = await replay(traces, workers, { ...config, cells, folds });
  const replaySec = (performance.now() - start) / 1000;
  const { rows, timing } = report(observations);
  if (engineHash() !== metadata.engineSha256) throw new Error('Engine changed during experiment');
  const decisions = timing.length * turns;
  const perf = { workers, replaySec, decisions, decisionsPerSec: decisions / replaySec,
    totalSec: process.uptime(), maxRSSKiB: process.resourceUsage().maxRSS };
  save(out, { metadata, rows, perf: { ...perf, timing } });
  console.log({ out, ...perf });
};
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
