/* The generated model is the page contract. These gates prove it is valid,
   deterministic, current, and complete enough to replace the hand lists. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildSiteArtifacts, checkArtifacts } from '../../packages/site/src/pipeline.ts';
import { kitManifest } from '@merlin/provider-ts';
import { repoBundles } from '../../tools/bundles.ts';
import type { MerlinFacts } from '../../packages/provider-merlin/model.ts';
import { modelProblems } from '../../packages/provider-merlin/validate.ts';
import site from '../../apps/web/merlin.config.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const manifest = kitManifest();
const bundles = repoBundles(site, manifest);
const first = buildSiteArtifacts(site, bundles, manifest);
const merlin = first.model.facts['merlin'] as unknown as MerlinFacts;

test('model: schema and invariants pass', () => {
  assert.deepEqual(modelProblems(first.model), []);
});

test('model: a second build is byte-identical', () => {
  const second = buildSiteArtifacts(site, bundles, manifest);
  assert.equal(
    JSON.stringify(second.files.get('packages/provider-merlin/model.json')),
    JSON.stringify(first.files.get('packages/provider-merlin/model.json')),
  );
  for (const [path, body] of first.files) {
    assert.equal(second.files.get(path), body, `${path}: build is not deterministic`);
  }
});

test('model: every generated artifact is current', () => {
  assert.deepEqual(checkArtifacts(first.files, { root: ROOT }), [],
    'generated artifacts are stale: run npm run generate');
});

/* The catalog reads guidance from the component contract. A component without
   it would vanish from the catalog at render time, so fail at build time. */
test('model: every component publishes catalog guidance', () => {
  for (const component of merlin.components) {
    const docs = component.contract?.docs;
    assert.ok(docs, `${component.name}: contract.json is missing docs`);
    assert.ok(['blocks', 'structures', 'compositions', 'page'].includes(docs.tier),
      `${component.name}: unknown tier "${docs.tier}"`);
    assert.ok(docs.when && docs.a11y, `${component.name}: docs.when and docs.a11y are required`);
    for (const ref of docs.related ?? []) {
      assert.ok(merlin.components.some((entry) => entry.name.toLowerCase() === ref.replaceAll('-', '')),
        `${component.name}: related component "${ref}" does not exist`);
    }
  }
});

test('model: every read-order path exists', () => {
  for (const entry of merlin.system.readOrder) {
    assert.ok(existsSync(join(ROOT, entry.path)), `${entry.path}: read-order target is missing`);
  }
});

test('model: every sample token resolves in the theme', () => {
  const semantic = new Set([
    ...Object.keys(merlin.theme.semanticLight),
    ...Object.keys(merlin.theme.semanticDark),
  ]);
  for (const token of [...merlin.system.samples.tokens, ...merlin.system.samples.roles]) {
    assert.ok(semantic.has(token), `${token}: sample does not resolve`);
  }
});

test('model: the catalog preserves every component', async () => {
  const { DETAILS } = await import('../../apps/web/src/pages/design-system/catalog-data.ts');
  assert.equal(Object.keys(DETAILS).length, merlin.components.length);
});

/* The public copies are byte-equal mirrors. A partial write must fail here,
   not surface as one stale mirror at deploy time. */
test('model: public mirrors equal their canonical artifacts', () => {
  const pairs = [
    ['packages/theme/design-system.json', 'apps/web/public/design-system.json'],
    ['packages/theme/llms.txt', 'apps/web/public/llms.txt'],
    ['packages/theme/design-system/tokens.json', 'apps/web/public/design-system/tokens.json'],
    ['packages/theme/design-system/components.json', 'apps/web/public/design-system/components.json'],
    ['packages/theme/design-system/dtcg.json', 'apps/web/public/design-system/dtcg.json'],
    ['packages/theme/design-system/dtcg.dark.json', 'apps/web/public/design-system/dtcg.dark.json'],
    ['packages/provider-merlin/model.json', 'apps/web/public/design-system/model.json'],
  ];
  for (const [canonical, mirror] of pairs) {
    assert.equal(first.files.get(canonical), first.files.get(mirror), `${mirror}: mirror drifted`);
  }
});
