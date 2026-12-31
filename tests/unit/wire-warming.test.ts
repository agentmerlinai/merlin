/* External contracts for opt-in cache warming: pure planner timers, guards and
   break-even gate plus real simulator subprocess billing, state transitions
   and strict causal no-lookahead on warm decisions. No mocks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { advanceCacheTurn, createCacheState, ESTIMATION_DEFAULTS } from '../../apps/web/src/data/batch-estimation.ts';
import { profileById, tierById } from '../../apps/web/src/data/batch-catalog.ts';
import { DEFAULT_WIRE_EVAL_SETTINGS } from '../../apps/web/src/data/wire-eval.ts';
import {
  DEFAULT_WARMING_CONFIG, executeWarmPing, planNextWarm, type NextWarmInput, type WarmEntryRef,
} from '../../apps/web/src/data/wire-warming.ts';

const ANTH = profileById('anthropic-sonnet-5.6');
const settings = { ...DEFAULT_WIRE_EVAL_SETTINGS, tierWaitSeconds: { batch: 600 } };
const PROMPT = 220_000;
const factsFor = (over: Record<string, unknown> = {}) => ({
  submittedStartMs: 0, inputTokens: PROMPT, prefixTokens: PROMPT, prefixKey: 's1', staticPrefixTokens: 0, ...over,
});
const warmStateAndEntry = (ttlWriteId?: string) => {
  const s = createCacheState();
  advanceCacheTurn(s, ANTH, tierById(ANTH, 'live'), factsFor(ttlWriteId ? { writeId: ttlWriteId } : {}), {
    ...ESTIMATION_DEFAULTS, profileId: ANTH.id, cacheMode: 'measured', pricingDate: '2026-12-29',
  });
  return s;
};
const baseWarmInput = (s: ReturnType<typeof createCacheState>, over: Partial<NextWarmInput> = {}): NextWarmInput => {
  const entry: WarmEntryRef = { prefixKey: 's1', prefixTokens: PROMPT, ttlSeconds: 300, expiryMs: 300_000, execStartMs: 0 };
  return {
    state: s, profile: ANTH, settings, entry, nextArrivalMs: 10_000_000, realActivityAnchorMs: 0,
    prevReadyMs: 12_000, isStreamingSession: false, modelPContinue: 0.7,
    guards: { route: 'live', stream: false, inMessageBatches: false }, ...over,
  };
};

test('planNextWarm schedules at min(0.9TTL, TTL-10s) from request start with max_tokens 0 then 1 fallback and guard skips', () => {
  const s = warmStateAndEntry();
  const base = planNextWarm(baseWarmInput(s));
  assert.ok(base.fire, `warm should fire on 5m TTL (${base.reason})`);
  assert.equal(base.fire!.scheduledAtMs, 270_000, 'min(270s, 290s) = 270s after request start');
  assert.equal(base.fire!.maxTokens, 0);
  assert.ok(base.fire!.pContinue === DEFAULT_WARMING_CONFIG.idleContinueProb);

  assert.equal(planNextWarm(baseWarmInput(s, { guards: { route: 'live', stream: true, inMessageBatches: false } })).fire!.maxTokens, 1);
  assert.equal(planNextWarm(baseWarmInput(s, { config: { maxTokensZeroSupported: false } })).fire!.maxTokens, 1);
  for (const guards of [
    { route: 'live' as const, stream: false, inMessageBatches: true },
    { route: 'batch' as const, stream: false, inMessageBatches: false },
    { route: 'live' as const, stream: false, inMessageBatches: false, thinkingBudgetTokens: 4_096 },
  ]) {
    assert.equal(planNextWarm(baseWarmInput(s, { guards })).fire, null);
  }
  // Fixed thinking budget with structured output/forced tool choice cannot fall back to 0; falls back to 1 when only 0 is unsupported.
  const fTool = planNextWarm(baseWarmInput(s, { guards: { route: 'live', stream: false, inMessageBatches: false, hasForcedToolChoice: true } }));
  assert.equal(fTool.fire!.maxTokens, 1);

  const gem = profileById('gemini-carbon');
  assert.equal(planNextWarm(baseWarmInput(s, { profile: gem })).fire, null, 'implicit tier skipped');

  // 1h TTL timer (54m) exceeds 30m idle max warm age: never warms past 30m idle cap.
  const s1h = warmStateAndEntry('1h');
  const p1h = planNextWarm(baseWarmInput(s1h, { entry: { prefixKey: 's1', prefixTokens: PROMPT, ttlSeconds: 3_600, expiryMs: 3_600_000, execStartMs: 0 } }));
  assert.equal(p1h.fire, null);
  assert.equal(p1h.reason, 'max-age-cap');

  // Overlap guard: real arrival 1s after scheduled start means warm would not finish first.
  assert.equal(planNextWarm(baseWarmInput(s, { nextArrivalMs: 271_000 })).fire, null);
  assert.throws(() => planNextWarm(baseWarmInput(s, { config: { mode: 'model' }, modelPContinue: undefined })), /modelPContinue/);
});

test('executeWarmPing commits a real billed cache-read refresh (zero writes) and chains next timer from warm request start', () => {
  const s = warmStateAndEntry();
  const plan = planNextWarm(baseWarmInput(s));
  const ex = executeWarmPing(baseWarmInput(s), plan.fire!);
  assert.equal(ex.costUsd, plan.fire!.expectedWarmCostUsd);
  assert.ok(ex.costUsd > 0 && ex.readTokens > 0 && ex.writeTokens === 0);
  assert.ok(ex.entry);
  assert.equal(ex.entry!.expiryMs, 270_000 + 300_000, 'expiry refreshed to warm request start + 300s');

  const next = planNextWarm(baseWarmInput(s, {
    entry: { prefixKey: 's1', prefixTokens: ex.entry!.prefixTokens, ttlSeconds: 300, expiryMs: ex.entry!.expiryMs, execStartMs: 270_000 },
    prevReadyMs: ex.execEndMs, realActivityAnchorMs: 0,
  }));
  assert.ok(next.fire, `chained warm fires (${next.reason})`);
  assert.equal(next.fire!.scheduledAtMs, 540_000, 'second warm fires 270s after first warm request start');

  // Break-even gate: a small 100k prompt misses the $0.05 pi threshold at p=0.15.
  const sSmall = createCacheState();
  advanceCacheTurn(sSmall, ANTH, tierById(ANTH, 'live'), factsFor({ inputTokens: 100_000, prefixTokens: 100_000 }), { ...ESTIMATION_DEFAULTS, profileId: ANTH.id, cacheMode: 'measured', pricingDate: '2026-12-29' });
  const smallEntry: WarmEntryRef = { prefixKey: 's1', prefixTokens: 100_000, ttlSeconds: 300, expiryMs: 300_000, execStartMs: 0 };
  const small = planNextWarm(baseWarmInput(sSmall, { entry: smallEntry }));
  assert.equal(small.fire, null);
  assert.equal(small.reason, 'below-break-even');
});

type SimRow = Record<string, unknown>;
const runSimWarm = (root: string, tag: string, content: string, extra: string[] = []) => {
  const inDir = path.join(root, `${tag}-in`);
  const outDir = path.join(root, `${tag}-out`);
  mkdirSync(inDir, { recursive: true });
  writeFileSync(path.join(inDir, 'turns.ndjson'), content);
  execFileSync(process.execPath, ['--import', 'tsx', path.resolve('scripts/simulate-public-cache.ts'),
    `--input=${inDir}`, `--out=${outDir}`, '--pricing-date=2026-12-29',
    '--profiles=anthropic-sonnet-5.6', '--policies=live-default,wire-gap,wire-gap-warm',
    '--tier-wait=batch:600', '--emit-turns=all', ...extra], { stdio: 'pipe', maxBuffer: 16 * 1024 * 1024 });
  const summary = JSON.parse(readFileSync(path.join(outDir, 'summary.json'), 'utf8')).policies as SimRow[];
  const rows = readFileSync(path.join(outDir, 'turns.ndjson'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as SimRow);
  return { summary, rows };
};

/* Streaming idle pauses (~66m) past a 1h TTL: warming at min(0.9*3600)=54m
   bridges the gap where the unwarmed entry would expire. --batch-cache-scale=0
   keeps the pure-$ router on the live pool instead of riding batch pool cache. */
