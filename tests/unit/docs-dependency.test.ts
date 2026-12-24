/* The dependency direction is a design rule, not a convention: a page that
   reads a registry can drift from the model, and a model that reads the app
   cannot be reused. These gates make the direction executable. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) return walk(file);
    return /\.(ts|tsx)$/.test(entry.name) ? [file] : [];
  });
}

const PAGES: string[] = walk(join(ROOT, 'apps/web/src/pages/design-system'))
  .filter((file) => !file.includes('/showcases/'));

test('docs pages: no value import from a theme registry', () => {
  const offenders: string[] = [];
  for (const file of PAGES) {
    readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
      if (!line.includes("from '@merlin/theme")) return;
      if (line.trim().startsWith('import type')) return;
      if (line.includes('llms.txt?raw')) return;
      offenders.push(`${file.replace(ROOT + '/', '')}:${index + 1} ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, [], `pages must read @merlin/provider-merlin:\n${offenders.join('\n')}`);
});

test('docs pages: no direct kit manifest import', () => {
  const offenders = PAGES.filter((file) => readFileSync(file, 'utf8').includes('@merlin/ui/kit-manifest'));
  assert.deepEqual(offenders.map((file) => file.replace(ROOT + '/', '')), [],
    'read the generated model instead of the raw manifest');
});

const IMPORT_FROM_APP = /(?:\bfrom\s+|\bimport\()['"][^'"]*apps\/web/;
test('docs model: no import from the web app', () => {
  const files: string[] = walk(join(ROOT, 'packages/provider-merlin'));
  const offenders = files.filter((file) => IMPORT_FROM_APP.test(readFileSync(file, 'utf8')));
  assert.deepEqual(offenders.map((file) => file.replace(ROOT + '/', '')), [],
    'the model must stay portable');
});
