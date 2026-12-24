/* Authored prose is allowed to explain. It is not allowed to name a path, a
   command, a token, or a symbol that no longer exists. The model's system
   block and every docs page module are checked by the same resolvers. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSiteArtifacts } from '../../packages/site/src/pipeline.ts';
import { kitManifest } from '@merlin/provider-ts';
import { authoredCopy, claimProblems } from '../../packages/engine/claims.ts';
import { repoBundles } from '../../tools/bundles.ts';
import type { MerlinFacts } from '../../packages/provider-merlin/model.ts';
import site from '../../apps/web/merlin.config.ts';

const manifest = kitManifest();
const bundles = repoBundles(site, manifest);
const { model } = buildSiteArtifacts(site, bundles, manifest);
const facts = model.facts['merlin'] as unknown as MerlinFacts;
const options = { root: site.root, text: JSON.stringify(facts.system), copy: authoredCopy(site.root, site.claims?.copyDirs), bundles };

test('claims: every authored reference resolves', () => {
  assert.deepEqual(claimProblems(options), []);
});

test('claims: a stale path, command, token, or symbol fails', () => {
  const broken = structuredClone(facts);
  broken.system.limits[0]!.body +=
    ' Use `applyOverridesX()`, `--not-a-token`, `npm run nope`, and `packages/nope.js`.';
  assert.deepEqual(claimProblems({ ...options, text: JSON.stringify(broken.system) }), [
    'path "packages/nope.js" does not exist',
    'symbol "applyOverridesX" is not exported',
    'token "--not-a-token" does not resolve',
    'command "npm run nope" is not registered by a provider',
  ]);
});

test('claims: the same resolvers check the page copy', () => {
  const copy = 'A story names `packages/nope.js`, `npm run nope`, `--not-a-token`, and `applyOverridesX`.';
  assert.deepEqual(claimProblems({ ...options, copy }), [
    'path "packages/nope.js" does not exist',
    'command "npm run nope" is not registered by a provider',
    'token "--not-a-token" does not resolve',
    'symbol "applyOverridesX" is not exported',
  ]);
});

test('claims: the copy scan covers the story acts and the page heroes', () => {
  const copy = authoredCopy(undefined, site.claims?.copyDirs);
  assert.ok(copy.length > 100_000, `the copy scan read ${copy.length} characters`);
  for (const sentence of ['Agent interfaces drift.', 'Six rules, three properties.', 'Every claim here has a gate.']) {
    assert.ok(copy.includes(sentence), `the copy scan misses "${sentence}"`);
  }
});

test('claims: an import specifier or a bare example name is not a claim', () => {
  const copy = "import raw from '@merlin/theme/llms.txt?raw'; A comment shows specimen.tsx and loop.ts.";
  assert.deepEqual(claimProblems({ ...options, copy }), []);
});
