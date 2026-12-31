import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { runExtractWireExamples } from '../../scripts/extract-wire-examples.ts';
import { runTrainWireModel } from '../../scripts/train-wire-model.ts';

const slices = [
  ['cc-fi16', 'freeinference-16w', 'claude-code'], ['codex-fi16', 'freeinference-16w', 'codex'],
  ['pi-fi16', 'freeinference-16w', 'pi'], ['pi-local', 'pi-local', 'pi'],
] as const;
const numbers = ['step', 'startMs', 'endMs', 'tot', 'out', 'diagCached', 'staticPrefixTokens', 'lcpTokensVsPrevSameSession'];
const categories = {
  mutation: [null, 'append', 'mutation', 'switch', 'none', 'compaction'],
  mutationCause: [null, 'system_prompt', 'tool_definitions', 'injection', 'dropped_turns', 'other', 'compaction'],
  stepTrigger: [null, 'user', 'tool'],
};
const roles = ['system', 'user', 'assistant', 'tool', 'tool_definitions'];
type Examples = Awaited<ReturnType<typeof runExtractWireExamples>>['data'];

const only = (obj: object, keys: string[]) => assert.deepEqual(Object.keys(obj).sort(), [...keys].sort());
const count = (value: unknown) => assert.ok(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
const publicTurn = (turn: Record<string, unknown>) => {
  const fields = ['session', 'lineageId', 'harness', ...Object.keys(categories), ...numbers];
  for (const field of numbers) count(turn[field]);
  for (const [key, values] of Object.entries(categories)) assert.ok(values.some(value => value === turn[key]));
  if ('lcpTokensRawO200k' in turn) {
    count(turn.lcpTokensRawO200k);
    fields.push('lcpTokensRawO200k');
  }
  if ('roleTokens' in turn) {
    assert.ok(turn.roleTokens && typeof turn.roleTokens === 'object' && !Array.isArray(turn.roleTokens));
    for (const [role, tokens] of Object.entries(turn.roleTokens)) {
      assert.ok(roles.includes(role));
      count(tokens);
    }
    fields.push('roleTokens');
  }
  only(turn, fields);
};

const publicConversations = (data: Examples, [sliceId, sourceId, harness]: typeof slices[number]) => {
  const conversations = data.conversations.filter(c => c.sliceId === sliceId);
  assert.ok(conversations.length);
  const conversationIds = conversations.map(({ turns, ...meta }, i) => {
    const id = `example-${sliceId}-${i + 1}`;
    assert.deepEqual(meta, { id, sliceId, sourceId, harness, turnCount: turns.length });
    assert.equal(turns[0].startMs, 0);
    const seen = new Set<string>();
    for (const turn of turns) {
      publicTurn(turn);
      assert.equal(turn.session, id);
      assert.equal(turn.harness, harness);
      if (!seen.has(turn.lineageId)) assert.equal(turn.lineageId, `lineage-${seen.size + 1}`);
      seen.add(turn.lineageId);
    }
    return id;
  });
  return { sliceId, sourceId, harness: sliceId === 'pi-local' ? null : harness, conversationIds };
};

const publicExamples = (file: string) => {
  const { conversations, provenance, ...header } = JSON.parse(readFileSync(file, 'utf8')) as Examples;
  assert.deepEqual(header, { schemaVersion: 1 });
  only(provenance, ['selection', 'sources', 'slices', 'createdAt']);
  assert.equal(provenance.createdAt, new Date(provenance.createdAt).toISOString());
  assert.equal(provenance.selection, 'test-split sessions; stratified by length bucket; deterministic session-hash order');
  assert.deepEqual(provenance.sources.map(({ turns, sessions, ...source }) => {
    count(turns);
    count(sessions);
    return source;
  }), [{ id: 'freeinference-16w', label: 'freeinference' }, { id: 'pi-local', label: 'pi' }]);
  const expected = slices.map(s => publicConversations({ ...header, provenance, conversations }, s));
  assert.deepEqual(provenance.slices, expected);
  assert.equal(conversations.length, expected.flatMap(s => s.conversationIds).length);
  return conversations;
};

test('bundled replay examples expose only public metadata, local aliases, category enums and counts', () => {
  publicExamples('apps/web/src/data/wire-gap-examples.json');
});

const epoch = 1_800_000_000_000;
const fixture = (t: TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'private-root-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fi = join(root, 'private-fi'), pi = join(root, 'private-pi');
  const rows = slices.map(([, , harness], i) => Array.from({ length: 8 }, (_, step) => ({
    session: `private-session-${[1, 2, 14, 15][i]}`, lineageId: `private-lineage-${step % 2}`, step, harness,
    startMs: epoch + step * 2000, endMs: epoch + step * 2000 + 800, messages: [{ content: 'private-text' }],
    requestId: 'private-request', roleTokens: { tool: 30, user: 20 }, tot: 50, out: 3, diagCached: 0,
    staticPrefixTokens: 0, mutation: null, mutationCause: null, stepTrigger: 'user', lcpTokensVsPrevSameSession: 0,
  })));
  const write = (dir: string, turns: object[]) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'turns.ndjson'), turns.map(turn => JSON.stringify(turn)).join('\n'));
  };
  write(fi, rows.slice(0, 3).flat());
  const local = (extra = {}) => write(pi, rows[3].map(turn => ({ ...turn, ...extra })));
  local();
  return { root, fi, pi, local, sources: `--sources=freeinference-16w=${fi},pi-local=${pi}` };
};

