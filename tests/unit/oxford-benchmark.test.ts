import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { hash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fitOxfordForecasts } from '../../scripts/fit-oxford-forecast.ts';
import type { replay } from '../../scripts/oxford-replay.ts';
import type { report } from '../../scripts/oxford-report.ts';
import type { RunOptions } from '../../scripts/oxford-session.ts';

type Result = {
  rows: ReturnType<typeof report>;
  metadata: RunOptions & Pick<Awaited<ReturnType<typeof replay>>, 'folds' | 'datasetSha256'>;
};
const fixture = (file: string, harnesses: string[], pause = 1000, growth = 100) => {
  const lines: string[] = [];
  for (const harness of harnesses) for (let i = 0; i < 10; i++) {
    const session = `private-session-${harness}-${i}`;
    for (const step of [0, 1, 2]) {
      const startMs = 1_800_000_000_000 + step * (pause + 100);
      lines.push(JSON.stringify({
        session, harness, lineageId: session, step, startMs, endMs: startMs + 100, stepTrigger: step ? 'tool' : 'user',
        tot: 50000 + step * growth, out: 200, staticPrefixTokens: 8000, lcpTokensVsPrevSameSession: step ? 50000 + (step - 1) * growth : 0,
        diagCached: 0, mutation: step ? 'append' : null, mutationCause: null,
      }));
    }
  }
  writeFileSync(file, lines.join('\n') + '\n');
};
const inputs = (t: TestContext) => {
  const dir = mkdtempSync(join(tmpdir(), 'oxford-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const paths = { fi16: join(dir, 'fi.ndjson'), 'pi-local': join(dir, 'local.ndjson') };
  fixture(paths.fi16, ['pi', 'claude-code', 'codex']);
  fixture(paths['pi-local'], ['another-harness']);
  return { dir, paths };
};
const benchmark = (dir: string, workers: number, ...flags: string[]): Result => {
  const out = join(dir, 'result.json');
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/oxford-benchmark.ts', `--workers=${workers}`,
    `--fi16=${dir}/fi.ndjson`, `--pi-local=${dir}/local.ndjson`, `--out=${out}`, ...flags], { stdio: 'pipe' });
  const json = readFileSync(out, 'utf8');
  assert.ok(!json.includes(dir) && !json.includes('private-session-'));
  return JSON.parse(json) as Result;
};

const verifyCell = ({ all, train, test }: Result['rows'][number]) => {
  assert.equal(train.turns + test.turns, all.turns);
  assert.equal(train.sessions + test.sessions, all.sessions);
  for (const split of [all, train, test]) {
    const { arms, deficitPp, strongest, deficit95 } = split;
    assert.equal(split.warmPings, 0);
    assert.equal(split.warmCostUsd, 0);
    assert.equal(arms['live-default'].savingPct, 0);
    assert.ok(arms['batch-default'].wallHours > arms['live-default'].wallHours);
    const best = Math.max(...Object.keys(arms).filter(k => k !== 'oxford').map(k => arms[k].savingPct));
    assert.equal(arms[strongest].savingPct, best);
    assert.ok(Math.abs(best - arms.oxford.savingPct - deficitPp) < 0.000002);
    assert.deepEqual(deficit95, [deficitPp, deficitPp], 'identical paired sessions have zero spread');
  }
};

test('Oxford benchmark: all cells and fixed arms, held-out folds, reproducible across worker counts', t => {
  const { dir } = inputs(t);
  const result = benchmark(dir, 2);
  assert.deepEqual(benchmark(dir, 1), result);
  assert.equal(result.metadata.warm, false);
  assert.equal(result.rows.length, 24 + 6 * 2);
  result.rows.forEach(verifyCell);
  const arms = new Set(result.rows.flatMap(row => Object.keys(row.all.arms)));
  for (const fixed of ['batch-12h', 'batch-1h', 'live-5m-1h', 'background2h-default', 'background8h-default', 'flex-default']) {
    assert.ok(arms.has(fixed), fixed);
  }
});

test('Both priors use all opposite-source sessions and exclude every target session', async t => {
  const { dir, paths } = inputs(t);
  const { folds, datasetSha256 } = benchmark(dir, 1).metadata;
  for (const model of await fitOxfordForecasts(paths)) {
    if (model.target === 'pooled') continue;
    const fold = folds[model.target];
    assert.notEqual(fold.source, model.target);
    assert.equal(fold.split, 'all');
    assert.equal(fold.forecastSha256, hash('sha256', JSON.stringify(model)));
    assert.equal(datasetSha256[fold.source], hash('sha256', readFileSync(paths[fold.source])));
  }
  fixture(paths['pi-local'], ['another-harness'], 3_600_000, 500);
  const changed = benchmark(dir, 1).metadata.folds;
  assert.deepEqual(changed['pi-local'], folds['pi-local']);
  assert.notEqual(changed.fi16.modelSha256, folds.fi16.modelSha256);
  assert.notEqual(changed.fi16.forecastSha256, folds.fi16.forecastSha256);
});

test('Oxford warm run keeps fixed controls, resolves policy overrides and reconciles split totals', t => {
  const { dir } = inputs(t);
  const flag = '--base={"planning":{"paths":1},"kappa":0,"margin":0.0000001}';
  const normal = benchmark(dir, 1, flag);
  const { metadata, rows } = benchmark(dir, 2, flag, '--warm');
  assert.deepEqual(metadata, { ...normal.metadata, warm: true });
  assert.equal(metadata.policy.planning.paths, 1);
  assert.equal(metadata.policy.kappa, 0);
  assert.equal(metadata.policy.margin, 0.0000001);
  for (const [i, { all, train, test }] of rows.entries()) {
    assert.equal(all.warmPings, train.warmPings + test.warmPings);
    assert.ok(Math.abs(all.warmCostUsd - train.warmCostUsd - test.warmCostUsd) < 0.000002);
    for (const name of Object.keys(all.arms)) if (name !== 'oxford') assert.deepEqual(all.arms[name], normal.rows[i].all.arms[name]);
  }
  assert.throws(() => benchmark(dir, 1, '--base={"planning":{"paths":0}}'), /Invalid planning.paths/);
  assert.throws(() => benchmark(dir, 1, '--base={"warming":{}}'), /Invalid warming/);
});
