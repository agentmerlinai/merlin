/* The L2 layout contract is the bridge from the page frame to a compiler or a
   json-render catalog. A layout that has no component, a slot that has no
   consumer, or a span beyond the page grid would let the next layer invent a
   second geometry. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { LAYOUTS, LAYOUT_KEYS } from '../../packages/ui/layouts.ts';
import { DEFAULT_LAYOUT } from '../../packages/theme/layout.ts';

type LayoutSpec = {
  slots: readonly string[];
  slotLayers?: Record<string, string>;
  layer?: string;
  columns?: number | readonly number[] | Record<string, number>;
  slotSpans?: Record<string, string>;
  stackBelow?: string;
  measure?: number | string;
  span?: string;
  spacing?: string;
  clearance?: string;
  inset?: string;
  wide?: boolean;
  role: string;
};
const SPECS = LAYOUTS as Record<string, LayoutSpec>;

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');

test('layouts: every archetype has a component and an export', () => {
  const index = read('packages/ui/src/index.ts');
  for (const name of LAYOUT_KEYS) {
    assert.ok(existsSync(path.join(ROOT, `packages/ui/src/layouts/${name}.tsx`)), `${name}: missing component`);
    assert.match(read(`packages/ui/src/layouts/${name}.tsx`), new RegExp(`export function ${name}\\b`), `${name}: no export`);
    assert.match(index, /layouts\/index/, 'the layout barrel is exported');
  }
  assert.match(read('packages/ui/src/layouts/index.ts'), /export \* from '\.\/PageFrame'/);
});

test('layouts: a stack rung is a declared breakpoint key', () => {
  for (const [name, layout] of Object.entries(SPECS)) {
    if (!layout.stackBelow) continue;
    assert.ok(Object.hasOwn(DEFAULT_LAYOUT.breakpoints, layout.stackBelow), `${name}: unknown rung ${layout.stackBelow}`);
  }
});

test('layouts: slot geometry is named by layout roles, not fixed numbers', () => {
  for (const [name, layout] of Object.entries(SPECS)) {
    if (typeof layout.columns === 'number' || layout.columns && typeof layout.columns === 'object' && !Array.isArray(layout.columns)) {
      assert.fail(`${name}: numeric column geometry belongs to the layout axis`);
    }
    if (typeof layout.measure === 'number') assert.fail(`${name}: numeric measure belongs to the measure axis`);
    if (layout.slotSpans) {
      for (const [slot, role] of Object.entries(layout.slotSpans)) {
        assert.match(role, /^[a-z][a-z0-9-]*$/, `${name}.${slot}: role name expected`);
      }
    }
  }
});

test('layouts: a container declares one spacing model', () => {
  for (const name of ['PageFrame', 'DocumentFrame', 'PageHeader', 'Hero', 'Section', 'Stack', 'Cluster', 'Grid', 'Split']) {
    assert.ok(['gap', 'collapse'].includes(SPECS[name].spacing ?? ''), `${name}: invalid spacing model`);
  }
  assert.equal(LAYOUTS.Stack.spacing, 'collapse', 'Stack is the block-flow primitive');
  assert.equal(SPECS.PageHeader.clearance, 'frame', 'the frame owns the header clearance');
});

test('layouts: headers fill the band and reading caps are opt-in', () => {
  assert.equal('slotSpans' in LAYOUTS.Section, false, 'the section header fills the band');
  assert.equal('slotSpans' in LAYOUTS.PageHeader, false, 'the page header fills the band');
  assert.equal('Measure' in LAYOUTS, false, 'the fixed reading-column layout stays removed');
  assert.equal(LAYOUTS.DocumentFrame.slots.includes('toc'), false, 'the dead toc slot stays removed');
  const css = read('packages/ui/src/styles/layouts.css');
  const measure = read('packages/theme/measure.css');
  assert.match(css, /\.page-section__header \{[^}]*grid-column: 1 \/ -1/);
  assert.match(css, /\.page-header__content \{[^}]*grid-column: 1 \/ -1/);
  assert.doesNotMatch(css, /--layout-span-content/, 'headers carry no fixed column span');
  assert.doesNotMatch(css, /data-measure-align/, 'the center-only alignment scaffold stays removed');
  assert.doesNotMatch(css, /\.page-section__body > \[data-measure="reading"\]/,
    'the reading measure does not depend on DOM depth');
  assert.doesNotMatch(css, /max-inline-size: var\(--layout-measure-max\)/);
  assert.match(measure, /\[data-measure="reading"\][^}]*min\(100%, var\(--measure-reading\)\)/);
});

test('layouts: no archetype owns a character measure', () => {
  for (const name of LAYOUT_KEYS) {
    const source = read(`packages/ui/src/layouts/${name}.tsx`) + read('packages/ui/src/styles/layouts.css');
    assert.doesNotMatch(source, /\b\d+(?:\.\d+)?ch\b/, `${name}: a character measure leaked into the layout`);
  }
});
