/* The writer is the only thing that touches the tree. These gates prove a
   no-op regeneration stays quiet, a check never writes, and a source/output
   overlap cannot start a watcher loop. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  buildSiteArtifacts,
  checkArtifacts,
  outputPaths,
  writeArtifacts,
} from '../../packages/site/src/pipeline.ts';
import { kitManifest } from '@merlin/provider-ts';
import { repoBundles } from '../../tools/bundles.ts';
import type { MerlinFacts } from '../../packages/provider-merlin/model.ts';
import paths from '../../apps/web/merlin.paths.ts';
import site from '../../apps/web/merlin.config.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const manifest = kitManifest();
const bundles = repoBundles(site, manifest);
const { files } = buildSiteArtifacts(site, bundles, manifest);
const modelJSON = files.get('packages/provider-merlin/model.json') ?? '';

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
  for (const output of outputPaths(site, bundles, manifest)) {
    assert.ok(!/\.m?js$/.test(output), `${output}: generated JavaScript would be watched as a source`);
  }
});

test('pipeline: the model and the write set agree', async () => {
  const { default: model } = await import('../../packages/provider-merlin/model.json', { with: { type: 'json' } });
  assert.equal(model.schemaVersion, 4);
  assert.ok(files.has('packages/provider-merlin/model.json'));
  const components = (model.facts.merlin as unknown as MerlinFacts).components;
  assert.equal(components.length, (JSON.parse(modelJSON).facts.merlin as unknown as MerlinFacts).components.length);
});

test('pipeline: component styles resolve from the generated file', () => {
  const body = files.get(paths.targets.componentStyles) ?? '';
  assert.ok(body.length > 0, 'the plan has no component styles');
  for (const [, specifier] of body.matchAll(/from '([^']+)'/g)) {
    assert.ok(specifier?.startsWith('.'), `${specifier}: not a relative import`);
    assert.ok(!specifier?.includes('packages/'), `${specifier}: repo-relative import`);
    assert.ok(
      existsSync(resolve(ROOT, paths.uiSource, 'styles', specifier ?? '')),
      `${specifier}: missing sheet`,
    );
  }
});

test('pipeline: the adapter generated set matches the plan', () => {
  assert.deepEqual([...paths.generated].sort(), outputPaths(site, bundles, manifest).sort());
});

test('pipeline: one plan owns the write set and the provenance', () => {
  const built = buildSiteArtifacts(site, bundles, manifest);
  const paths = built.outputs.map((output) => output.path);
  assert.equal(new Set(paths).size, paths.length, 'an output appears twice');
  assert.deepEqual([...built.files.keys()].sort(), [...paths].sort());
  assert.deepEqual(outputPaths(site, bundles, manifest).sort(), [...paths].sort());
  assert.deepEqual(built.model.provenance, built.outputs);
  for (const output of built.outputs) {
    for (const input of output.inputs) {
      assert.ok(existsSync(join(ROOT, input)), `${output.path}: input "${input}" is missing`);
    }
  }
});