const STREAM_GAPS_SEC = [30, 4_000, 20, 4_100, 25, 4_000, 20, 4_150, 30, 4_000];
const warmFixture = (mutateTail: boolean): string => {
  const lines: string[] = [];
  for (let s = 0; s < 6; s += 1) {
    const session = `warm-s-${s}`;
    let clock = 1_800_000_000_000 + s * 200_000_000;
    STREAM_GAPS_SEC.forEach((baseGap, i) => {
      const gapSec = mutateTail && i >= 4 ? baseGap + 900 : baseGap;
      const startMs = clock + gapSec * 1_000;
      const durMs = 5_000;
      const tot = 250_000 + s * 500 + i * 300;
      lines.push(JSON.stringify({
        session, lineageId: session, step: i, startMs, endMs: startMs + durMs,
        tot, out: 300, diagCached: 0, staticPrefixTokens: 40_000,
        mutation: null, mutationCause: null, stepTrigger: i === 0 ? 'user' : 'tool',
        lcpTokensVsPrevSameSession: i === 0 ? 0 : tot - 300, harness: 'test', roleTokens: { total: tot },
      }));
      clock = startMs + durMs;
    });
  }
  return lines.join('\n') + '\n';
};

const assertWarmReconciliation = (summary: SimRow[], rows: SimRow[], policyName: string): SimRow => {
  const p = summary.find((r) => r.policy === policyName)!;
  const pRows = rows.filter((r) => r.policy === policyName);
  assert.equal(pRows.length, Number(p.turns), 'warm pings never emitted as fake real turns');
  const realSum = pRows.reduce((sum, r) => sum + Number(r.costUsd), 0);
  assert.ok(Math.abs(realSum + Number(p.warmCostUsd) - Number(p.costUsd)) < 1e-9, 'billed total = real turns + warmCostUsd');
  return p;
};

