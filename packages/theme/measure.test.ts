import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_MEASURE, MEASURE_KEYS, measureVars, resolveMeasure } from './measure.ts';
import { computeTheme } from './tokens.ts';

const ROOT = join(import.meta.dirname, '..', '..');

function uiSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return uiSources(path);
    return /\.tsx?$/.test(entry.name) ? [readFileSync(path, 'utf8')] : [];
  });
}

test('measure: the reading role defaults to none and emits one token', () => {
  assert.deepEqual(MEASURE_KEYS, ['reading']);
  assert.deepEqual(Object.keys(resolveMeasure()), ['reading']);
  const vars = measureVars(resolveMeasure());
  assert.equal(DEFAULT_MEASURE.reading, 'none');
  assert.equal(vars['--measure-reading'], 'none');
});

test('measure: a reading override validates', () => {
  assert.equal(resolveMeasure({ reading: '62ch' }).reading, '62ch');
  assert.equal(resolveMeasure({ reading: 'none' }).reading, 'none');
  for (const value of ['auto', '20vw', '0ch', '1px; } body { display: none']) {
    assert.throws(() => resolveMeasure({ reading: value }), /measure\.reading/);
  }
  for (const role of ['prose', 'lede', 'heading', 'display', 'title', 'subhead', 'narrow']) {
    assert.throws(() => resolveMeasure({ [role]: '60ch' } as never), /measure: unknown role/);
  }
});

test('measure: the generated utility reads the shared token in the components layer', () => {
  const css = readFileSync(join(ROOT, 'packages/theme/measure.css'), 'utf8');
  assert.equal((css.match(/@layer tokens\.components \{/g) ?? []).length, 1);
  assert.match(css, /\[data-measure="reading"\][^}]*min\(100%, var\(--measure-reading\)\)/);
  for (const role of MEASURE_KEYS) {
    assert.match(css, new RegExp(`\\[data-measure="${role}"\\]`), `${role}: selector is present`);
  }
});

test('measure: a brand can tune the reading cap and the semantic sheet reads it', () => {
  const theme = computeTheme({ measure: { reading: '61ch' } });
  assert.equal(theme.measure.reading, '61ch');
  assert.equal(theme.measureSemantic['--measure-reading'], '61ch');
  const css = computeTheme().measureSemantic;
  assert.equal(css['--measure-reading'], DEFAULT_MEASURE.reading);
});

/* A literal role with no engine token resolves to nothing; a declared token
   with no consumer is dead. Both sides come from source, so adding a role or a
   component part cannot drift silently. */
test('measure: every UI data-measure literal is a declared role and every role has a consumer', () => {
  const source = uiSources(join(ROOT, 'packages/ui/src')).join('\n');
  assert.doesNotMatch(source, /data-measure=\{/, 'data-measure must be a literal role');
  const literals = [
    ...[...source.matchAll(/data-measure="([^"]+)"/g)].map((match) => match[1]),
    ...[...source.matchAll(/['"]data-measure['"]\s*:\s*['"]([^'"]+)['"]/g)].map((match) => match[1]),
  ];
  assert.ok(literals.length > 0, 'the UI names at least one measure role');
  assert.deepEqual([...new Set(literals)].sort(), [...MEASURE_KEYS].sort());
});
