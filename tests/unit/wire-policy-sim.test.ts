/* Subprocess contract: canonical NDJSON → replay bills, telemetry and provenance. */
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fitCliPrior } from '../support/wire-cli-prior.ts';
import {
  DEFAULT_WIRE_CALCULATOR_INPUTS, runWireCalculator,
} from '../../apps/web/src/pages/runtime-routing/wire-gap-calculator-model.ts';

const SCRIPT = path.resolve('scripts/simulate-public-cache.ts');
const workDir = (t: TestContext) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'wire-sim-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
};

const ndjson = (turns: readonly unknown[]) => turns.map(t => JSON.stringify(t)).join('\n');
const sample = (s = 0, step = 0, startMs = 0) => {
  const session = `sess-${s}`, tot = 60_000 + s * 400_000 + step * 400;
  const prefix = step === 0 ? 0 : tot - 400;
  return {
    session, lineageId: session, step, startMs, endMs: startMs + 8000,
    tot, out: 400 + (step % 50), diagCached: 0, staticPrefixTokens: 20_000,
    mutation: null, mutationCause: null, stepTrigger: step % 9 === 0 ? 'user' : 'tool',
    lcpTokensVsPrevSameSession: prefix, lcpTokensRawO200k: prefix, harness: 'test', roleTokens: { total: tot },
  };
};
const makeTurns = (futureShift: boolean) => ndjson(Array.from({ length: 12 }, (_, s) => {
  let clock = 1_800_000_000_000 + s * 50_000_000;
  return Array.from({ length: 70 }, (_, i) => {
    const turn = sample(s, i, clock + (futureShift && i >= 35 ? 7_200_000 : 15_000));
    clock = turn.endMs;
    return turn;
  });
}).flat());

type PolicySummaryRow = {
  profileId: string; policy: string; savingsVsLiveDefaultPct: number; meanResponseLagSec: number;
  costUsd: number; waitSec: number; readTokens: number; writeTokens: number; ordinaryTokens: number;
  totTokens: number; meanSessionWallHours: number;
};
const training = Array.from({ length: 70 }, (_, i) => ({ ...sample(0, i, i * 23_000), mutation: 'append' }));
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

type SimRunResult = {
  summary: { policies: PolicySummaryRow[] };
  rows: Record<string, unknown>[];
  manifest: {
    flags: {
      pools: string; wireModelSource: { source: string; priorSha256: string };
      wireForecastSource: { source: string; forecastSha256: string; target: string; split: string };
    };
    tiers: Record<string, { id: string; cachePool: string }[]>;
  };
};

