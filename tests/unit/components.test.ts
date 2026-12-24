import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseRules } from '../support/css-source.ts';
import type { KitManifest } from '../../packages/ui/contract.ts';

/* The kit is one source. A page may compose a component, but it may
   not open a second table implementation or a second card recipe. These gates
   fail on the file that breaks the rule, so the duplicate is easy to find.
   Text-ink class is not here: `tests/unit/ink-roles.test.ts` holds one rule
   for the kit and the pages together. */
const ROOT = path.resolve(import.meta.dirname, '../..');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(file);
    return /\.(tsx|ts|css)$/.test(entry.name) ? [file] : [];
  });
}

const appFiles = walk(path.join(ROOT, 'apps/web/src'));
const uiFiles = walk(path.join(ROOT, 'packages/ui/src'));

test('components: one table implementation', () => {
  for (const file of appFiles.filter((file) => file.endsWith('.tsx'))) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /<table\b/, `${path.relative(ROOT, file)} renders its own table`);
    assert.doesNotMatch(source, /role="table"/, `${path.relative(ROOT, file)} hand-writes a table role`);
  }
  for (const file of appFiles.filter((file) => file.endsWith('.css'))) {
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /border-collapse/,
      `${path.relative(ROOT, file)} owns a table layout`
    );
  }
  assert.ok(
    uiFiles.some((file) => file.endsWith('/Table/Table.tsx')),
    'the shared table exists'
  );
});

test('components: the public kit exports the shared surfaces', () => {
  const index = readFileSync(path.join(ROOT, 'packages/ui/src/index.ts'), 'utf8');
  for (const name of ['Table', 'Card', 'DefinitionList', 'Disclosure', 'NumberedList', 'ArtScene', 'Illustration']) {
    assert.match(index, new RegExp(`components/${name}/${name}`), `missing ${name} export`);
  }
});

/* Three forks were removed: a page button recipe, a second chip recipe, and a
   swatch that shared the chip's name. Pinning the retired names keeps the fork
   from growing back under a new coat of paint. */
