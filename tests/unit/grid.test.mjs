/* The grid is generated from the layout axis, not hand-authored. These gates
   check the contract a page reads: one class, a column count from data, spans
   that grow with it, and one collapse rung. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEFAULT_LAYOUT, layoutCss, layoutVars, resolveLayout } from '../../packages/theme/layout.js';

const ROOT = resolve(import.meta.dirname, '../..');
const sheet = readFileSync(join(ROOT, 'packages/theme/layout.css'), 'utf8');

test('grid: layout.css matches the layout axis', () => {
  assert.equal(sheet, layoutCss());
});

test('grid: the utility declares one column contract', () => {
  assert.match(sheet, /\.grid \{[^}]*display: grid;/);
  assert.match(sheet, /grid-template-columns: repeat\(var\(--grid-columns\), minmax\(0, 1fr\)\)/);
  assert.match(sheet, /gap: var\(--grid-gap\)/);
  assert.match(layoutCss(resolveLayout({ columns: 5 })), /\.grid-span-5 \{ grid-column: span 5; \}/);
  assert.doesNotMatch(layoutCss(resolveLayout({ columns: 5 })), /grid-span-6/);
});

test('grid: a custom column count regrows the span classes', () => {
  const eight = layoutCss(resolveLayout({ columns: 8 }));
  assert.equal([...eight.matchAll(/\.grid-span-(\d+) \{/g)].length, 8);
  assert.match(eight, /var\(--grid-columns\)/);
});

test('grid: the stack rung is a breakpoint key, not a length', () => {
  const css = layoutCss(resolveLayout({ stackBelow: 'lg' }));
  assert.match(css, new RegExp(`@media \\(max-width: ${DEFAULT_LAYOUT.breakpoints.lg}\\)`));
  assert.match(css, /\.grid > \* \{ grid-column: 1 \/ -1; \}/);
  assert.throws(() => resolveLayout({ stackBelow: 'xxl' }), /unknown breakpoint/);
});

test('grid: gutters and gap are tokens', () => {
  const vars = layoutVars(resolveLayout({ columns: 6, gridGap: 'var(--space-gap-lg)' }));
  assert.equal(vars['--grid-columns'], '6');
  assert.equal(vars['--grid-gap'], 'var(--space-gap-lg)');
  assert.equal(vars['--layout-gutter'], DEFAULT_LAYOUT.gutter);
  assert.match(sheet, /width: min\(100% - var\(--layout-gutter-compact\), var\(--layout-max\)\)/);
});

test('grid: breakpoint units are comparable and invalid media lengths fail', () => {
  const layout = resolveLayout({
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
