/* The provider protocol is the language boundary. These gates prove that a
   bundle from any supported language validates, merges into one namespaced
   model, and supplies the claim index the engine checks. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ProviderBundle } from '@merlin/contracts';
import { assertBundle, bundleProblems, mergeBundles } from '../../packages/engine/bundle.ts';
import { claimIndexFrom, claimProblems } from '../../packages/engine/claims.ts';
import { buildModel } from '../../packages/engine/model.ts';
import { modelProblems } from '../../packages/engine/validate.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const fixture = (name: string): ProviderBundle =>
  JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/providers', `${name}.json`), 'utf8')) as ProviderBundle;

const LANGUAGES = ['python', 'go', 'rust', 'java'] as const;

test('providers: every language fixture validates against the published schema', () => {
  for (const name of LANGUAGES) {
    assert.deepEqual(bundleProblems(fixture(name)), [], `${name}: invalid provider bundle`);
  }
});

test('providers: bundles merge into one model with unique fact owners', () => {
  const bundles = LANGUAGES.map(fixture);
  const merged = mergeBundles(bundles);
  assert.deepEqual(Object.keys(merged.facts).sort(), [...LANGUAGES].sort());
  assert.deepEqual(merged.providers.map((provider) => provider.id), [...LANGUAGES]);
  const model = buildModel({ bundles });
  assert.deepEqual(modelProblems(model), []);
  assert.ok('engine' in model.facts);
  assert.equal(model.facts['engine']?.protocol, 1);
});

test('providers: two providers cannot own one fact namespace', () => {
  const first = fixture('python');
  const second = { ...fixture('go'), facts: { python: { package: 'other' } } };
  assert.throws(() => mergeBundles([first, second]), /fact owner "python" is claimed by more than one provider/);
});

test('providers: an unknown capability or protocol fails validation', () => {
  const broken = { ...fixture('go'), capabilities: ['facts', 'telepathy'] };
  const problems = bundleProblems(broken);
  assert.ok(problems.some((problem) => problem.includes('telepathy')), 'unknown capability must fail');
  assert.throws(() => assertBundle({ ...fixture('rust'), protocol: 2 }), /invalid bundle/);
});

test('providers: claims resolve through the merged provider index', () => {
  const bundles = LANGUAGES.map(fixture);
  const index = claimIndexFrom(bundles);
  assert.ok(index.symbols.has('render_panel'));
  assert.ok(index.commands.has('go test ./...'));
  const text =
    'Run `pytest`, `go test ./...`, `cargo test`, and `mvn test`. Call `render_panel()` and `renderPanel()`; read `--example-gap`.';
  assert.deepEqual(claimProblems({ root: ROOT, text, bundles }), []);
  assert.deepEqual(
    claimProblems({ root: ROOT, text: 'Run `pytest -x`, `cargo nope`, `render_x()`, and `--missing-token`.', bundles }),
    [
      'command "pytest -x" is not registered by a provider',
      'command "cargo nope" is not registered by a provider',
      'symbol "render_x" is not exported',
      'token "--missing-token" does not resolve',
    ],
  );
});

test('providers: a subprocess provider writes a bundle the engine accepts', async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { runProvider } = await import('../../packages/engine/providers.ts');
  const dir = mkdtempSync(join(tmpdir(), 'merlin-provider-'));
  try {
    writeFileSync(join(dir, 'provider.json'), JSON.stringify(fixture('python')));
    const bundle = runProvider(
      { id: 'python', command: `node -e "const fs=require('fs');fs.copyFileSync('provider.json','out.json')"`, out: 'out.json' },
      { cwd: dir },
    );
    assert.equal(bundle.provider.id, 'python');
    assert.equal(bundle.protocol, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