test('components: the retired forks stay retired', () => {
  const retired: Array<[RegExp, string]> = [
    [/\bclassName="btn\b|'btn btn-/, 'a page-local button class'],
    [/\bstory-chip\b/, 'a second chip recipe'],
    [/\bds-chip\b(?!-)/, 'a swatch named as a chip'],
    [/\barch-check-toggle\b|\barch-check-mark\b/, 'a page-local disclosure control'],
  ];
  for (const file of appFiles) {
    const source = readFileSync(file, 'utf8');
    for (const [pattern, label] of retired) {
      assert.doesNotMatch(source, pattern, `${path.relative(ROOT, file)}: ${label}`);
    }
  }
});

/* Page CSS scope lives in the lint gate (`merlin/page-scope`): a page may not
   reopen a retired recipe or style a disclosure control. */

/* An icon takes its size from the scale. A literal here survives a density
   change and a kit change, so the glyph alone ignores the page's one number. */
test('components: icon sizes come from the scale', () => {
  const literalSize = /width: *[0-9.]+px|height: *[0-9.]+px/;
  for (const file of appFiles.filter((name) => name.endsWith('.css'))) {
    const source = readFileSync(file, 'utf8');
    source.split('\n').forEach((line, index) => {
      const selector = line.split('{')[0];
      if (!/(\.icon\b|svg)/.test(selector)) return;
      if (selector.trim().startsWith('.nav .icon-btn')) return;
      assert.doesNotMatch(line, literalSize,
        `${path.relative(ROOT, file)}:${index + 1} sizes an icon with a literal`);
    });
  }
});

/* The kit manifest is the component contract. A seam the theme never declares
   is a custom property that resolves to nothing; a private name in the theme
   contract is a leak. */
const MANIFEST = JSON.parse(readFileSync(path.join(ROOT, 'packages/ui/kit-manifest.json'), 'utf8')) as KitManifest;
const themeSource = ['semantic.css', 'layout.css', 'measure.css', 'layers.css', 'surfaces.css', 'properties.css']
  .map((file) => readFileSync(path.join(ROOT, 'packages/theme', file), 'utf8'))
  .join('\n');
const declaredIn = (source: string): Set<string> => new Set([...source.matchAll(/(--[\w-]+)\s*:/g)].map(([, name]) => name));
const THEME_DECLARED = declaredIn(themeSource);
const SHEET_DECLARED = new Set(uiFiles.filter((f) => f.endsWith('.css')).flatMap((file) =>
  [...declaredIn(readFileSync(file, 'utf8'))]));
/* A seam may be optional: `var(--card-pad, <default>)` is the contract, and the
   fallback is the default. A read without a fallback needs a declaration. */
const FALLBACK_READ = new Set(uiFiles.filter((f) => f.endsWith('.css')).flatMap((file) =>
  [...readFileSync(file, 'utf8').matchAll(/var\(\s*(--[\w-]+)\s*,/g)].map(([, name]) => name)));

test('components: every public seam is declared by the theme or the sheet', () => {
  const missing = [];
  for (const component of MANIFEST.components) {
    for (const seam of component.seams.public) {
      if (!THEME_DECLARED.has(seam) && !SHEET_DECLARED.has(seam) && !FALLBACK_READ.has(seam)) {
        missing.push(`${component.name}: ${seam}`);
      }
    }
  }
  assert.deepEqual(missing, [], `orphan seams:\n${missing.join('\n')}`);
});

test('components: a private seam is never part of the theme contract', () => {
  for (const component of MANIFEST.components) {
    for (const seam of component.seams.private) {
      assert.equal(THEME_DECLARED.has(seam), false, `${component.name}: ${seam} leaks into the theme`);
    }
  }
});

test('components: defaults and required props name declared props or variants', () => {
  for (const component of MANIFEST.components) {
    const known = new Set([...component.props.map((prop) => prop.name), ...Object.keys(component.variants ?? {})]);
    for (const key of Object.keys(component.defaults ?? {})) {
      assert.ok(known.has(key), `${component.name}: default for unknown prop "${key}"`);
    }
    for (const name of component.required ?? []) {
      assert.ok(component.props.some((prop) => prop.name === name), `${component.name}: required "${name}" is not a prop`);
    }
    for (const part of component.parts ?? []) {
      assert.match(part.name, /^[A-Z]\w*$/, `${component.name}: "${part.name}" is not a component name`);
    }
  }
});

/* Per-file type law lives in the lint gate (`tools/stylelint-merlin`): a rule
   names the line, runs in the editor, and is canary-tested. These tests keep
   the cross-sheet invariants a single sheet cannot answer. */
const declarationsOf = (body: string): Map<string, string> => new Map(body.split(';')
  .map((part) => part.trim())
  .filter(Boolean)
  .map((part) => {
    const at = part.indexOf(':');
    return [part.slice(0, at).trim(), part.slice(at + 1).trim()];
  }));

/* ── Focus ownership ───────────────────────────────────────────────────────
   One ring, one place. The kit's global sheet paints it, a control inherits
   it, and a sheet that removes it must paint a replacement on the same shape.
   This is the gate against a component quietly opting out of keyboard focus. */
const UI_SHEETS = uiFiles.filter((file) => file.endsWith('.css'));

test('components: the global sheet owns the focus ring', () => {
  const source = readFileSync(path.join(ROOT, 'packages/ui/src/styles/global.css'), 'utf8');
  const ring = parseRules(source).find((rule) => rule.selector.endsWith(':focus-visible'));
  assert.ok(ring, 'the global sheet carries the :focus-visible rule');
  const decls = declarationsOf(ring.body);
  assert.equal(decls.get('outline'), 'var(--focus-ring-width) solid var(--focus-ring)',
    'the ring reads the width and colour tokens');
  assert.equal(decls.get('outline-offset'), 'var(--focus-ring-offset)',
    'the offset is a token, not a page measure');
});

test('components: a sheet never removes the ring without a replacement', () => {
  for (const file of UI_SHEETS) {
    const where = path.relative(ROOT, file);
    const rules = parseRules(readFileSync(file, 'utf8'));
    for (const rule of rules) {
      const outline = declarationsOf(rule.body).get('outline');
      if (!outline || !/^none\b/.test(outline)) continue;
      /* The replacement paints the ring on the same selector or on the shape
         that selector draws (a pseudo-element chip). */
      const base = rule.selector.split(':')[0];
      const replaced = rules.some((other) => other !== rule
        && other.selector.startsWith(base)
        && /var\(--focus-ring\)/.test(other.body));
      assert.ok(replaced, `${where} ${rule.selector}: outline:none has no ring replacement`);
    }
  }
});
