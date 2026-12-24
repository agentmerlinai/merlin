/* The grid is generated from the layout axis, not hand-authored. These gates
   check the contract a page reads: one class, a column count from data, spans
   that grow with it, and one collapse rung. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEFAULT_LAYOUT, LAYOUT_ROLE_KEYS, layoutCss, layoutVars, resolveLayout, roleSpans } from '../../packages/theme/layout.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const sheet = readFileSync(join(ROOT, 'packages/theme/layout.css'), 'utf8');

test('grid: layout.css matches the layout axis', () => {
  assert.equal(sheet, layoutCss());
});

test('grid: the utility declares one column contract', () => {
  assert.match(sheet, /\.grid \{[^}]*display: grid;/);
  assert.match(sheet, /grid-template-columns: repeat\(var\(--grid-columns\), minmax\(0, 1fr\)\)/);
  assert.match(sheet, /column-gap: var\(--grid-gap\)/);
  assert.match(sheet, /row-gap: var\(--grid-row-gap, var\(--grid-gap\)\)/);
  const five = layoutCss(resolveLayout({ columns: 5, responsive: { md: { columns: 5 }, lg: { columns: 5 } } }));
  assert.match(five, /\.grid-span-5 \{ grid-column: span 5; \}/);
  assert.doesNotMatch(five, /grid-span-6/);
});

test('grid: a custom column count regrows the span classes', () => {
  const eight = layoutCss(resolveLayout({ columns: 8, responsive: { md: { columns: 8 }, lg: { columns: 8 } } }));
  assert.equal([...eight.matchAll(/\.grid-span-(\d+) \{/g)].length, 8);
  assert.match(eight, /var\(--grid-columns\)/);
});

test('grid: the stack rung is a breakpoint key, not a length', () => {
  const css = layoutCss(resolveLayout({ stackBelow: 'lg' }));
  assert.match(css, new RegExp(`@media \\(max-width: ${DEFAULT_LAYOUT.breakpoints.lg}\\)`));
  assert.match(css, /\.grid > \* \{ grid-column: 1 \/ -1; \}/);
  assert.throws(() => resolveLayout({ stackBelow: 'huge' }), /unknown breakpoint/);
});

test('grid: gutters and gap are tokens', () => {
  const vars = layoutVars(resolveLayout({ columns: 6, gridGap: 'var(--space-gap-lg)' }));
  assert.equal(vars['--grid-columns'], '6');
  assert.equal(vars['--grid-gap'], 'var(--space-gap-lg)');
  assert.equal(vars['--layout-gutter'], DEFAULT_LAYOUT.gutter);
  assert.match(sheet, /width: min\(100% - var\(--layout-gutter-compact\), var\(--layout-max\)\)/);
});

test('grid: the layout axis owns placement, not a text measure', () => {
  assert.equal('--layout-measure-max' in layoutVars(resolveLayout()), false);
  assert.throws(() => resolveLayout({ measureMax: '40rem' } as never), /layout: unknown key "measureMax"/);
  for (const role of ['measure-prose', 'content', 'content-narrow']) {
    assert.equal(LAYOUT_ROLE_KEYS.includes(role), false, `${role}: text width belongs to the measure axis`);
  }
});

test('grid: a stack rung places children on the local row without a numeric reset', () => {
  const css = layoutCss(resolveLayout({ stackBelow: 'lg' }));
  assert.match(css, new RegExp(`@media \\(max-width: ${DEFAULT_LAYOUT.breakpoints.lg}\\)`));
  assert.match(css, /\.grid--stack-lg > \* \{ grid-column: 1 \/ -1; \}/);
  assert.doesNotMatch(css, /--layout-span-[a-z-]+: var\(--grid-columns\)/);
});

test('grid: breakpoint units are comparable and invalid media lengths fail', () => {
  const layout = resolveLayout({
    columns: 4,
    breakpoints: { md: '50rem', lg: '900px' },
    responsive: { md: { columns: 8 }, lg: { columns: 16 } },
  });
  const css = layoutCss(layout);
  assert.ok(css.indexOf('@media (min-width: 50rem)') < css.indexOf('@media (min-width: 900px)'));
  for (const value of ['20vw', 'calc(1px + 2px)', '-1px', '0']) {
    assert.throws(() => resolveLayout({ breakpoints: { md: value } }), /expected a non-negative/);
  }
});

test('grid: the generated sheet stays in the components layer', () => {
  const layer = sheet.match(/@layer tokens\.components \{/g) ?? [];
  assert.equal(layer.length, 1, 'one layer block');
  assert.ok(sheet.trimEnd().endsWith('}'), 'the layer block closes');
});


test('grid: roles resolve to valid spans for every column count', () => {
  const layout = resolveLayout();
  for (const columns of [4, 6, 8, 12]) {
    const spans = roleSpans(layout, columns);
    for (const role of LAYOUT_ROLE_KEYS) {
      const span = spans[role];
      assert.ok(Number.isInteger(span) && span >= 1 && span <= columns, `${role}@${columns}: ${span}`);
    }
    const pairs = [
      ['document-aside', 'document-main'],
      ['hero-copy', 'hero-visual'],
      ['story-visual', 'story-steps'],
      ['bench-controls', 'bench-specimen'],
    ] as const;
    for (const [left, right] of pairs) {
      assert.equal((spans[left] ?? 0) + (spans[right] ?? 0), columns, `${left}+${right}@${columns}`);
    }
  }
});

test('grid: generated roles carry one semantic selector per role', () => {
  const css = layoutCss(resolveLayout({ columns: 8 }));
  for (const role of LAYOUT_ROLE_KEYS) {
    assert.match(css, new RegExp(`\\[data-layout-span="${role}"\\]`));
    assert.match(css, new RegExp(`--layout-span-${role}: \\d+;`));
  }
  assert.match(css, /grid-stack-|\.grid--stack-/);
});

test('grid: the default floor ships a mobile-first ladder', () => {
  assert.equal(DEFAULT_LAYOUT.columns, 4);
  assert.equal(DEFAULT_LAYOUT.responsive['md']?.columns, 8);
  assert.equal(DEFAULT_LAYOUT.responsive['lg']?.columns, 12);
  const css = layoutCss();
  assert.match(css, /@media \(min-width: 720px\) \{[\s\S]*--grid-columns: 8;/);
  assert.match(css, /@media \(min-width: 860px\) \{[\s\S]*--grid-columns: 12;/);
});

test('grid: responsive rungs cannot reduce columns', () => {
  assert.throws(
    () => resolveLayout({ columns: 12, responsive: { lg: { columns: 8 } } }),
    /below the earlier 12-column rung/,
  );
  assert.doesNotThrow(() => resolveLayout({ columns: 4, responsive: { lg: { columns: 8 } } }));
});
