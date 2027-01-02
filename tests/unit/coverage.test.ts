/* Coverage guards. The browser law sweeps the manifest, so adding a route
   joins it by existing; the visual gate keeps the hero shots plus named
   below-fold witnesses for page-local deterministic sections the runtime
   law cannot judge, and that boundary is guarded here against silent
   regrowth. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { routes } from '../../apps/web/routes.ts';
import { LAW_VIEWPORTS } from '../support/viewports.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');

const pageFiles = (): string[] => readdirSync(path.join(ROOT, 'tests/e2e'))
  .filter((name) => /^pages-.*\.test\.ts$/.test(name))
  .sort();
const pageSource = (): string => [
  read('tests/support/pages-harness.ts'),
  read('tests/support/interactive-law.ts'),
  ...pageFiles().map((name) => read(`tests/e2e/${name}`)),
].join('\n');

test('law: the page sweep reads the manifest and the one viewport matrix', () => {
  const source = pageSource();
  assert.match(source, /from '\.\.\/\.\.\/apps\/web\/routes\.ts'/, 'the sweep imports the manifest');
  assert.match(source, /for \(const route of routes\)/, 'the sweep loops every route');
  assert.match(source, /LAW_VIEWPORTS/, 'the sweep reads the shared viewport matrix');
  assert.doesNotMatch(source, /HEADING_PATHS/, 'no route allowlist replaces the sweep');
  assert.equal(LAW_VIEWPORTS.length, 3, 'the law covers three representative sizes');
});

test('law: the art sweep reads the manifest and the viewport matrix', () => {
  const source = pageSource();
  assert.match(source, /ART_SCENE_PROBE/);
  assert.match(source, /for \(const route of routes\)/);
  assert.match(source, /LAW_VIEWPORTS/);
  const probe = read('tests/support/art.ts');
  assert.match(probe, /ART_SCENE_MARKERS/);
  assert.match(probe, /data-art-copy/);
  assert.match(source, /law: every figure copy stays in its scene content box/);
});

test('visual: the hero shots and the named below-fold witnesses carry baselines', () => {
  const spec = read('tests/visual/site.spec.ts');
  for (const route of ['/', '/runtime/']) {
    assert.ok(routes.some((item) => item.path === route), `${route} is a manifest route`);
    assert.ok(spec.includes(`path: '${route}'`), `${route} has a hero shot`);
  }
  assert.match(spec, /#security/, 'the home security section has a below-fold witness');
  assert.ok(routes.some((item) => item.path === '/runtime/routing/'), 'the walkthrough route is a manifest route');
  assert.ok(spec.includes(`'/runtime/routing/'`), 'the walkthrough trace has a below-fold witness');
  assert.match(spec, /#pr-review-trace/, 'the walkthrough witness names its section anchor');
  assert.doesNotMatch(spec, /VISUAL_ROUTES/, 'the retired full-route matrix does not return');
});

test('e2e: the canonical suites name every browser file once', () => {
  const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
  const names = ['test:pages', 'test:e2e', 'test:render'];
  const command = names.map((name) => scripts[name]).join('\n')
    .replace('tests/e2e/pages-*.test.ts', pageFiles().map((name) => `tests/e2e/${name}`).join(' '));
  const files = readdirSync(path.join(ROOT, 'tests/e2e'), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.ts'))
    .map((entry) => `tests/e2e/${entry.name}`)
    .sort();
  for (const file of files) {
    assert.equal(command.split(file).length - 1, 1, `${file} must run in exactly one canonical suite`);
  }
  for (const name of names) {
    assert.ok(scripts['test:all'].includes(`npm run ${name}`), `test:all omits ${name}`);
  }
});