const runSim = (root: string, tag: string, content: string, extraArgs: string[]): SimRunResult => {
  const inDir = path.join(root, `${tag}-in`);
  const outDir = path.join(root, `${tag}-out`);
  mkdirSync(inDir, { recursive: true });
  writeFileSync(path.join(inDir, 'turns.ndjson'), content);
  execFileSync(process.execPath, ['--import', 'tsx', SCRIPT,
    `--input=${inDir}`, `--out=${outDir}`, '--emit-turns=all', ...extraArgs], { stdio: 'pipe' });
  const summary = JSON.parse(readFileSync(path.join(outDir, 'summary.json'), 'utf8'));
  const rows = readFileSync(path.join(outDir, 'turns.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const manifest = JSON.parse(readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
  return { summary, rows, manifest };
};

test('pure-dollar wire-gap saves at 10-min batch wait, has no lookahead, and respects session wait budget', async t => {
  const root = workDir(t);
  const args = ['--profiles=openai-gpt-6.3-astra,anthropic-sonnet-5.6', '--policies=live-default,wire-gap', '--tier-wait=batch:600'];
  const baseContent = makeTurns(false);
  const prior = await fitCliPrior(root, training);
  const base = runSim(root, 'base', baseContent, [...args, ...prior.args]);
  const { wireModelSource, wireForecastSource } = base.manifest.flags;
  assert.equal(wireModelSource.priorSha256, sha256(prior.modelFile));
  assert.equal(wireForecastSource.forecastSha256, sha256(prior.forecastFile));
  assert.deepEqual([wireForecastSource.target, wireForecastSource.split], ['fi16', 'all']);

  for (const pid of ['openai-gpt-6.3-astra', 'anthropic-sonnet-5.6']) {
    const live = base.summary.policies.find((r) => r.profileId === pid && r.policy === 'live-default')!;
    const wire = base.summary.policies.find((r) => r.profileId === pid && r.policy === 'wire-gap')!;
    assert.ok(wire.savingsVsLiveDefaultPct > 5, `${pid} wire-gap saves dollars without latency pricing`);
    assert.ok(live.meanResponseLagSec < wire.meanResponseLagSec, 'live responds faster than batch');
  }

  // Mutating turns at index >= 35 within every session must not alter turns < 35.
  const futureChanged = runSim(root, 'mut', makeTurns(true), [...args, ...prior.args]);
  for (const pid of ['openai-gpt-6.3-astra', 'anthropic-sonnet-5.6']) {
    const early = (rows: Record<string, unknown>[]) => rows.filter((r) => r.profile === pid && r.policy === 'wire-gap' && Number(r.step) < 35);
    const a = early(base.rows).map((r) => [r.session, r.step, r.route, r.read, r.write, r.costUsd, r.waitSec]);
    const b = early(futureChanged.rows).map((r) => [r.session, r.step, r.route, r.read, r.write, r.costUsd, r.waitSec]);
    assert.deepEqual(b, a, `${pid} decisions on early turns are invariant to future trace changes`);
  }

  const budgetSec = 3600;
  const capped = runSim(root, 'cap', baseContent, [...args, ...prior.args, `--session-wait-budget-sec=${budgetSec}`]);
  const bySession = new Map<string, number>();
  for (const r of capped.rows) {
    if (r.policy !== 'wire-gap') continue;
    const key = `${r.profile}|${r.session}`;
    if (r.route === 'batch') bySession.set(key, (bySession.get(key) ?? 0) + Number(r.waitSec));
  }
  assert.ok(bySession.size > 0, 'budget run still batches within budget');
  for (const [sid, used] of bySession) {
    assert.ok(used <= budgetSec, `session ${sid} cumulative batch queue wait ${used}s stays within ${budgetSec}s budget`);
  }

  // Bundled prior default: runs with NO --wire-model flag (zero training on --input).
  const bundled = runSim(root, 'bundled', baseContent, args);
  const flags = bundled.manifest.flags;
  assert.equal(flags.wireModelSource.source, 'bundled:wire-gap-prior.json');
  assert.equal(flags.wireModelSource.priorSha256, sha256('apps/web/src/data/wire-gap-prior.json'));
  assert.equal(flags.wireForecastSource.forecastSha256, sha256('apps/web/src/data/oxford-results/forecast.json'));
  assert.equal(flags.wireForecastSource.target, 'pooled');
  assert.ok(bundled.summary.policies.some((r) => r.policy === 'wire-gap'));
});

test('external Oxford priors must be a matching, complete fold', async t => {
  const root = workDir(t);
  const { args, forecast, forecastFile } = await fitCliPrior(root, training);
  const run = (...options: string[]) => runSim(root, 'pair', ndjson([sample()]), ['--policies=wire-gap', ...options]);
  for (const option of [...args, '--wire-model=', '--wire-forecast']) {
    assert.throws(() => run(option), /Supply both --wire-model=FILE and --wire-forecast=FILE/);
  }
  const { provenance, transitions } = forecast;
  const invalid = (data: unknown, reason: RegExp) => {
    writeFileSync(forecastFile, JSON.stringify(data));
    assert.throws(() => run(...args), reason);
  };
  invalid({ ...forecast, target: 'pooled' }, /target or training sources/);
  invalid({ ...forecast, provenance: { ...provenance, split: 'train' } }, /split/);
  for (const change of [{ source: 'fi16' }, { turns: 3 }, { datasetSha256: 'unknown' }]) {
    invalid({ ...forecast, provenance: { ...provenance, sources: [{ ...provenance.sources[0], ...change }] } }, /source provenance/);
  }
  invalid({ ...forecast, transitions: { ...transitions, tool: { ...transitions.tool, count: 1 } } }, /tool transitions/);
  for (const outcomes of [[], [{ ...transitions.user.outcomes[0], growth: -1 }]]) {
    invalid({ ...forecast, transitions: { ...transitions, user: { ...transitions.user, outcomes } } }, /user transitions/);
  }
});

test('replay uses the supplied transition forecast, not pooled data', async t => {
  const root = workDir(t);
  const run = async (mutation: string) => {
    const { args } = await fitCliPrior(root, training.map(t => ({ ...t, mutation })));
    const result = runSim(root, mutation, ndjson([sample()]), [
      ...args, '--policies=wire-gap', '--profiles=anthropic-sonnet-5.6', '--tier-wait=batch:600',
    ]);
    return result.rows[0].writeClass;
  };
  assert.notEqual(await run('append'), await run('mutation'));
});

test('CLI and calculator agree on actual routes, clocks, token classes and bills', t => {
  const profileId = 'openai-gpt-6.3-astra', cap = 1200, batch = 600;
  const { conversation, result } = runWireCalculator({
    ...DEFAULT_WIRE_CALCULATOR_INPUTS, profileId, sessionWaitBudgetSec: cap,
    settings: { ...DEFAULT_WIRE_CALCULATOR_INPUTS.settings, tierWaitSeconds: { batch } },
  });
  const cli = runSim(workDir(t), 'lab', ndjson(conversation.turns), [
    `--profiles=${profileId}`, '--policies=live-default,wire-gap', `--tier-wait=batch:${batch}`, `--session-wait-budget-sec=${cap}`,
  ]);
  const rows = cli.rows.filter(r => r.policy === 'wire-gap');
  assert.deepEqual(rows.map(r => [r.sourceIndex, r.submittedMs, r.execEndMs, r.route, r.waitSec, r.costUsd, r.read, r.write, r.ordinary]),
    result.rows.map(r => [r.turnIndex, r.submittedMs, r.execEndMs, r.chosenLabelRoute, r.queueWaitSec, r.costNowUsd, r.readTokens, r.writeTokens, r.ordinaryTokens]));
  const [live, wire] = cli.summary.policies;
  assert.deepEqual([live.costUsd, wire.costUsd, wire.waitSec, wire.readTokens, wire.writeTokens, wire.ordinaryTokens, wire.totTokens],
    [result.liveDefaultCostUsd, result.totalCostUsd, result.waitSecTotal, result.readTokens, result.writeTokens, result.ordinaryTokens, result.totalTokens]);
});

test('default comparisons include long, mixed, background and Flex arms; warming requires opt-in', t => {
  const root = workDir(t), anth = 'anthropic-sonnet-5.6', openai = 'openai-gpt-6.3-astra', gemini = 'gemini-carbon';
  const args = [`--profiles=${anth},${openai},${gemini}`];
  const content = ndjson([sample()]);
  const base = runSim(root, 'isolated', content, args);
  const policies = (id: string) => base.summary.policies.filter(r => r.profileId === id).map(r => r.policy);
  assert.equal(base.manifest.flags.pools, 'isolated');
  assert.ok(policies(anth).includes('batch-1h') && policies(anth).includes('live-5m-1h'));
  assert.ok(policies(openai).includes('batch-12h') && policies(openai).includes('background8h-default'));
  assert.ok(policies(gemini).includes('flex-default'));
  assert.ok(!base.summary.policies.some(r => r.policy === 'wire-gap-warm'));
  const catalog = runSim(root, 'catalog', content, [...args, '--pools=catalog']);
  const pools = (sim: SimRunResult) => new Set(sim.manifest.tiers[anth].map(tier => tier.cachePool));
  assert.equal(pools(base).size, 2);
  assert.equal(pools(catalog).size, 1);
});

test('fixed wire arms reserve the session budget in simulated arrival order across lineages', t => {
  const content = ndjson([sample(), sample(0, 1, 500), { ...sample(0, 2, 1000), lineageId: 'other' }]);
  const cli = runSim(workDir(t), 'arrivals', content, [
    '--profiles=anthropic-sonnet-5.6', '--policies=batch-1h', '--tier-wait=batch:600', '--session-wait-budget-sec=1200',
  ]);
  assert.deepEqual(cli.rows.map(r => [r.step, r.turnIndex, r.route, r.waitSec]), [
    [0, 0, 'batch', 600], [2, 0, 'batch', 600], [1, 1, 'live', 0],
  ]);
  const [bill] = cli.summary.policies;
  assert.equal(bill.meanSessionWallHours, 616 / 3600);
  assert.equal(bill.waitSec, 1200);
  assert.equal(bill.readTokens + bill.writeTokens + bill.ordinaryTokens, bill.totTokens);
});

test('trace and auto keep separate caches across interleaved lineages and refuse unsupported wait caps', t => {
  const root = workDir(t);
  const content = ndjson([sample(), { ...sample(0, 0, 8000), lineageId: 'other' }, sample(0, 1, 16_000)]);
  for (const clock of ['trace', 'wire']) {
    const args = [`--clock=${clock}`, '--profiles=anthropic-sonnet-5.6', '--policies=live-default,auto', '--tier-wait=batch:0'];
    const { rows } = runSim(root, clock, content, args);
    for (const name of ['live-default', 'auto']) {
      assert.deepEqual(rows.filter(r => r.policy === name).map(r => r.read), [0, 0, 60_000], `${clock} ${name}`);
    }
    assert.throws(() => runSim(root, clock, content, [...args, '--session-wait-budget-sec=1']), /requires --clock=wire without auto/);
  }
  assert.throws(() => runSim(root, 'cap', content, ['--clock=trace', '--policies=batch-default', '--session-wait-budget-sec=1']),
    /requires --clock=wire without auto/);
});

test('trace supports fixed and auto only; unproven cross-session sharing is rejected', t => {
  const root = workDir(t), content = ndjson([sample()]);
  const run = (...args: string[]) => runSim(root, 'clock', content, ['--profiles=anthropic-sonnet-5.6', ...args]);
  for (const policy of ['wire-gap', 'wire-gap-warm']) {
    assert.throws(() => run('--clock=trace', `--policies=${policy}`), /requires --clock=wire/);
  }
  assert.throws(() => run('--static-scope=harness'), /--static-scope must be session/);
  assert.throws(() => run('--tier-wait=batch:-1'), /Invalid --tier-wait/);
  assert.deepEqual(run('--clock=trace', '--policies=live-default,auto').rows.map(r => r.policy), ['live-default', 'auto']);
});
