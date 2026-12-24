import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Surface } from '../../packages/ui/src/components/Surface/Surface.tsx';

const html = (node: ReactNode) => renderToStaticMarkup(node);
const surface = (role: 'panel' | 'well' | 'plate' | 'none', ...children: ReactNode[]) =>
  createElement(Surface, { surface: role }, ...children);

test('surface: the kit guard allows two painted surfaces and passes none through', () => {
  const card = html(surface('panel', surface('none', surface('plate', 'artifact'))));
  assert.match(card, /surface-panel/);
  assert.match(card, /surface-plate/);
  const row = html(surface('well', surface('plate', 'row')));
  assert.match(row, /surface-well/);
});

test('surface: the kit guard throws on a nested painted surface', () => {
  assert.throws(
    () => html(surface('panel', surface('well', surface('plate', 'artifact')))),
    /at most 2 painted surfaces/,
  );
  assert.throws(
    () => html(surface('panel', surface('panel', 'card'))),
    /forbids panel inside panel/,
  );
  assert.throws(
    () => html(surface('well', surface('well', 'card'))),
    /forbids well inside well/,
  );
});
