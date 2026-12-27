/* Nested authoring: `defineNestedSurface` accepts an inline tree and must
   flatten to exactly the flat `SurfaceSource` the compiler already consumes.
   The flatten is the contract: ids, types, props, and slot/child relations
   survive verbatim, so artifacts cannot change. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { defineNestedSurface } from '../../packages/surface/source.ts';
import { compileSurface } from '../../packages/surface/compile.ts';

const nested = defineNestedSurface({
  id: 'nested-test',
  primaryAction: '/route/',
  frame: 'document',
  root: {
    id: 'page',
    type: 'PageFrame',
    props: {},
    children: [
      {
        id: 'top',
        type: 'PageHeader',
        props: { id: 'top', level: 1, title: 'Nested surface' },
        children: [
          {
            id: 'top-cta',
            type: 'CTAGroup',
            props: { primary: { label: 'Go', href: '/route/' } },
            children: [],
          },
        ],
      },
      {
        id: 'band',
        type: 'Section',
        props: { id: 'band' },
        slots: {
          header: [{ id: 'band-title', type: 'Header', props: { level: 2, title: 'Band' } }],
        },
        children: [
          { id: 'band-body', type: 'Prose', props: { blocks: [{ kind: 'p', runs: ['text'] }] } },
        ],
      },
    ],
  },
});

test('defineNestedSurface flattens to the equivalent hand-written flat source', () => {
  assert.deepStrictEqual(nested.source, {
    root: 'page',
    elements: {
      page: { type: 'PageFrame', props: {}, children: ['top', 'band'] },
      top: { type: 'PageHeader', props: { id: 'top', level: 1, title: 'Nested surface' }, children: ['top-cta'] },
      'top-cta': { type: 'CTAGroup', props: { primary: { label: 'Go', href: '/route/' } }, children: [] },
      band: { type: 'Section', props: { id: 'band' }, children: ['band-body'], slots: { header: ['band-title'] } },
      'band-title': { type: 'Header', props: { level: 2, title: 'Band' } },
      'band-body': { type: 'Prose', props: { blocks: [{ kind: 'p', runs: ['text'] }] } },
    },
  });
});

test('defineNestedSurface keeps definition shape and omits absent frame', () => {
  assert.equal(nested.id, 'nested-test');
  assert.equal(nested.primaryAction, '/route/');
  assert.equal(nested.frame, 'document');
  assert.equal(nested.source.root, 'page');

  const bare = defineNestedSurface({
    id: 'nested-bare',
    primaryAction: '/route/',
    root: { id: 'page', type: 'PageFrame', props: {}, children: [] },
  });
  assert.equal('frame' in bare, false);

  /* A document surface takes its reading order from the shell, so the action
     is optional and must not flatten to an `undefined` key. */
  const shellOwned = defineNestedSurface({
    id: 'nested-shell-owned',
    frame: 'document',
    root: { id: 'page', type: 'PageFrame', props: {}, children: [] },
  });
  assert.equal('primaryAction' in shellOwned, false);
});

test('defineNestedSurface rejects duplicate ids with a clear error', () => {
  assert.throws(
    () =>
      defineNestedSurface({
        id: 'nested-dup',
        primaryAction: '/route/',
        root: {
          id: 'page',
          type: 'PageFrame',
          props: {},
          children: [
            { id: 'a', type: 'Badge', props: { label: 'one' }, children: [] },
            { id: 'a', type: 'Badge', props: { label: 'two' }, children: [] },
          ],
        },
      }),
    /duplicate element id "a"/,
  );
});

test('flattened nested surface passes the compiler and the page law', () => {
  const compiled = compileSurface(nested, {
    routes: [
      { id: 'nested-test', path: '/route/', kind: 'surface-overview' },
      { id: 'runtime', path: '/runtime/', kind: 'runtime-overview' },
    ],
    diagramIds: [],
  });
  assert.equal(compiled.root, 'page');
  const headings = Object.values(compiled.elements).filter((element) => {
    if (element.type === 'Header') return element.props.level === 1;
    if (element.type === 'PageHeader') return (element.props.level ?? 1) === 1;
    return false;
  });
  assert.equal(headings.length, 1);
});
