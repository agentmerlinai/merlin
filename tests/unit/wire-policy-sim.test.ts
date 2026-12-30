/* External contract tests for wire-only pure-dollar policy simulation:
   drives scripts/simulate-public-cache.ts as a subprocess on synthetic wire
   fixtures. Verifies (1) pure-dollar savings with no latency penalty at 600s
   batch wait, (2) strict no-lookahead: mutating future turns on ANY session
   never changes earlier committed routes or costs (simulator never trains on
   --input), (3) session frozen-wait budget cap, (4) bundled default prior loads. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WireSampleExtractor, type WireTurnEvent } from '../../apps/web/src/data/wire-gap-learn.ts';
import { accumulateWireGapCounts, wireGapModelToData } from '../../apps/web/src/data/wire-router.ts';

const SCRIPT = path.resolve('scripts/simulate-public-cache.ts');

const makeTurns = (futureShift: boolean): string => {
  const lines: string[] = [];
  for (let s = 0; s < 12; s += 1) {
    const session = `sess-${s}`;
    let clock = 1_800_000_000_000 + s * 50_000_000;
    for (let i = 0; i < 70; i += 1) {
      // Simulator never fits on --input, so future edits on any session stay causal.
      const mutatedFuture = futureShift && i >= 35;
      const gapMs = mutatedFuture ? 7_200_000 : 15_000;
      const startMs = clock + gapMs;
      const durMs = 8_000;
      const tot = 60_000 + s * 400_000 + i * 400;
      lines.push(JSON.stringify({
        session, lineageId: session, step: i, startMs, endMs: startMs + durMs,
        tot, out: 400 + (i % 50), diagCached: 0, staticPrefixTokens: 20_000,
        mutation: null, mutationCause: null, stepTrigger: i % 9 === 0 ? 'user' : 'tool',
        lcpTokensVsPrevSameSession: i === 0 ? 0 : tot - 300,
        lcpTokensRawO200k: i === 0 ? 0 : tot - 300,
        harness: 'test', roleTokens: { total: tot },
      }));
      clock = startMs + durMs;
    }
  }
  return lines.join('\n') + '\n';
};

type PolicySummaryRow = { profileId: string; policy: string; savingsVsLiveDefaultPct: number; meanResponseLagSec: number };
const fixtureModelFile = (root: string, content: string): string => {
  const ex = new WireSampleExtractor();
  const samples = [];
  for (const line of content.trim().split('\n')) {
    const t = JSON.parse(line);
    const ev: WireTurnEvent = {
      sessionId: t.session, lineageId: t.lineageId, arrivalMs: t.startMs, responseEndMs: t.endMs,
      trigger: t.stepTrigger === 'user' ? 'user' : 'tool',
    };
    samples.push(...ex.observe(ev));
  }
  samples.push(...ex.flushAll());
  const data = wireGapModelToData(accumulateWireGapCounts(samples), { priorN: 50 }, {
    createdAt: '2026-12-30T00:00:00.000Z', split: 'all', sources: [{ id: 'fixture', label: 'fixture', turns: samples.length, sessions: 12 }],
  });
  const file = path.join(root, 'fixture-wire-model.json');
  writeFileSync(file, JSON.stringify(data));
  return file;
};

type SimRunResult = {
  summary: { policies: PolicySummaryRow[] };
  rows: Record<string, unknown>[];
  manifest: { flags: { wireModelSource: { source: string; priorSha256: string } } };
};

const runSim = (root: string, tag: string, content: string, extraArgs: string[], wireModelPath: string | null): SimRunResult => {
  const inDir = path.join(root, `${tag}-in`);
  const outDir = path.join(root, `${tag}-out`);
  mkdirSync(inDir, { recursive: true });
  writeFileSync(path.join(inDir, 'turns.ndjson'), content);
  execFileSync(process.execPath, ['--import', 'tsx', SCRIPT,
    `--input=${inDir}`, `--out=${outDir}`, '--pricing-date=2026-12-29',
    '--profiles=openai-gpt-6.3-astra,anthropic-sonnet-5.6',
    '--policies=live-default,wire-gap', '--tier-wait=batch:600', '--emit-turns=all',
    ...(wireModelPath ? [`--wire-model=${wireModelPath}`] : []), ...extraArgs], { stdio: 'pipe' });
  const summary = JSON.parse(readFileSync(path.join(outDir, 'summary.json'), 'utf8'));
  const rows = readFileSync(path.join(outDir, 'turns.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const manifest = JSON.parse(readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
  return { summary, rows, manifest };
};

test('pure-dollar wire-gap saves at 10-min batch wait, has no lookahead, and respects session wait budget', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'wire-sim-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const baseContent = makeTurns(false);
  const modelFile = fixtureModelFile(root, baseContent);
  const base = runSim(root, 'base', baseContent, [], modelFile);

  for (const pid of ['openai-gpt-6.3-astra', 'anthropic-sonnet-5.6']) {
    const live = base.summary.policies.find((r) => r.profileId === pid && r.policy === 'live-default')!;
    const wire = base.summary.policies.find((r) => r.profileId === pid && r.policy === 'wire-gap')!;
    assert.ok(wire.savingsVsLiveDefaultPct > 5, `${pid} wire-gap saves dollars without latency pricing`);
    assert.ok(live.meanResponseLagSec < wire.meanResponseLagSec, 'live responds faster than batch');
  }

  // Mutating turns at index >= 35 within every session must not alter turns < 35.
  const futureChanged = runSim(root, 'mut', makeTurns(true), [], modelFile);
  for (const pid of ['openai-gpt-6.3-astra', 'anthropic-sonnet-5.6']) {
    const early = (rows: Record<string, unknown>[]) => rows.filter((r) => r.profile === pid && r.policy === 'wire-gap' && Number(r.step) < 35);
    const a = early(base.rows).map((r) => [r.session, r.step, r.route, r.read, r.write, r.costUsd, r.waitSec]);
    const b = early(futureChanged.rows).map((r) => [r.session, r.step, r.route, r.read, r.write, r.costUsd, r.waitSec]);
    assert.deepEqual(b, a, `${pid} decisions on early turns are invariant to future trace changes`);
  }

  const budgetSec = 3600;
  const capped = runSim(root, 'cap', baseContent, [`--session-wait-budget-sec=${budgetSec}`], modelFile);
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
  const bundled = runSim(root, 'bundled', baseContent, [], null);
  assert.equal(bundled.manifest.flags.wireModelSource.source, 'bundled:wire-gap-prior.json');
  assert.ok(bundled.summary.policies.some((r) => r.policy === 'wire-gap'));
});
