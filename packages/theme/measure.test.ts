import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_MEASURE, MEASURE_KEYS, measureCss, measureVars, resolveMeasure } from './measure.ts';
import { computeTheme } from './tokens.ts';
import { getThemePack } from './packs/index.ts';
import { resolvePackConfig } from './pack.ts';

const ROOT = join(import.meta.dirname, '..', '..');

test('measure: roles default to none and emit one token per role', () => {
  assert.deepEqual(Object.keys(resolveMeasure()).sort(), [...MEASURE_KEYS].sort());
  const vars = measureVars(resolveMeasure());
  for (const role of MEASURE_KEYS) {
    assert.equal(DEFAULT_MEASURE[role as keyof typeof DEFAULT_MEASURE], 'none');
    assert.equal(vars[`--measure-${role}`], 'none');
  }
});

test('measure: a role override validates and a null leaf resets to none', () => {
  assert.equal(resolveMeasure({ prose: '62ch' }).prose, '62ch');
  assert.equal(resolveMeasure({ prose: 'none' }).prose, 'none');
  const reset = resolveMeasure({ prose: null });
  assert.equal(reset.prose, DEFAULT_MEASURE.prose);
  for (const value of ['auto', '20vw', '0ch', '1px; } body { display: none']) {
    assert.throws(() => resolveMeasure({ prose: value }), /measure\.prose/);
  }
  assert.throws(() => resolveMeasure({ body: '60ch' } as never), /measure: unknown role "body"/);
});

test('measure: the generated utility reads the opt-in token in the components layer', () => {
  const css = readFileSync(join(ROOT, 'packages/theme/measure.css'), 'utf8');
  assert.equal(css, measureCss());
  assert.equal((css.match(/@layer tokens\.components \{/g) ?? []).length, 1);
  assert.match(css, /\[data-measure="prose"\][^}]*min\(100%, var\(--measure-prose\)\)/);
  for (const role of MEASURE_KEYS) {
    assert.match(css, new RegExp(`\\[data-measure="${role}"\\]`), `${role}: selector is present`);
  }
});

test('measure: a pack can opt into one role and the semantic sheet reads it', () => {
  const config = resolvePackConfig(getThemePack('merlin'), {
    measure: { prose: '61ch' },
  }).config;
  const theme = computeTheme(config);
  assert.equal(theme.measure.prose, '61ch');
  assert.equal(theme.measureSemantic['--measure-prose'], '61ch');
  const css = computeTheme().measureSemantic;
  assert.equal(css['--measure-prose'], DEFAULT_MEASURE.prose);
});
