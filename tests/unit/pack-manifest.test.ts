/* The tarball manifest and declaration specifiers are the adoption contract.
   These tests pin the projection without building a package. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mapTarget, publishManifest, type PackageManifest } from '../../tools/pack-manifest.ts';
import { rewriteSpecifiers } from '../../tools/pack-specifiers.ts';

const manifest: PackageManifest = {
  name: '@merlin/ui',
  version: '0.1.0',
  exports: {
    '.': './src/index.ts',
    './styles': './src/styles/global.css',
    './assets/*': './src/assets/*',
  },
  bin: { 'merlin-ui': './src/cli.ts' },
  sideEffects: ['**/*.css', './src/styles/components.ts'],
  dependencies: { '@merlin/theme': '*', react: '^19.0.0' },
};

test('pack manifest: source targets become dist targets', () => {
  assert.deepEqual(mapTarget('./src/index.ts'), {
    types: './dist/src/index.d.ts',
    default: './dist/src/index.js',
  });
  assert.equal(mapTarget('./src/styles/global.css'), './dist/src/styles/global.css');
  assert.equal(mapTarget('./src/assets/*'), './dist/src/assets/*');
});

test('pack manifest: entry fields, bin, deps, and side effects follow the map', () => {
  const published = publishManifest(manifest);
  assert.deepEqual(published['exports'], {
    '.': { types: './dist/src/index.d.ts', default: './dist/src/index.js' },
    './styles': './dist/src/styles/global.css',
    './assets/*': './dist/src/assets/*',
  });
  assert.equal(published['main'], './dist/src/index.js');
  assert.equal(published['types'], './dist/src/index.d.ts');
  assert.deepEqual(published['bin'], { 'merlin-ui': './dist/cli.js' });
  assert.deepEqual(published['sideEffects'], ['**/*.css', './dist/src/styles/components.js']);
  assert.deepEqual(published['dependencies'], { '@merlin/theme': '0.1.0', react: '^19.0.0' });
  assert.deepEqual(published['files'], ['dist']);
  assert.equal(published['private'], false);
});

test('pack manifest: the side-effect flag passes through', () => {
  assert.equal(publishManifest({ ...manifest, sideEffects: false })['sideEffects'], false);
});

test('specifiers: relative source paths become runtime paths', () => {
  assert.equal(rewriteSpecifiers("import type { A } from './a.ts';"), "import type { A } from './a.js';");
  assert.equal(rewriteSpecifiers("export * from '../b.tsx';"), "export * from '../b.js';");
  assert.equal(rewriteSpecifiers("import('./c.mts');"), "import('./c.mjs');");
  assert.equal(rewriteSpecifiers("import './d.cts';"), "import './d.cjs';");
});

test('specifiers: extensionless relative paths gain a runtime extension', () => {
  assert.equal(rewriteSpecifiers("from './components/Button/Button'"), "from './components/Button/Button.js'");
  assert.equal(rewriteSpecifiers("from '../layouts/index'"), "from '../layouts/index.js'");
});

test('specifiers: bare, asset, and declaration paths stay unchanged', () => {
  assert.equal(rewriteSpecifiers("from '@merlin/theme/tokens.ts';"), "from '@merlin/theme/tokens.ts';");
  assert.equal(rewriteSpecifiers("from './a.css';"), "from './a.css';");
  assert.equal(rewriteSpecifiers("from './a.d.ts';"), "from './a.d.ts';");
});
