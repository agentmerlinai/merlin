/* Authored prose is allowed to explain. It is not allowed to name a path, a
   command, a token, or a symbol that no longer exists. The model's system
   block and every docs page module are checked by the same resolvers. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildArtifacts } from '../../packages/docs-model/pipeline.mjs';
import { authoredCopy, claimProblems } from '../../packages/docs-model/claims.mjs';

const { model } = buildArtifacts();

test('claims: every authored reference resolves', () => {
  assert.deepEqual(claimProblems(model), []);
});

test('claims: a stale path, command, token, or symbol fails', () => {
  const broken = structuredClone(model);
  broken.system.limits[0].body +=
    ' Use `applyOverridesX()`, `--not-a-token`, `npm run nope`, and `packages/nope.js`.';
  assert.deepEqual(claimProblems(broken), [
    'path "packages/nope.js" does not exist',
    'command "npm run nope" is not a root script',
    'symbol "applyOverridesX" is not exported',
    'token "--not-a-token" does not resolve',
  ]);
});

test('claims: the same resolvers check the page copy', () => {
  const copy = 'A story names `packages/nope.js`, `npm run nope`, `--not-a-token`, and `applyOverridesX`.';
  assert.deepEqual(claimProblems(model, { copy }), [
    'path "packages/nope.js" does not exist',
    'command "npm run nope" is not a root script',
    'token "--not-a-token" does not resolve',
    'symbol "applyOverridesX" is not exported',
  ]);
});

test('claims: the copy scan covers the story acts and the page heroes', () => {
  const copy = authoredCopy();
  assert.ok(copy.length > 100_000, `the copy scan read ${copy.length} characters`);
  for (const sentence of ['Agent interfaces drift.', 'Six rules, three properties.', 'Every claim here has a gate.']) {
    assert.ok(copy.includes(sentence), `the copy scan misses "${sentence}"`);
  }
});

test('claims: an import specifier or a bare example name is not a claim', () => {
  const copy = "import raw from '@merlin/theme/llms.txt?raw'; A comment shows specimen.tsx and loop.ts.";
  assert.deepEqual(claimProblems(model, { copy }), []);
});
