/* A `var(--x)` that no one paints resolves to `initial` and fails silently:
   no error, no warning, just a missing value on a shipped page. This gate
   collects every custom property read by the shipped sheets and proves each
   name has an emitter.

   An emitter is one of three, and each is a real paint source:
   - the theme engine's resolved layers, the contract every page reads;
   - the sheets themselves: a local `--x:` declaration, or a JS/TS caller that
     sets the name (inline style object or `setProperty`). This is how a
     component publishes its override seam;
   - a `var(--x, fallback)` read: the browser never needs `x` to paint.

   Whatever remains is reported with `file:line` so a rename shows the reader
   the site that will go blank. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { computeTheme } from '../../packages/theme/tokens.js';

const ROOT = resolve(import.meta.dirname, '../..');
/* Generated sheets are the engine's output, not a consumer to audit. */
const GENERATED = new Set(['semantic.css', 'properties.css', 'icon-kits.css', 'layout.css']);
/* Read side: the sheets and the markup that names a property. */
const AUDITED = [
  ['packages/ui/src', ['.css']],
  ['packages/theme', ['.css']],
  ['apps/web/src', ['.css', '.tsx']],
];
/* Write side also covers the islands and controllers that set a property from
   JS, which are neither a sheet nor a component. */
const SOURCE = /\.(?:m?[jt]sx?|css)$/;

function walk(dir, keep, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || GENERATED.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, keep, out);
    else if (keep(path)) out.push(path);
  }
  return out;
}

const relative = (path) => path.slice(ROOT.length + 1);

function auditedFiles() {
  return AUDITED.flatMap(([dir, exts]) =>
    walk(join(ROOT, dir), (path) => exts.some((ext) => path.endsWith(ext)), []));
}

function sourceFiles() {
  return AUDITED.flatMap(([dir]) =>
    walk(join(ROOT, dir), (path) => SOURCE.test(path), []));
}

/* Names the engine paints, from the layers a page can resolve. */
function engineNames() {
  const theme = computeTheme();
  return new Set([theme.primitives, theme.semanticLight, theme.spacingSemantic,
    theme.componentSemantic, theme.layoutSemantic].flatMap((layer) => Object.keys(layer)));
}

/* A declaration is any `--x:` in CSS, or any quoted name in JS/TS: the two
   ways a sheet or an island publishes a property. */
function declaredNames(files) {
  const names = new Set();
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const [, name] of source.matchAll(/(--[a-z0-9-]+)\s*:/g)) names.add(name);
    for (const [, name] of source.matchAll(/['"](--[a-z0-9-]+)['"]/g)) names.add(name);
  }
  return names;
}

/* `var(--x)` and `var(--x, fallback)`; a name inside a template literal ends
   before the interpolation, so only a closed reference counts. */
function readNames(files) {
  const reads = new Map();
  const fallbacks = new Set();
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n');
    for (const [index, line] of lines.entries()) {
      for (const [, name, close] of line.matchAll(/var\(\s*(--[a-z0-9-]+)\s*([,)])/g)) {
        if (!reads.has(name)) reads.set(name, `${relative(file)}:${index + 1}`);
        if (close === ',') fallbacks.add(name);
      }
    }
  }
  return { reads, fallbacks };
}

/* Page-level names no component owns: the art unit, the two reader
   multipliers, and the grid rungs. A page reads them directly, so they stay in
   the engine's layers rather than a local declaration a page could shadow.
   The pin below proves the engine still paints them, so the exception cannot
   hide a dropped token. */
const PAGE_LEVEL = [
  '--page-u',
  '--density',
  '--type-density',
  '--grid-columns',
  '--grid-gap',
];
const isPageLevel = (name) => PAGE_LEVEL.includes(name)
  || name.startsWith('--layout-')
  || name.startsWith('--breakpoint-');
/* A component's private channel: written and read inside its own rule. */
const isPrivate = (name) => name.startsWith('--_');

test('token refs: every var() is painted by the theme, its own source, or a fallback', () => {
  const files = auditedFiles();
  assert.ok(files.length > 50, `the audit covers the shipped sheets (${files.length} files)`);
  const emitted = engineNames();
  const declared = declaredNames(sourceFiles());
  const { reads, fallbacks } = readNames(files);
  assert.ok(reads.size > 100, `the audit sees the token surface (${reads.size} names)`);
  const dangling = [...reads]
    .filter(([name]) => !emitted.has(name) && !declared.has(name) && !fallbacks.has(name)
      && !isPrivate(name) && !isPageLevel(name))
    .map(([name, at]) => `${at} reads ${name}`)
    .sort();
  assert.deepEqual(dangling, [], 'a var() with no emitter paints initial');
});

test('token refs: the page-level names stay in the engine layers', () => {
  const emitted = engineNames();
  for (const name of PAGE_LEVEL) assert.ok(emitted.has(name), `${name} must be engine-emitted`);
  const { reads } = readNames(auditedFiles());
  for (const name of [...reads.keys()].filter(isPageLevel)) {
    assert.ok(emitted.has(name), `${name} is a page-level token, not a local length`);
  }
});

test('token refs: a private seam is written where it is read', () => {
  const { reads } = readNames(auditedFiles());
  const declared = declaredNames(sourceFiles());
  const orphan = [...reads.keys()].filter((name) => isPrivate(name) && !declared.has(name));
  assert.deepEqual(orphan, [], 'a private seam without a writer paints initial');
});

/* The other direction. The gate above proves a read has a writer; this one
   proves a component token has a reader. A token no sheet reads is a seam a
   pack can retune with no effect — exactly how a control lost its leading. */
const COMPONENT_TOKEN = /^--(?:control|input|field|badge|code|agent|card|table|disclosure|definition|rail|numbered|focus-ring|font-metrics)-/;
/* A composite emitted for completeness, with the reason it is unread. An
   entry that gains a reader, or disappears, fails the second assertion, so the
   exception can never rot. */
const UNREAD_BY_DESIGN = new Map([
  ['--font-metrics-body', 'prose sets body size on a page; no component owns a body block'],
]);

test('token refs: every component token has a reader', () => {
  const emitted = engineNames();
  const { reads } = readNames(auditedFiles());
  const dead = [...emitted]
    .filter((name) => COMPONENT_TOKEN.test(name) && !reads.has(name) && !UNREAD_BY_DESIGN.has(name))
    .sort();
  assert.deepEqual(dead, [], 'a component token no sheet reads is a dead seam');

  const stale = [...UNREAD_BY_DESIGN.keys()]
    .filter((name) => !emitted.has(name) || reads.has(name))
    .sort();
  assert.deepEqual(stale, [], 'a token that is gone or read must lose its exception');
});
