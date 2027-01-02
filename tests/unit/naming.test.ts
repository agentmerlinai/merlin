import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCUMENTS, HOME, type DocumentNode } from '../../apps/web/src/docs/plan.ts';
import { runtimeRouting } from '../../apps/web/src/pages/runtime-routing/runtime-routing.surface.ts';

const BANNED = /\boxford\b|\bwire[-_]?gap\b/i;
const SRC_DIR = fileURLToPath(new URL('../../apps/web/src', import.meta.url));

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? sourceFiles(join(dir, entry.name))
      : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []);

const docStrings = (doc: DocumentNode): string[] => [
  doc.label, doc.title, doc.description, ...(doc.children ?? []).flatMap(docStrings),
];

test('apps/web/src source files contain no retired Oxford or wire-gap names', () => {
  const hits = sourceFiles(SRC_DIR).filter((file) => BANNED.test(readFileSync(file, 'utf8')));
  assert.deepEqual(hits, []);
});

test('document and home labels, titles, and descriptions exclude retired names', () => {
  const strings = [...docStrings({ ...HOME, label: '' }), ...DOCUMENTS.flatMap(docStrings)];
  for (const text of strings) assert.doesNotMatch(text, BANNED);
});

test('runtime-routing H1 includes its document label', () => {
  const node = DOCUMENTS.flatMap(function flatten(d): DocumentNode[] {
    return [d, ...(d.children ?? []).flatMap(flatten)];
  }).find((d) => d.id === 'runtime-routing');
  const header = runtimeRouting.source.elements['top'];
  assert.equal(header?.type, 'PageHeader');
  if (node && header?.type === 'PageHeader') assert.ok(header.props.title.includes(node.label));
});
