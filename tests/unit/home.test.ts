import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSurface, type RouteRef } from '../../packages/surface/compile.ts';
import { routes } from '../../apps/web/routes.ts';
import { home } from '../../apps/web/src/pages/home/home.surface.ts';
import { DIAGRAMS } from '../../apps/web/src/diagrams/generated/registry.ts';
import { HOME_ISLAND_NAMES } from '../../apps/web/src/pages/home/islands/names.ts';
import { HOME_LOADERS } from '../../apps/web/src/pages/home/islands/loaders.ts';

/* The homepage's own gate. The surface must compile against the real route
   manifest and diagram catalog, and it composes its examples through islands. */

const REAL: RouteRef[] = routes.map((route) => ({ id: route.id, path: route.path, kind: route.kind }));

test('home: the surface compiles against the route manifest', () => {
  const source = compileSurface(home, { routes: REAL, diagramIds: Object.keys(DIAGRAMS) });
  assert.equal(source.root, 'page');
});

test('home: every Mount names a registered island with a loader', () => {
  const mounts = Object.values(home.source.elements).filter((element) => element.type === 'Mount');
  assert.ok(mounts.length > 0, 'the home mounts at least one island');
  for (const element of mounts) {
    const island = (element.props as { island: string }).island;
    assert.ok((HOME_ISLAND_NAMES as readonly string[]).includes(island), `"${island}" is not a registered name`);
    assert.ok(island in HOME_LOADERS, `"${island}" has no client loader`);
  }
});

test('home: the surface itself ships no code block', () => {
  const types = Object.values(home.source.elements).map((element) => element.type);
  assert.ok(!types.includes('CodeBlock'), 'the surface carries no code block; the examples mount their own markup');
});

test('home: the live section mounts the story island', () => {
  const elements = Object.values(home.source.elements);
  assert.ok(elements.some((element) => element.type === 'Section' && element.props.id === 'live'), 'the live section exists');
  assert.ok(elements.some((element) => element.type === 'Mount' && element.props.island === 'live-story'), 'the live section mounts its island');
});
