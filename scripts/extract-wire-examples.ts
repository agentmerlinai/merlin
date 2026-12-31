/* Browser-calculator example conversations derived from the wire-gap calibration
   datasets. Test-split sessions only, whitelist WireReplayTurn fields, anonymised
   ids, timestamps rebased to 0. Fail loud if a dataset/slice is absent. */
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import type { WireReplayTurn } from '../apps/web/src/data/wire-eval.ts';
import { publicWireSource } from './train-wire-model.ts';
import { collectNdjsonFiles, sessionInTrain, type WireSourceSummary } from './lib/wire-telemetry-io.ts';

type SourceSpec = { id: string; path: string };
type SliceDef = { sliceId: string; sourceId: string; harness: string | null };
type ExampleTurn = Omit<WireReplayTurn, 'session'>;

/* Slice ids/harness values mirror wire-gap-benchmarks.ts WIRE_SLICE_ORDER/WIRE_HARNESS_BY_SLICE; pi-local = any harness. */
const SLICES: readonly SliceDef[] = [
  { sliceId: 'cc-fi16', sourceId: 'freeinference-16w', harness: 'claude-code' },
  { sliceId: 'codex-fi16', sourceId: 'freeinference-16w', harness: 'codex' },
  { sliceId: 'pi-fi16', sourceId: 'freeinference-16w', harness: 'pi' },
  { sliceId: 'pi-local', sourceId: 'pi-local', harness: null },
];
/* Prior provenance ids in apps/web/src/data/wire-gap-prior.json; examples must derive from exactly those sources. */
const EXPECTED_SOURCE_IDS: readonly string[] = ['freeinference-16w', 'pi-local'];
const DEFAULT_SOURCES = `freeinference-16w=${path.join(homedir(), 'merlin-public-sim/data/freeinference')},pi-local=${path.join(homedir(), 'merlin-wire-sim/input/pi')}`;
const DEFAULT_OUT = 'apps/web/src/data/wire-gap-examples.json';
const MIN_TURNS = 8;
const MAX_TURNS = 120;
const BUCKETS = [
  { name: 'short', min: 8, max: 24 },
  { name: 'medium', min: 25, max: 60 },
  { name: 'long', min: 61, max: 120 },
] as const;

const ROLES = new Set(['system', 'user', 'assistant', 'tool', 'tool_definitions']);
const CATEGORIES = {
  mutation: [null, 'append', 'mutation', 'switch', 'none', 'compaction'],
  mutationCause: [null, 'system_prompt', 'tool_definitions', 'injection', 'dropped_turns', 'other', 'compaction'],
  stepTrigger: ['user', 'tool', null],
  harness: SLICES.flatMap(s => s.harness === null ? [] : [s.harness]),
} as const;

