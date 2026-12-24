/* Coverage guards. The browser gates are only as complete as their route set:
   a hand list can quietly drop a new page. These tests prove the law sweeps
   the manifest and the visual set is derived from it, so adding a route joins
   every gate by existing. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { routes } from '../../apps/web/routes.ts';
import { LAW_VIEWPORTS } from '../support/viewports.ts';
import { visualRoutes } from '../support/visual-routes.ts';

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
  assert.equal(LAW_VIEWPORTS.length, 6, 'the law covers six sizes');
});

test('law: the art sweep reads the manifest and the viewport matrix', () => {
  const source = pageSource();
  assert.match(source, /ART_SCENE_PROBE/);
  assert.match(source, /for \(const route of routes\)/);
  assert.match(source, /LAW_VIEWPORTS/);
  const probe = read('tests/support/art.ts');
  assert.match(probe, /ART_SCENE_MARKERS/);
});

test('visual: the baseline set is the manifest, not a hand list', () => {
  const expected = routes
    .filter((route) => route.ssr !== false)
    .map((route) => ({ name: route.id, path: route.path }));
  assert.deepEqual(visualRoutes(routes), expected, 'every document route has a baseline');
  assert.ok(expected.length > 1, 'the manifest is populated');
  const spec = read('tests/visual/site.spec.ts');
  assert.match(spec, /VISUAL_ROUTES/, 'the spec reads the derived set');
  assert.doesNotMatch(spec, /const PAGES = \[/, 'no hand route list survives');
});

test('visual: component crops read the catalog route manifest', () => {
  const spec = read('tests/visual/components.spec.ts');
  assert.match(spec, /catalog-component/, 'the crop set comes from manifest routes');
  assert.match(spec, /data-specimen/, 'each crop targets the component specimen box');
  assert.doesNotMatch(spec, /const COMPONENTS = \[/, 'no hand component list survives');
});

test('e2e: the ordered suite names every browser file', () => {
  const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
  const command = scripts['test:e2e'];
  const files = readdirSync(path.join(ROOT, 'tests/e2e'), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.ts'))
    .map((entry) => `tests/e2e/${entry.name}`)
    .sort();
  for (const file of files) {
    assert.ok(command.includes(file), `${file} is not in the ordered e2e suite`);
  }
  /* The page law runs before the slower render contract, so a broken route is
     named before the document render obscures it. */
  assert.ok(command.indexOf('tests/e2e/pages-law.test.ts') < command.indexOf('tests/e2e/render.test.ts'),
    'the law runs before the render contract');
});
