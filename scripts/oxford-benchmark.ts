/* node --import tsx scripts/oxford-benchmark.ts --fi16=DIR --pi-local=DIR --out=FILE [--workers=10]
   [--warm] [--base='{"planning":{"paths":3},"kappa":0,"margin":0}']
   Deterministic results only; timing and peak resident memory go to the console. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { replay, sha256, slices } from './oxford-replay.ts';
import { bootstrap, report } from './oxford-report.ts';
import { defaults, fixedArms, policy, profiles, queues } from './oxford-session.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const engineHash = () => {
  const dir = 'apps/web/src/data';
  const data = readdirSync(join(root, dir)).filter(file => /^(batch|wire|oxford)-.*\.ts$/.test(file));
  const runner = readdirSync(join(root, 'scripts')).filter(file => /^(fit-)?oxford-.*\.ts$/.test(file));
  const files = [...runner.map(file => join('scripts', file)), ...data.map(file => join(dir, file)), 'scripts/lib/replay-catalog.ts',
    'scripts/lib/wire-telemetry-io.ts', 'scripts/train-wire-model.ts'];
  return sha256(files.sort().map(file => [file, readFileSync(join(root, file), 'utf8')]));
};
const provenance = () => ({
  revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  engineSha256: engineHash(), catalogSha256: sha256(profiles), node: process.version,
  defaults, queues, slices, bootstrap, split: 'sessionInTrain',
  fixed: Object.fromEntries(profiles.map(profile => [profile.id, fixedArms(profile)])),
});

export const save = (result: Awaited<ReturnType<typeof replay>>, out: string, config = provenance()) => {
  const { data, datasetSha256, folds, options } = result;
  const metadata = { ...config, ...options, datasetSha256, folds };
  const json = JSON.stringify({ metadata, rows: report(data) }, function (this: unknown, key, value: unknown) {
    if (typeof value !== 'number') return value;
    if (!Number.isFinite(value)) throw new Error(`Non-finite benchmark statistic: ${key}`);
    return this === metadata.policy ? value : Number(value.toFixed(6));
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${json}\n`);
};

const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('--base expects JSON objects');
  return value as Record<string, unknown>;
};
const validPlan = (key: string, value: unknown): boolean => {
  if (!Object.hasOwn(policy.planning, key)) return false;
  if (key === 'follow') return value === 'pinned' || value === 'greedy';
  if (key === 'horizon' || key === 'paths') return Number.isSafeInteger(value) && Number(value) > 0;
  return (key === 'progress' || key === 'tail') && typeof value === 'boolean';
};
const basePolicy = (json = '{}'): typeof policy => {
  const { planning = {}, ...knobs } = object(JSON.parse(json));
  for (const [key, n] of Object.entries(knobs)) {
    if (!['kappa', 'margin'].includes(key) || typeof n !== 'number' || !Number.isFinite(n) || n < 0) throw new Error(`Invalid ${key}`);
  }
  const plan = object(planning);
  for (const [key, value] of Object.entries(plan)) if (!validPlan(key, value)) throw new Error(`Invalid planning.${key}`);
  return { ...policy, ...knobs, planning: { ...policy.planning, ...plan } };
};

const main = async () => {
  const string = { type: 'string' } as const;
  const { values } = parseArgs({ options: { fi16: string, 'pi-local': string, out: string, workers: string, base: string, warm: { type: 'boolean' } } });
  const { fi16, 'pi-local': local, out } = values;
  const workers = Number(values.workers ?? Math.min(10, availableParallelism()));
  if (!fi16 || !local || !out) throw new Error('Required: --fi16=DIR --pi-local=DIR --out=FILE');
  if (!Number.isSafeInteger(workers) || workers < 1) throw new Error('--workers must be a positive integer');
  const config = provenance();
  const result = await replay({ fi16, 'pi-local': local }, workers, { policy: basePolicy(values.base), warm: values.warm ?? false });
  const replaySec = process.uptime();
  if (engineHash() !== config.engineSha256) throw new Error('Engine changed during replay');
  save(result, out, config);
  console.log({ out, workers, replaySec, totalSec: process.uptime(), maxRSSKiB: process.resourceUsage().maxRSS });
};
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