test('simulator wire-gap-warm bills real warm reads, reconciles costs, leaves pure-$ policies unwarmed, and is non-lookahead', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'wire-warm-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const flags = ['--batch-cache-scale=0', '--warming-streaming'];
  const base = runSimWarm(root, 'base', warmFixture(false), flags);
  const warm = assertWarmReconciliation(base.summary, base.rows, 'wire-gap-warm');
  assert.equal(base.summary.find((r) => r.policy === 'live-default')!.warmCount, 0);
  assert.equal(base.summary.find((r) => r.policy === 'wire-gap')!.warmCount, 0, 'pure-$ wire-gap never warms');
  assert.ok(Number(warm.warmCount) > 0 && Number(warm.warmCostUsd) > 0, 'warming policy executed and paid for warm pings');
  assert.equal(warm.warmWriteTokens, 0, 'all warm pings hit live cache rather than cold-writing');
  assert.ok(Number(warm.warmReadTokens) > 0 && Number(warm.warmCostUsd) < 50, 'warm reads positive and spend bounded');
  assert.ok(Number(warm.costUsd) < Number(base.summary.find((r) => r.policy === 'wire-gap')!.costUsd), 'warming bridges idle gaps cheaper than unwarmed misses on this fixture');

  const futureMut = runSimWarm(root, 'mut', warmFixture(true), flags);
  const mutRows = futureMut.rows.filter((r) => r.policy === 'wire-gap-warm');
  const wRows = base.rows.filter((r) => r.policy === 'wire-gap-warm');
  for (const b of wRows) {
    if (Number(b.step) >= 4) continue;
    const m = mutRows.find((r) => r.session === b.session && r.step === b.step)!;
    assert.equal(m.route, b.route, `no lookahead on route step ${b.step}`);
    assert.equal(m.costUsd, b.costUsd, `no lookahead on cost step ${b.step}`);
  }

  for (const extra of [['--warming-mode=model'], ['--warming-max-tokens-one']]) {
    const run = runSimWarm(root, extra[0]!.slice(2), warmFixture(false), extra);
    const wm = assertWarmReconciliation(run.summary, run.rows, 'wire-gap-warm');
    assert.ok(Number.isFinite(Number(wm.costUsd)) && Number(wm.warmCount) >= 0);
  }
});