const published = (file: string) => {
  const text = readFileSync(file, 'utf8');
  assert.doesNotMatch(text, /private-|18000000/);
  return JSON.parse(text);
};

test('export strips source paths, identifiers, raw clocks, and non-replay fields', async t => {
  const { root, sources } = fixture(t);
  const out = join(root, 'examples.json');
  await runExtractWireExamples([sources, `--out=${out}`]);
  published(out);
  for (const { turns } of publicExamples(out)) {
    assert.deepEqual(turns[1].roleTokens, { tool: 30, user: 20 });
    assert.equal(turns[1].endMs, 2800);
    assert.equal(turns[1].lineageId, 'lineage-2');
  }
});

test('untrusted nested keys, free-form categories and invalid counts stop publication', async t => {
  const { root, sources, local } = fixture(t);
  const out = join(root, 'examples.json');
  const invalid = [
    ...[...Object.keys(categories), 'harness', ...numbers, 'lcpTokensRawO200k'].map(key => ({ [key]: 'private-text' })),
    ...[{ 'private-key': 1 }, { user: 'private-text' }, { user: { id: 'private-text' } }, { user: -1 }, { user: 0.5 },
      { user: Number.MAX_SAFE_INTEGER + 1 }, ['private-text'], null].map(roleTokens => ({ roleTokens })),
  ];
  for (const fields of invalid) {
    local(fields);
    await assert.rejects(runExtractWireExamples([sources, `--out=${out}`]), /invalid|unknown roleTokens/);
    assert.ok(!existsSync(out));
  }
});

const training = async (t: TestContext) => {
  const { root, fi, pi } = fixture(t);
  const prior = join(root, 'private-model.json'), out = join(root, 'fine.json');
  await runTrainWireModel(['--mode=pretrain', `--sources=private-name=${fi}`, `--out=${prior}`]);
  const model = published(prior);
  const tune = async (split: string) => {
    writeFileSync(prior, JSON.stringify(model));
    await runTrainWireModel(['--mode=finetune', `--split=${split}`, `--prior=${prior}`, `--telemetry=${pi}`, `--out=${out}`]);
  };
  return { root, fi, pi, prior, out, model, tune };
};

test('training and fine-tuning publish aggregate provenance without paths or inherited private metadata', async t => {
  const { root, fi, pi, prior, out, model, tune } = await training(t);
  Object.assign(model.provenance, { notes: 'private-text', fineTunedFrom: prior, directory: root });
  Object.assign(model.provenance.sources[0], { label: fi, id: 'private-id', path: pi });
  for (const split of ['train', 'all']) {
    await tune(split);
    const { provenance } = published(out);
    only(provenance, ['createdAt', 'sources', 'split', 'priorStrength', 'notes']);
    assert.deepEqual(provenance.sources, [{ id: 'source-1', label: 'source-1', turns: 24, sessions: 3 }]);
    assert.match(provenance.notes, /^local fine-tune localTurns=\d+ localSessions=\d+ localSamples=\d+$/);
  }
});

test('fine-tuning cannot publish private prior fields even when no local sessions enter training', async t => {
  const { model, out, tune } = await training(t);
  const { cells, termByTrigger } = model.counts;
  cells['tr:user:private-id'] = cells['tr:user'];
  await assert.rejects(tune('all'), /wire count key/);
  delete cells['tr:user:private-id'];
  termByTrigger.user.path = 'private-path';
  await assert.rejects(tune('train'), /terminal metadata/);
  assert.ok(!existsSync(out));
});