const arg = (argv: readonly string[], name: string, fallback: string): string => {
  const prefix = `--${name}=`;
  const hit = argv.find((value) => value.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
};

const positiveIntArg = (argv: readonly string[], name: string, fallback: number): number => {
  const value = Number(arg(argv, name, String(fallback)));
  if (!Number.isInteger(value) || value <= 0) throw new Error(`--${name} must be a positive integer`);
  return value;
};

const parseSources = (argv: readonly string[]): SourceSpec[] => {
  const specs = arg(argv, 'sources', DEFAULT_SOURCES).split(',').map((part): SourceSpec => {
    const separator = part.indexOf('=');
    const id = part.slice(0, separator).trim();
    const sourcePath = part.slice(separator + 1).trim();
    if (separator <= 0 || !id || !sourcePath) throw new Error(`invalid --sources entry '${part}'; expected <id>=<path>`);
    return { id, path: sourcePath };
  });
  const ids = specs.map((s) => s.id).sort();
  if (ids.length !== EXPECTED_SOURCE_IDS.length || ids.some((id, i) => id !== [...EXPECTED_SOURCE_IDS].sort()[i])) {
    throw new Error(`--sources ids must be exactly ${EXPECTED_SOURCE_IDS.join(',')}; got ${ids.join(',')}`);
  }
  return specs;
};

/* Same h*31 family as sessionInTrain (wire-telemetry-io.ts) so order is deterministic and split-aligned; returns full hash, not just the train/test bit. */
const sessionHash = (session: string): number => {
  let h = 0;
  for (const ch of session) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h;
};

const nonEmptyFiles = (input: string): string[] => {
  const files = collectNdjsonFiles(input);
  if (files.length === 0) throw new Error(`no turns.ndjson files found under '${input}'`);
  return files;
};

const sliceOf = (sourceId: string, harness: unknown): SliceDef | null =>
  SLICES.find((s) => s.sourceId === sourceId && (s.harness === null || s.harness === harness)) ?? null;

const groupKey = (sliceId: string, session: string): string => `${sliceId}\0${session}`;
const bucketOf = (turnCount: number): number => BUCKETS.findIndex((b) => turnCount >= b.min && turnCount <= b.max);

/* Streaming line reader mirrors wire-telemetry-io.ts lineStream (unexported there). */
const forEachRow = async (file: string, onRow: (row: Record<string, unknown>, where: string) => void): Promise<void> => {
  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  let lineNumber = 0;
  try {
    for await (const line of rl) {
      lineNumber += 1;
      if (!line.trim()) continue;
      let parsed: unknown;
      try { parsed = JSON.parse(line) as unknown; } catch {
        throw new Error(`${file}:${lineNumber}: invalid JSON`);
      }
      if (typeof parsed !== 'object' || parsed === null) throw new Error(`${file}:${lineNumber}: turn must be an object`);
      onRow(parsed as Record<string, unknown>, `${file}:${lineNumber}`);
    }
  } finally { rl.close(); }
};

type SourceScan = { summary: WireSourceSummary; counts: Map<string, number> };

const scanSourcePass1 = async (spec: SourceSpec): Promise<SourceScan> => {
  const sessions = new Set<string>();
  const counts = new Map<string, number>();
  let turns = 0;
  for (const file of nonEmptyFiles(spec.path)) {
    await forEachRow(file, (row, where) => {
      const session = identifier(row.session, where);
      sessions.add(session);
      turns += 1;
      if (sessionInTrain(session)) return;
      const slice = sliceOf(spec.id, row.harness);
      if (slice === null) return;
      const key = groupKey(slice.sliceId, session);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
  }
  const summary = publicWireSource({ id: spec.id, turns, sessions: sessions.size }, EXPECTED_SOURCE_IDS.indexOf(spec.id));
  return { summary, counts };
};

type Candidate = { sliceId: string; session: string; turnCount: number; bucket: number; hash: number };

const candidatesOf = (sliceId: string, counts: ReadonlyMap<string, number>): Candidate[] => {
  const prefix = `${sliceId}\0`;
  const out: Candidate[] = [];
  for (const [key, turnCount] of counts) {
    if (!key.startsWith(prefix)) continue;
    const bucket = bucketOf(turnCount);
    if (bucket < 0) continue;
    const session = key.slice(prefix.length);
    out.push({ sliceId, session, turnCount, bucket, hash: sessionHash(session) });
  }
  return out;
};

const pickForBucket = (pool: Candidate[], picked: Set<string>, targetBucket: number): Candidate | null => {
  const remaining = pool.filter((c) => !picked.has(c.session));
  const inBucket = remaining.filter((c) => c.bucket === targetBucket).sort((a, b) => a.hash - b.hash);
  if (inBucket.length > 0) return inBucket[0];
  const byDistance = remaining.sort((a, b) =>
    (Math.abs(a.bucket - targetBucket) - Math.abs(b.bucket - targetBucket)) || (a.hash - b.hash));
  return byDistance[0] ?? null;
};

const selectSlice = (slice: SliceDef, counts: ReadonlyMap<string, number>, perSlice: number): Candidate[] => {
  const pool = candidatesOf(slice.sliceId, counts);
  if (pool.length === 0) throw new Error(`slice '${slice.sliceId}' has no eligible test-split sessions (${MIN_TURNS}..${MAX_TURNS} turns)`);
  const picked = new Set<string>();
  const chosen: Candidate[] = [];
  for (let i = 0; i < perSlice; i += 1) {
    const pick = pickForBucket(pool, picked, i % BUCKETS.length);
    if (pick === null) break;
    picked.add(pick.session);
    chosen.push(pick);
  }
  return chosen;
};

const identifier = (value: unknown, where: string): string => {
  if (typeof value !== 'string' || !value) throw new Error(`${where}: invalid trace identifier`);
  return value;
};

const count = (value: unknown, where: string): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error(`${where}: invalid count`);
  return value;
};

const roleCounts = (value: unknown, where: string): Record<string, number> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${where}: invalid roleTokens`);
  const out: Record<string, number> = {};
  for (const [role, tokens] of Object.entries(value)) {
    // Dropping an unknown role would silently change prefix scaling.
    if (!ROLES.has(role)) throw new Error(`${where}: unknown roleTokens key`);
    out[role] = count(tokens, `${where}: roleTokens`);
  }
  return out;
};

const whitelistTurn = (row: Record<string, unknown>, where: string): ExampleTurn => {
  const numeric = (field: string) => count(row[field], `${where}: ${field}`);
  const category = <K extends keyof typeof CATEGORIES>(field: K): (typeof CATEGORIES)[K][number] => {
    const value = CATEGORIES[field].find(option => option === row[field]);
    if (value === undefined) throw new Error(`${where}: invalid ${field}`);
    return value;
  };
  return {
    lineageId: identifier(row.lineageId, where), step: numeric('step'), startMs: numeric('startMs'), endMs: numeric('endMs'),
    tot: numeric('tot'), out: numeric('out'), diagCached: numeric('diagCached'), staticPrefixTokens: numeric('staticPrefixTokens'),
    mutation: category('mutation'), mutationCause: category('mutationCause'), stepTrigger: category('stepTrigger'),
    lcpTokensVsPrevSameSession: numeric('lcpTokensVsPrevSameSession'), harness: category('harness'),
    ...(row.lcpTokensRawO200k === undefined ? {} : { lcpTokensRawO200k: numeric('lcpTokensRawO200k') }),
    ...(row.roleTokens === undefined ? {} : { roleTokens: roleCounts(row.roleTokens, where) }),
  };
};

const collectTurnsPass2 = async (
  spec: SourceSpec, wanted: ReadonlySet<string>,
): Promise<Map<string, ExampleTurn[]>> => {
  const grouped = new Map<string, ExampleTurn[]>();
  for (const file of nonEmptyFiles(spec.path)) {
    await forEachRow(file, (row, where) => {
      const slice = sliceOf(spec.id, row.harness);
      if (slice === null) return;
      const key = groupKey(slice.sliceId, identifier(row.session, where));
      if (!wanted.has(key)) return;
      const bucket = grouped.get(key) ?? [];
      bucket.push(whitelistTurn(row, where));
      grouped.set(key, bucket);
    });
  }
  return grouped;
};

const anonymiseConversation = (slice: SliceDef, index: number, rawTurns: readonly ExampleTurn[]) => {
  const sorted = [...rawTurns].sort((a, b) => (a.startMs - b.startMs) || (a.step - b.step));
  const baseMs = sorted[0].startMs;
  const id = `example-${slice.sliceId}-${index}`;
  const lineageIds = new Map<string, string>();
  const turns = sorted.map((t) => {
    const originalLineage = t.lineageId;
    if (!lineageIds.has(originalLineage)) lineageIds.set(originalLineage, `lineage-${lineageIds.size + 1}`);
    return {
      session: id,
      ...t,
      lineageId: lineageIds.get(originalLineage)!,
      startMs: t.startMs - baseMs,
      endMs: t.endMs - baseMs,
    };
  });
  return {
    id, sliceId: slice.sliceId, sourceId: slice.sourceId,
    harness: turns[0].harness,
    turnCount: turns.length, turns,
  };
};

export const runExtractWireExamples = async (argv: readonly string[]) => {
  const out = arg(argv, 'out', DEFAULT_OUT);
  const perSlice = positiveIntArg(argv, 'per-slice', 3);
  const specs = parseSources(argv);
  const summaries: WireSourceSummary[] = [];
  const countsBySliceSource = new Map<string, number>();
  const turnsByKey = new Map<string, ExampleTurn[]>();
  for (const spec of specs) {
    const scan = await scanSourcePass1(spec);
    summaries.push(scan.summary);
    for (const [k, v] of scan.counts) countsBySliceSource.set(k, v);
  }
  const sliceSelections = SLICES.map((slice) => {
    const chosen = selectSlice(slice, countsBySliceSource, perSlice);
    const wanted = new Set(chosen.map((c) => groupKey(c.sliceId, c.session)));
    return { slice, chosen, wanted };
  });
  for (const spec of specs) {
    const wanted = new Set<string>();
    for (const { slice, wanted: sliceWanted } of sliceSelections) {
      if (slice.sourceId !== spec.id) continue;
      for (const key of sliceWanted) wanted.add(key);
    }
    const grouped = await collectTurnsPass2(spec, wanted);
    for (const [k, v] of grouped) turnsByKey.set(k, v);
  }
  const conversations = sliceSelections.flatMap(({ slice, chosen }) =>
    chosen.map((candidate, i) => {
      const raw = turnsByKey.get(groupKey(slice.sliceId, candidate.session)) ?? [];
      if (raw.length !== candidate.turnCount) {
        throw new Error(`slice '${slice.sliceId}' session collected ${raw.length} turns, expected ${candidate.turnCount}`);
      }
      return anonymiseConversation(slice, i + 1, raw);
    }));
  const data = {
    schemaVersion: 1,
    provenance: {
      createdAt: new Date().toISOString(),
      selection: 'test-split sessions; stratified by length bucket; deterministic session-hash order',
      sources: summaries,
      slices: SLICES.map((slice) => ({
        sliceId: slice.sliceId, sourceId: slice.sourceId, harness: slice.harness,
        conversationIds: conversations.filter((c) => c.sliceId === slice.sliceId).map((c) => c.id),
      })),
    },
    conversations,
  };
  const outResolved = path.resolve(out);
  mkdirSync(path.dirname(outResolved), { recursive: true });
  writeFileSync(outResolved, `${JSON.stringify(data, null, 2)}\n`);
  const totalTurns = conversations.reduce((sum, c) => sum + c.turnCount, 0);
  console.log(`wrote ${outResolved} conversations=${conversations.length} turns=${totalTurns} sources=${summaries.length} slices=${SLICES.length} perSlice=${perSlice}`);
  for (const c of conversations) console.log(`  ${c.id} harness=${c.harness} turns=${c.turnCount}`);
  return { out: outResolved, data };
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await runExtractWireExamples(process.argv.slice(2));
}
