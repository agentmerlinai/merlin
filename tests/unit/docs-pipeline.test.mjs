/* The writer is the only thing that touches the tree. These gates prove a
   no-op regeneration stays quiet, a check never writes, and a source/output
   overlap cannot start a watcher loop. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  buildArtifacts,
  checkArtifacts,
  outputPaths,
  writeArtifacts,
} from '../../packages/docs-model/pipeline.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const { files } = buildArtifacts({ root: ROOT });

test('pipeline: a fresh write reports every file, a repeat reports none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'docs-write-'));
  try {
    const sample = new Map([['a.txt', 'one'], ['nested/b.txt', 'two']]);
    assert.deepEqual(writeArtifacts(sample, { root: ROOT, outDir: dir }).sort(), ['a.txt', 'nested/b.txt']);
    assert.deepEqual(writeArtifacts(sample, { root: ROOT, outDir: dir }), []);
    assert.equal(readFileSync(join(dir, 'nested/b.txt'), 'utf8'), 'two');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pipeline: check reports a tampered file and never writes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'docs-check-'));
  try {
    writeArtifacts(new Map([['a.txt', 'one']]), { root: ROOT, outDir: dir });
    const tampered = new Map([['a.txt', 'two']]);
    assert.deepEqual(checkArtifacts(tampered, { root: dir }), ['a.txt']);
    assert.equal(readFileSync(join(dir, 'a.txt'), 'utf8'), 'one');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pipeline: no generated output is a JavaScript source', () => {
  for (const output of outputPaths()) {
    assert.ok(!/\.m?js$/.test(output), `${output}: generated JavaScript would be watched as a source`);
  }
});

test('pipeline: the model and the write set agree', async () => {
  const { default: model } = await import('../../packages/docs-model/model.json', { with: { type: 'json' } });
  assert.equal(model.schemaVersion, 2);
  assert.ok(files.has('packages/docs-model/model.json'));
  assert.equal(model.components.length, JSON.parse(files.get('packages/docs-model/model.json')).components.length);
});

test('pipeline: one plan owns the write set and the provenance', () => {
  const built = buildArtifacts({ root: ROOT });
  const paths = built.outputs.map((output) => output.path);
  assert.equal(new Set(paths).size, paths.length, 'an output appears twice');
  assert.deepEqual([...built.files.keys()].sort(), [...paths].sort());
  assert.deepEqual(outputPaths().sort(), [...paths].sort());
  assert.deepEqual(built.model.provenance, built.outputs);
  for (const output of built.outputs) {
    for (const input of output.inputs) {
      assert.ok(existsSync(join(ROOT, input)), `${output.path}: input "${input}" is missing`);
    }
  }
});
