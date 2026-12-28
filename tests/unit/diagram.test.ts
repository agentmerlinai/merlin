import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DIAGRAMS } from '../../apps/web/src/diagrams/generated/registry.ts';
import { MODEL } from '../../apps/web/src/docs/model.ts';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DIAGRAM_ROLES, DIAGRAM_ROLE_IDS, DIAGRAM_SHAPES, DIAGRAM_SHAPE_IDS } from '../../packages/ui/diagram-contract.ts';
import type { DiagramSpec } from '../../packages/ui/diagram-contract.ts';
import { DIAGRAM } from '../../packages/theme/diagram.ts';
import { RAIL_MIN, RAIL_MIN_EM } from '../../packages/theme/layout.ts';
import { diagramFocus } from '../../packages/ui/src/internal/diagram-focus.ts';
import type { DiagramGeometry } from '../../packages/ui/diagram-contract.ts';
import {
  buildDiagramArtifacts,
  checkDiagramArtifacts,
  diagramOutputPaths,
  layoutDiagram,
  layoutDrawing,
  specProblems,
} from '../../packages/ui/diagram.ts';

const ROOT = resolve(import.meta.dirname, '../..');

/* A route is read by index; the shape is asserted before the numbers. */
const pointAt = (points: [number, number][], index: number): [number, number] => points.at(index) ?? [0, 0];

const dockSide = (
  point: [number, number],
  node: { x: number; y: number; width: number; height: number },
): 'left' | 'right' | 'top' | 'bottom' => {
  const distances = [
    ['left', Math.abs(point[0] - node.x)],
    ['right', Math.abs(point[0] - (node.x + node.width))],
    ['top', Math.abs(point[1] - node.y)],
    ['bottom', Math.abs(point[1] - (node.y + node.height))],
  ] as const;
  return distances.reduce((best, entry) => (entry[1] < best[1] ? entry : best))[0];
};

const assertOppositeDocks = (
  geometry: Awaited<ReturnType<typeof layoutDiagram>>,
  nodeId: string,
  incomingFrom: string,
  outgoingTo: string,
  label: string,
): void => {
  const node = geometry.nodes.find((entry) => entry.id === nodeId);
  const incoming = geometry.edges.find((entry) => entry.from === incomingFrom && entry.to === nodeId);
  const outgoing = geometry.edges.find((entry) => entry.from === nodeId && entry.to === outgoingTo);
  assert.ok(node && incoming && outgoing, `${label}: ${nodeId} edges exist`);
  const incomingPoint = incoming.points.at(-1);
  const outgoingPoint = outgoing.points[0];
  assert.ok(incomingPoint && outgoingPoint, `${label}: ${nodeId} docks exist`);
  assert.notEqual(
    dockSide(incomingPoint, node),
    dockSide(outgoingPoint, node),
    `${label}: ${nodeId} exits through its incoming side`,
  );
};

/* A segment crosses a box when their projections overlap on both axes. */
const crosses = (a: [number, number], b: [number, number], box: { x: number; y: number; width: number; height: number }): boolean => {
  const [x1, y1] = a;
  const [x2, y2] = b;
  return Math.min(x1, x2) < box.x + box.width && Math.max(x1, x2) > box.x
    && Math.min(y1, y2) < box.y + box.height && Math.max(y1, y2) > box.y;
};

const touches = (
  a: [number, number],
  b: [number, number],
  box: { x: number; y: number; width: number; height: number },
): boolean => {
  const [x1, y1] = a;
  const [x2, y2] = b;
  return Math.min(x1, x2) <= box.x + box.width && Math.max(x1, x2) >= box.x
    && Math.min(y1, y2) <= box.y + box.height && Math.max(y1, y2) >= box.y;
};

const crossesChrome = (
  a: [number, number],
  b: [number, number],
  group: { x: number; y: number; width: number; height: number; title?: string; meta?: string },
): boolean => {
  if (group.title !== undefined && touches(a, b, {
    x: group.x, y: group.y + 0.01, width: group.width, height: DIAGRAM.group.label - 0.01,
  })) return true;
  if (group.meta !== undefined && touches(a, b, {
    x: group.x, y: group.y + group.height - DIAGRAM.group.band, width: group.width, height: DIAGRAM.group.band - 0.01,
  })) return true;
  return false;
};

const targetZone = (points: [number, number][]) => {
  const endpoint = points.at(-1);
  const neighbour = points.at(-2);
  assert.ok(endpoint && neighbour, 'every route has a terminal segment');
  const half = (DIAGRAM.connector.marker + DIAGRAM.connector.clearance) / 2;
  const length = DIAGRAM.connector.marker + DIAGRAM.connector.clearance;
  if (endpoint[1] === neighbour[1]) {
    const dir = Math.sign(endpoint[0] - neighbour[0]);
    const back = endpoint[0] - dir * length;
    return {
      x: Math.min(endpoint[0], back),
      y: endpoint[1] - half,
      width: Math.abs(endpoint[0] - back),
      height: 2 * half,
    };
  }
  const dir = Math.sign(endpoint[1] - neighbour[1]);
  const back = endpoint[1] - dir * length;
  return {
    x: endpoint[0] - half,
    y: Math.min(endpoint[1], back),
    width: 2 * half,
    height: Math.abs(endpoint[1] - back),
  };
};

const sharedSegmentLength = (
  a: [number, number], b: [number, number], c: [number, number], d: [number, number],
): number => {
  const vertical = a[0] === b[0] && c[0] === d[0] && a[0] === c[0];
  const horizontal = a[1] === b[1] && c[1] === d[1] && a[1] === c[1];
  if (!vertical && !horizontal) return 0;
  const axis = vertical ? 1 : 0;
  const low = Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], d[axis]));
  const high = Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], d[axis]));
  return Math.max(0, high - low);
};

const fixture: DiagramSpec = {
  id: 'fixture',
  kind: 'architecture',
  alt: 'Host ports reach a kernel and then a provider.',
  groups: [{ id: 'kernel', title: '@merlin/test', meta: 'shared band', size: 'sm' }],
  nodes: [
    { id: 'host', title: 'Host ports', meta: 'secrets · storage' },
    { id: 'catalog', parent: 'kernel', title: 'ModelCatalog', meta: 'identity' },
    { id: 'provider', parent: 'kernel', title: 'Provider', meta: 'auth' },
    { id: 'outside', title: 'Provider APIs', items: ['Hosted', 'Local'] },
  ],
  edges: [
    { from: 'host', to: 'kernel' },
    { from: 'kernel', to: 'outside' },
  ],
};

test('diagram: a spec lays out deterministically', async () => {
  const first = await layoutDiagram(fixture);
  const second = await layoutDiagram(fixture);
  assert.deepEqual(first, second);
  assert.ok(first.bounds.width > 0 && first.bounds.height > 0);
});

test('diagram: abstract presentation is a bounded style scale', () => {
  assert.ok(DIAGRAM.presentation.abstract.scale > 0 && DIAGRAM.presentation.abstract.scale < 1,
    'abstract presentation shrinks the drawing without replacing its geometry');
});

test('diagram: geometry reads the declared lattice', async () => {
  const geometry = await layoutDiagram(fixture);
  const rungs = Object.values(DIAGRAM.node);
  for (const node of geometry.nodes) {
    assert.ok(rungs.some((rung) => node.width === rung.width && node.height === rung.height),
      `${node.id}: node box is not a declared lattice rung`);
    assert.ok(node.x >= DIAGRAM.root.pad && node.y >= DIAGRAM.root.pad,
      `${node.id}: node ignores the root pad`);
  }
  const occupied = Math.min(...geometry.nodes.map((node) => node.x), ...geometry.groups.map((group) => group.x));
  assert.equal(occupied, DIAGRAM.root.pad, 'the drawing starts on the root pad');
  for (const group of geometry.groups) {
    assert.ok(group.x >= DIAGRAM.root.pad && group.y >= DIAGRAM.root.pad, `${group.id}: group ignores the root pad`);
    assert.ok(group.width <= geometry.bounds.width && group.height <= geometry.bounds.height, `${group.id}: group escapes bounds`);
  }
});

test('diagram: every node and group sits inside the bounds', async () => {
  const geometry = await layoutDiagram(fixture);
  for (const box of [...geometry.nodes, ...geometry.groups]) {
    assert.ok(box.x >= 0 && box.y >= 0, `${box.id}: negative origin`);
    assert.ok(box.x + box.width <= geometry.bounds.width + 0.01, `${box.id}: escapes the width`);
    assert.ok(box.y + box.height <= geometry.bounds.height + 0.01, `${box.id}: escapes the height`);
  }
  assert.equal(geometry.nodes.length, fixture.nodes.length);
  assert.equal(geometry.groups.length, (fixture.groups ?? []).length);
});

test('diagram: a rung belongs to the layer, so peers share one width', async () => {
  const geometry = await layoutDiagram(fixture);
  const size = (id: string): string | undefined => geometry.nodes.find((node) => node.id === id)?.size;
  assert.equal(size('host'), 'md');
  assert.equal(size('outside'), 'md');
  assert.equal(size('catalog'), 'sm');
  assert.equal(size('provider'), 'sm');
});

test('diagram: the nearest layer rung wins', async () => {
  const geometry = await layoutDiagram({
    id: 'rungs',
    kind: 'architecture',
    size: 'lg',
    alt: 'A tight group sits inside a wide drawing.',
    groups: [{ id: 'tight', title: 'Tight', size: 'sm' }],
    nodes: [
      { id: 'outer', title: 'Outer' },
      { id: 'inner', parent: 'tight', title: 'Inner' },
    ],
    edges: [{ from: 'outer', to: 'tight' }],
  });
  const size = (id: string): string | undefined => geometry.nodes.find((node) => node.id === id)?.size;
  assert.equal(size('outer'), 'lg');
  assert.equal(size('inner'), 'sm');
});

test('diagram: a node cannot pick its own rung', () => {
  assert.match(
    specProblems({ ...fixture, nodes: [{ id: 'a', title: 'A', size: 'lg' }], groups: [], edges: [] }).join('\n'),
    /size is a layer property/,
  );
});

test('diagram: routes are orthogonal point lists and the structure names every relation', async () => {
  const geometry = await layoutDiagram(fixture);
  for (const edge of geometry.edges) {
    assert.ok(edge.points.length >= 2, `${edge.id}: no route`);
    assert.deepEqual(edge.points[0].length, 2);
  }
  const text = geometry.text.structure.join('\n');
  for (const node of fixture.nodes) assert.match(text, new RegExp(node.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  for (const edge of fixture.edges) assert.ok(text.includes('→'), `${edge.from}: relation is missing`);
});

test('diagram: a stop label sits under its node and names the stop', async () => {
  const geometry = await layoutDiagram({
    id: 'stops',
    kind: 'flow',
    alt: 'A flow with one stop.',
    nodes: [
      { id: 'apply', title: 'Apply', meta: 'patch' },
      { id: 'review', title: 'Review', meta: 'human gate', stop: 'approval stops here' },
    ],
    edges: [{ from: 'apply', to: 'review' }],
  });
  assert.equal(geometry.stops.length, 1);
  const [stop] = geometry.stops;
  assert.ok(stop, 'the stop is laid out');
  const node = geometry.nodes.find((entry) => entry.id === 'review');
  assert.ok(node, 'the review node is laid out');
  assert.equal(stop.of, 'review');
  assert.equal(stop.text, 'approval stops here');
  assert.ok(stop.y >= node.y + node.height, 'the caption sits below the node');
  assert.ok(stop.x >= 0 && stop.x + stop.width <= geometry.bounds.width + 0.01);
  assert.ok(stop.y + stop.height <= geometry.bounds.height + 0.01, 'the bounds hold the caption');
  const end = stop.points.at(-1);
  assert.ok(end, 'the stop route has an end');
  assert.ok(end[1] < stop.y, 'the marker ends above the caption');
  assert.match(geometry.text.structure.join('\n'), /approval stops here/);
});

test('diagram: a caption a wire would cross is not painted', async () => {
  const geometry = await layoutDiagram({
    id: 'column-stops',
    kind: 'flow',
    direction: 'DOWN',
    alt: 'A column with a stop in the middle and one at the end.',
    nodes: [
      { id: 'a', title: 'A' },
      { id: 'b', title: 'B', stop: 'middle stops here' },
      { id: 'c', title: 'C', stop: 'end stops here' },
    ],
    edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }],
  });
  /* The chain leaves B through the same edge the caption sits under, so the
     caption is not painted; C has no outgoing wire. */
  assert.deepEqual(geometry.stops.map((stop) => stop.of), ['c']);
  assert.match(geometry.text.structure.join('\n'), /middle stops here/);
});

test('diagram: the validator rejects duplicates, broken parents, and boundary edges', () => {
  assert.match(specProblems({ ...fixture, nodes: [fixture.nodes[0], fixture.nodes[0]], edges: [] }).join('\n'), /used twice/);
  assert.match(
    specProblems({ ...fixture, nodes: [{ id: 'a', parent: 'missing', title: 'A' }], groups: [], edges: [] }).join('\n'),
    /not a group/,
  );
  assert.match(specProblems({ ...fixture, edges: [{ from: 'catalog', to: 'outside' }] }).join('\n'), /cross a group boundary/);
  assert.match(specProblems({ ...fixture, groups: [{ id: 'empty', title: 'Empty' }], nodes: [{ id: 'a', title: 'A' }], edges: [] }).join('\n'), /no children/);
  assert.match(specProblems({ ...fixture, nodes: [null], edges: [] }).join('\n'), /not an object/);
  assert.match(
    specProblems({ ...fixture, nodes: [{ id: 'a', title: 'A', stop: '' }], groups: [], edges: [] }).join('\n'),
    /stop must be text/,
  );
  assert.match(
    specProblems({ ...fixture, nodes: [{ id: 'a', title: 'A', stop: 'x'.repeat(25) }], groups: [], edges: [] }).join('\n'),
    /longer than 24/,
  );
  assert.match(
    specProblems({
      ...fixture,
      groups: [{ id: 'kernel', title: 'Kernel' }],
      nodes: [{ id: 'a', parent: 'kernel', title: 'A', stop: 'stops here' }],
      edges: [],
    }).join('\n'),
    /top-level/,
  );
});

test('diagram: the validator rejects card labels that do not fit', () => {
  const cardSpec = (node: Record<string, unknown>) => ({
    id: 'card-fit', kind: 'flow', alt: 'A card fit probe.', nodes: [node], edges: [],
  });
  assert.deepEqual(specProblems(cardSpec({ id: 'a', title: 'Intent', meta: 'human · behavior' })), []);
  assert.match(
    specProblems(cardSpec({ id: 'a', title: 'A title that is far too long for a card' })).join('\n'),
    /title measures/,
  );
  assert.match(
    specProblems(cardSpec({ id: 'a', title: 'Intent', meta: 'a meta line that is far too long for a card' })).join('\n'),
    /meta measures/,
  );
  assert.match(
    specProblems(cardSpec({ id: 'a', title: 'Intent', items: ['an item that is far too long for a card'] })).join('\n'),
    /item .* measures/,
  );
  assert.match(
    specProblems(cardSpec({ id: 'a', title: 'Intent', meta: 'human · behavior', items: ['comment'] })).join('\n'),
    /content measures .* tall/,
  );
});

/* Two sibling bands, one handoff. The route and reading tests share it: the
   same topology must hold in both orientations. */
const twoBands: DiagramSpec = {
  id: 'handoff',
  kind: 'flow',
  direction: 'DOWN',
  alt: 'A first band hands work to a second band below it.',
  groups: [
    { id: 'top', title: 'Top band', direction: 'RIGHT' },
    { id: 'bottom', title: 'Bottom band', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'a', parent: 'top', title: 'A' },
    { id: 'b', parent: 'top', title: 'B' },
    { id: 'c', parent: 'bottom', title: 'C' },
    { id: 'd', parent: 'bottom', title: 'D' },
  ],
  edges: [
    { from: 'a', to: 'b' },
    { from: 'c', to: 'd' },
    { id: 'handoff', from: 'b', to: 'c' },
  ],
};

test('diagram: a handoff crosses one band boundary without touching tiles or chrome', async () => {
  const spec: DiagramSpec = twoBands;
  assert.deepEqual(specProblems(spec), []);
  const geometry = await layoutDiagram(spec);
  const [top, bottom] = geometry.groups;
  assert.ok(top && bottom);
  assert.ok(bottom.y >= top.y + top.height || bottom.x >= top.x + top.width, 'the bands do not overlap');
  const node = (id: string) => geometry.nodes.find((entry) => entry.id === id);
  const b = node('b');
  const c = node('c');
  const edge = geometry.edges.find((entry) => entry.id === 'handoff');
  assert.ok(b && c && edge);
  for (let index = 1; index < edge.points.length; index += 1) {
    const previous = pointAt(edge.points, index - 1);
    const next = pointAt(edge.points, index);
    assert.ok(previous[0] === next[0] || previous[1] === next[1], 'the route is orthogonal');
    for (const tile of geometry.nodes) {
      if (tile.id === 'b' || tile.id === 'c') continue;
      assert.equal(crosses(previous, next, tile), false, `the route crosses tile ${tile.id}`);
    }
    for (const band of geometry.groups) {
      assert.equal(crossesChrome(previous, next, band), false, `the route crosses ${band.id} chrome`);
    }
  }
  assert.match(geometry.text.structure.join('\n'), /B → C/);
});

test('diagram: readings are distinct, ordered, and share one content model', async () => {
  const drawing = await layoutDrawing(twoBands);
  const { readings } = drawing;
  assert.ok(readings.length >= 3, 'every distinct structural fit class is kept');
  for (let index = 1; index < readings.length; index += 1) {
    assert.ok(readings[index - 1].bounds.width < readings[index].bounds.width, 'readings widen');
  }
  const narrow = readings[0];
  const authored = readings.find((geometry) => geometry.groups.every((group) => group.direction === 'RIGHT'));
  assert.ok(authored, 'the authored reading survives');
  assert.ok(narrow.bounds.width < authored.bounds.width, 'the narrow reading is narrower than the authored one');
  assert.ok(narrow.bounds.height > authored.bounds.height, 'it pays for the width with height');
  /* The rows turn down and the bands keep their stack, so the reading order is
     the same one column. */
  assert.equal(narrow.direction, 'DOWN');
  assert.deepEqual(narrow.groups.map((group) => group.direction), ['DOWN', 'DOWN']);
  const [top, bottom] = narrow.groups;
  assert.ok(top && bottom);
  assert.ok(bottom.y >= top.y + top.height || bottom.x >= top.x + top.width, 'the bands keep their separation');
  const edge = narrow.edges.find((entry) => entry.id === 'handoff');
  assert.ok(edge, 'the handoff survives the reading');
  for (const geometry of readings) {
    assert.deepEqual(geometry.text, readings[0].text);
    assert.deepEqual(geometry.nodes.map((node) => node.id), readings[0].nodes.map((node) => node.id));
    assert.deepEqual(geometry.groups.map((group) => group.id), readings[0].groups.map((group) => group.id));
    assert.deepEqual(geometry.edges.map((item) => item.id), readings[0].edges.map((item) => item.id));
  }
});

test('diagram: a stacked handoff leaves downstream and crosses the band gap', async () => {
  const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs/process-split.ts')).href)) as { default: DiagramSpec };
  const geometry = await layoutDiagram(loaded.default);
  const design = geometry.groups.find((group) => group.id === 'design');
  const execution = geometry.groups.find((group) => group.id === 'execution');
  const align = geometry.nodes.find((node) => node.id === 'align');
  const setup = geometry.nodes.find((node) => node.id === 'setup');
  const edge = geometry.edges.find((entry) => entry.id === 'handoff');
  assert.ok(design && execution && align && setup && edge);
  const start = edge.points[0];
  const end = edge.points.at(-1);
  assert.ok(start && end);
  assert.equal(dockSide(start, align), 'right', 'the handoff leaves the design band on its downstream side');
  assert.equal(dockSide(end, setup), 'left', 'the handoff enters the execution band on its upstream side');
  assert.ok(
    edge.points.some(([, y]) => y > design.y + design.height && y < execution.y),
    'the tie crosses through the gap between the bands, not over a tile row',
  );
});

test('diagram: a side-by-side pair routes the handoff between bands', async () => {
  const spec: DiagramSpec = {
    ...twoBands,
    id: 'side-by-side',
    direction: 'RIGHT',
    groups: [
      { id: 'top', title: 'Left band', direction: 'DOWN' },
      { id: 'bottom', title: 'Right band', direction: 'DOWN' },
    ],
  };
  assert.deepEqual(specProblems(spec), []);
  const geometry = await layoutDiagram(spec);
  const [left, right] = geometry.groups;
  assert.ok(left && right);
  assert.ok(right.x >= left.x + left.width || right.y >= left.y + left.height, 'the bands do not overlap');
  const edge = geometry.edges.find((entry) => entry.id === 'handoff');
  assert.ok(edge);
  for (let index = 1; index < edge.points.length; index += 1) {
    const previous = pointAt(edge.points, index - 1);
    const next = pointAt(edge.points, index);
    assert.ok(previous[0] === next[0] || previous[1] === next[1], 'the route is orthogonal');
    for (const band of geometry.groups) {
      assert.equal(crossesChrome(previous, next, band), false, `the route crosses ${band.id} chrome`);
    }
  }
});

test('diagram: a narrow authored drawing may keep a wider perpendicular reading', async () => {
  const column: DiagramSpec = {
    id: 'column',
    kind: 'flow',
    direction: 'DOWN',
    alt: 'Three stages in one column.',
    nodes: [
      { id: 'a', title: 'A' },
      { id: 'b', title: 'B' },
      { id: 'c', title: 'C' },
    ],
    edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }],
  };
  const drawing = await layoutDrawing(column);
  const narrow = drawing.readings[0];
  const wide = drawing.readings.filter((reading) => reading.direction === 'RIGHT').at(-1);
  assert.ok(narrow && wide);
  assert.equal(narrow.direction, 'DOWN', 'the narrowest reading keeps the authored column');
  assert.ok(narrow.bounds.width < wide.bounds.width, 'a perpendicular reading runs wider');
  assert.ok(narrow.bounds.height > wide.bounds.height);
});

test('diagram: a long linear flow folds into a wrapped landscape reading', async () => {
  const spec = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs/doc-roles.ts')).href)) as { default: DiagramSpec };
  const drawing = await layoutDrawing(spec.default);
  assert.ok(drawing.readings.length >= 3, 'column, folded, and full-row readings remain distinct');
  const column = drawing.readings[0];
  const row = [...drawing.readings].reverse().find((reading) => reading.direction === 'RIGHT');
  const wrapped = drawing.readings.find((reading) => reading.direction === 'RIGHT' && reading.bounds.width > column!.bounds.width && reading.bounds.width < row!.bounds.width);
  assert.ok(column && wrapped && row);
  assert.equal(column.direction, 'DOWN');
  assert.equal(wrapped.direction, 'RIGHT');
  assert.equal(row.direction, 'RIGHT');
  assert.ok(wrapped.bounds.width < row.bounds.width, 'the folded reading is narrower than the full row');
  assert.ok(wrapped.bounds.height > row.bounds.height, 'the fold trades row height for width');
  assert.ok(wrapped.bounds.height < column.bounds.height, 'the fold is shorter than the column');
  assert.ok(new Set(wrapped.nodes.map((node) => node.y)).size >= 2, 'the chain folds into multiple rows');
  assert.ok(new Set(wrapped.nodes.map((node) => node.x)).size < wrapped.nodes.length, 'a row holds multiple cards');
  for (const edge of wrapped.edges) {
    for (let index = 1; index < edge.points.length; index += 1) {
      const previous = pointAt(edge.points, index - 1);
      const next = pointAt(edge.points, index);
      assert.ok(previous[0] === next[0] || previous[1] === next[1], `${edge.id}: the wrapped route is orthogonal`);
    }
  }
});

test('diagram: a linear band chain folds into a reachable landscape reading', async () => {
  const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs/batch-networking.ts')).href)) as { default: DiagramSpec };
  const drawing = await layoutDrawing(loaded.default);
  const narrow = drawing.readings[0];
  const folded = drawing.readings.find((reading) =>
    reading.direction === 'RIGHT'
    && reading.bounds.width > narrow.bounds.width
    && reading.bounds.width <= DIAGRAM.reading.fitWidthU);
  assert.ok(folded, 'the band chain folds into a reading a supported slot can paint');
  assert.ok(folded.bounds.height < narrow.bounds.height, 'the fold trades height for a wider landscape reading');
  assert.ok(folded.groups.every((group) => group.direction === 'DOWN'), 'bands stay narrow inside the fold');
  assert.ok(folded.edges.filter((edge) => edge.label !== undefined).every((edge) => edge.labelBox !== undefined), 'every folded label has a clear box');
  for (const reading of drawing.readings) {
    assert.deepEqual(reading.text, narrow.text);
    assert.deepEqual(reading.nodes.map((node) => [node.id, node.title, node.parent]), narrow.nodes.map((node) => [node.id, node.title, node.parent]));
    assert.deepEqual(reading.groups.map((group) => group.id), narrow.groups.map((group) => group.id));
    assert.deepEqual(reading.edges.map((edge) => [edge.id, edge.label]), narrow.edges.map((edge) => [edge.id, edge.label]));
  }
});

test('diagram: branched ungrouped flows keep wrapped readings and content', async () => {
  const spec: DiagramSpec = {
    id: 'branched-wrap', kind: 'flow', direction: 'DOWN', alt: 'A chain splits into two outcomes.',
    nodes: [
      { id: 'start', title: 'Start' }, { id: 'middle', title: 'Middle' }, { id: 'next', title: 'Next' },
      { id: 'check', title: 'Check', shape: 'diamond' },
      { id: 'allow', title: 'Allow' }, { id: 'deny', title: 'Deny' },
    ],
    edges: [
      { from: 'start', to: 'middle' }, { from: 'middle', to: 'next' }, { from: 'next', to: 'check', label: 'inspect' },
      { from: 'check', to: 'allow', label: 'yes' }, { from: 'check', to: 'deny', label: 'no' },
    ],
  };
  const drawing = await layoutDrawing(spec);
  const column = drawing.readings[0];
  const row = drawing.readings.at(-1);
  const wrapped = drawing.readings.find((item) => item.bounds.width > column!.bounds.width && item.bounds.width < row!.bounds.width);
  assert.ok(column && row && wrapped, 'a folded reading sits between column and row widths');
  assert.equal(row.direction, 'RIGHT', 'the widest reading runs left to right');
  assert.ok(column.bounds.width < wrapped.bounds.width && wrapped.bounds.width < row.bounds.width);
  for (const reading of drawing.readings) {
    assert.deepEqual(reading.nodes.map((node) => [node.id, node.title]), spec.nodes.map((node) => [node.id, node.title]));
    assert.deepEqual(reading.edges.map((edge) => edge.id), ['edge-0', 'edge-1', 'edge-2', 'edge-3', 'edge-4']);
  }
  for (const edge of wrapped.edges) for (let i = 1; i < edge.points.length; i += 1) {
    const [x1, y1] = pointAt(edge.points, i - 1); const [x2, y2] = pointAt(edge.points, i);
    assert.ok(x1 === x2 || y1 === y2, `${edge.id}: wrapped route is orthogonal`);
  }
});

/* Mirrors the compiler's foldability floor (ungrouped, ≥3 nodes): below it
   only column/row classes exist, so a wide ratio is geometry, not a gap. */
test('diagram: registry ungrouped thresholds stay within 2.5×', () => {
  for (const [id, entry] of Object.entries(DIAGRAMS)) {
    const readings = entry?.readings;
    if (!readings) continue;
    if (!readings.every((reading) => reading.groups.length === 0)) continue;
    if ((readings[0]?.nodes.length ?? 0) < 3) continue;
    for (let i = 1; i < readings.length; i += 1) {
      assert.ok(readings[i].bounds.width / readings[i - 1].bounds.width <= 2.5, `${id}: threshold ratio exceeds 2.5`);
    }
  }
});

test('diagram: one footprint keeps one reading and prefers authored', async () => {
  const one: DiagramSpec = {
    id: 'one',
    kind: 'flow',
    direction: 'DOWN',
    alt: 'One stage.',
    nodes: [{ id: 'a', title: 'A' }],
    edges: [],
  };
  const drawing = await layoutDrawing(one);
  assert.equal(drawing.readings.length, 1);
  assert.equal(drawing.readings[0].direction, 'DOWN');
});

test('diagram: the switch sheet states each drawing’s own readings', async () => {
  const { files } = await buildDiagramArtifacts({
    root: ROOT,
    specDir: 'apps/web/src/diagrams/specs',
    outDir: 'apps/web/src/diagrams/generated',
  });
  const css = files.get('apps/web/src/diagrams/generated/diagrams.css');
  assert.ok(css, 'the switch sheet is an artifact');
  assert.doesNotMatch(css, /data-diagram-orientation|data-diagram-flip|data-diagram-fit-max|zoom:/);
  const veto = css.slice(0, css.indexOf('@container '));
  const portrait = veto.slice(veto.indexOf('@media (orientation: portrait)'));
  assert.equal(veto.split('@media (orientation: portrait)').length - 1, 1, 'one portrait veto for every multi-reading drawing');
  assert.match(portrait, /\[data-diagram-figure\]\[data-diagram-multi\] \[data-component="Diagram"\]:not\(\[data-diagram-reading="0"\]\) \{ --art-frame-display: none; \}/);
  assert.match(portrait, /\[data-diagram-figure\]\[data-diagram-multi\] \[data-component="Diagram"\]\[data-diagram-reading="0"\] \{ --art-frame-display: initial; --diagram-column: 100%; --diagram-copy-inset: 0px; \}/);
  assert.ok(css.indexOf('@media (orientation: portrait)') < css.indexOf('@container '), 'the portrait veto precedes the slot switch');
  const blocks = css
    .split('@container ')
    .slice(1)
    .map((body) => `@container ${body}`);
  const slotBlocks = blocks.filter((body) => body.startsWith('@container diagram-slot '));
  const alignmentBlocks = blocks.filter((body) => body.includes('[data-diagram-inspector-note='));
  const inspectorBlocks = blocks.filter((body) => body.startsWith('@container diagram ') && body.includes('[data-has-inspector]') && !body.includes('[data-diagram-inspector-note='));
  let expectedSlotBlocks = 0;
  for (const name of readdirSync(join(ROOT, 'apps/web/src/diagrams/specs'))) {
    if (!name.endsWith('.ts')) continue;
    const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs', name)).href)) as { default: DiagramSpec };
    const spec = loaded.default;
    const drawing = await layoutDrawing(spec);
    const own = blocks.filter((body) => body.includes(`[data-diagram-figure="${spec.id}"]`));
    if (drawing.readings.length === 1) {
      const inspector = own.find((body) => body.startsWith('@container diagram '));
      assert.ok(inspector, `${spec.id}: one reading still carries the shared inspector rail`);
      assert.equal(own.length, 1, `${spec.id}: one reading needs no switch rules`);
      continue;
    }
    expectedSlotBlocks += drawing.readings.length - 1;
    const base = `${spec.id}`;
    assert.ok(css.includes(`[data-diagram-figure="${base}"] { --diagram-column: 100%; --diagram-copy-inset: 0px; }`), `${spec.id}: narrow reading uses the page column`);
    assert.ok(css.includes(`[data-diagram-figure="${base}"] [data-component="Diagram"]:not([data-diagram-reading="0"]) { --art-frame-display: none; }`), `${spec.id}: base hides wider readings`);
    for (let index = 1; index < drawing.readings.length; index += 1) {
      const geometry = drawing.readings[index];
      const threshold = Number((geometry.bounds.width / 16).toFixed(6));
      const block = slotBlocks.find((body) =>
        body.includes(`[data-diagram-figure="${spec.id}"]`) && body.includes(`@container diagram-slot (min-width: ${threshold}em)`));
      assert.ok(block, `${spec.id}: reading ${index} has its own slot threshold`);
      for (let other = 0; other < drawing.readings.length; other += 1) {
        const selector = `[data-diagram-figure="${spec.id}"] [data-component="Diagram"][data-diagram-reading="${other}"]`;
        if (other === index) assert.ok(block.includes(`${selector} { --art-frame-display: initial; }`), `${spec.id}: reading ${index} paints itself`);
        else assert.ok(block.includes(selector), `${spec.id}: reading ${index} hides reading ${other}`);
      }
      assert.ok(block.includes(`--diagram-column: min(100%, calc(${geometry.bounds.width} * var(--graphics-unit)))`), `${spec.id}: copy column follows the selected reading`);
    }
    const inspector = inspectorBlocks.find((body) => body.includes(`[data-diagram-figure="${spec.id}"][data-has-inspector]`));
    assert.ok(inspector, `${spec.id}: wide inspector layout is generated`);
    const widest = drawing.readings[drawing.readings.length - 1];
    const railReading = drawing.readings[Math.min(1, drawing.readings.length - 1)];
    const pair = Math.round(Math.max(Number((railReading.bounds.width / 16).toFixed(6)) + RAIL_MIN_EM, 2 * RAIL_MIN_EM) * 100) / 100;
    assert.ok(inspector.includes(`@container diagram (min-width: ${pair}em)`), `${spec.id}: the rail pair opens at rail reading geometry plus the rail token`);
    assert.match(inspector, /\[data-has-inspector\] \[data-diagram-body\] \{/);
    assert.ok(inspector.includes(`--diagram-drawing-measure: calc(${widest.bounds.width} * var(--graphics-unit));`), `${spec.id}: drawing track follows the widest geometry`);
    assert.ok(inspector.includes('--diagram-rail-cap: min(var(--measure-reading), var(--diagram-drawing-measure));'), `${spec.id}: rail max shares the reading cap and drawing measure`);
    assert.match(inspector, /grid-template-columns: minmax\(0, 2fr\) minmax\(var\(--layout-rail-min\), 1fr\);/);
    assert.match(inspector, /inline-size: min\(100%, calc\(var\(--diagram-drawing-measure\) \* 1\.5\), calc\(var\(--diagram-rail-cap\) \* 3\)\);/);
    assert.match(inspector, /margin-inline: auto;/);
    assert.doesNotMatch(inspector, /15\.25|RAIL_GAP|100% - var\(--layout-rail-min\)/);
    assert.match(inspector, /\[data-diagram-body\] > \[data-diagram-slot\] \{/);
    assert.match(inspector, /\[data-diagram-body\] > \[data-diagram-rail\] \{/);
    assert.match(inspector, /\[data-has-inspector\]:not\(\[data-inspector-align="bands"\]\) \[data-diagram-body\] > \[data-diagram-rail\] > \[data-diagram-inspector\] \{/);
    assert.doesNotMatch(inspector, /--diagram-fit-max|data-diagram-orientation|max-block-size|overflow-y/);
  }
  assert.equal(slotBlocks.length, expectedSlotBlocks, 'one slot block per reading beyond the narrowest');
  assert.equal(inspectorBlocks.length, readdirSync(join(ROOT, 'apps/web/src/diagrams/specs')).filter((name) => name.endsWith('.ts')).length, 'one inspector block per drawing');
  assert.ok(inspectorBlocks.every((body) => body.includes('[data-has-inspector]')), 'wide inspector layout is generated per drawing');
  assert.ok(alignmentBlocks.every((body) => body.includes('grid-template-rows') && body.includes('data-diagram-inspector-note')), 'alignment blocks keep notes on band rows');
  assert.ok(alignmentBlocks.every((body) => !body.includes('sticky') && !body.includes('--detail-offset')), 'band-aligned notes never stick');
  assert.ok(inspectorBlocks.every((body) => !body.includes('[data-inspector-align="bands"] [data-diagram-body]')), 'sticky rules exclude band alignment');
  assert.ok(inspectorBlocks.every((body) => !body.includes('--detail-offset')), 'flow inspectors start at the rail top');
  assert.ok(inspectorBlocks.every((body) => body.includes('var(--layout-rail-min)') && body.includes('var(--measure-reading)') && body.includes('var(--graphics-unit)')), 'generated inspector CSS reads the composition tokens');
  assert.equal(RAIL_MIN, `${RAIL_MIN_EM}em`);
  assert.ok(inspectorBlocks.every((body) => body.includes('inline-size: min(100%, calc(var(--diagram-drawing-measure) * 1.5), calc(var(--diagram-rail-cap) * 3))')), 'pair cap bounds drawing and rail');
});

test('diagram: inspector band alignment derives from stacked readings', async () => {
  const { files } = await buildDiagramArtifacts({
    root: ROOT,
    specDir: 'apps/web/src/diagrams/specs',
    outDir: 'apps/web/src/diagrams/generated',
  });
  const css = files.get('apps/web/src/diagrams/generated/diagrams.css') ?? '';
  const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs/process-split.ts')).href)) as { default: DiagramSpec };
  const drawing = await layoutDrawing(loaded.default);
  const portrait = drawing.readings[0];
  /* The first landscape alignment block belongs to the first stacked reading
     after the portrait one, in reading order. */
  const landscape = drawing.readings.slice(1).find((reading) => {
    const designBand = reading.groups.find((group) => group.id === 'design');
    const executionBand = reading.groups.find((group) => group.id === 'execution');
    return designBand !== undefined && executionBand !== undefined && executionBand.y >= designBand.y + designBand.height;
  });
  assert.ok(landscape, 'process-split: a stacked landscape reading exists');
  const band = (geometry: typeof portrait, id: string) => {
    const found = geometry.groups.find((group) => group.id === id);
    assert.ok(found, `process-split: band ${id} exists`);
    return found;
  };
  const design = band(landscape, 'design');
  const execution = band(landscape, 'execution');
  const portraitDesign = band(portrait, 'design');
  const portraitExecution = band(portrait, 'execution');
  const scope = '[data-diagram-figure="process-split"][data-has-inspector][data-inspector-align="bands"]';
  const alignBlock = (orientation: 'portrait' | 'landscape'): string => {
    const marker = `@media (orientation: ${orientation}) {`;
    let from = css.indexOf(marker);
    while (from >= 0) {
      let depth = 0;
      let started = false;
      let to = from;
      for (let index = from; index < css.length; index += 1) {
        if (css[index] === '{') {
          depth += 1;
          started = true;
        }
        if (css[index] === '}') depth -= 1;
        if (started && depth === 0) {
          to = index + 1;
          break;
        }
      }
      const chunk = css.slice(from, to);
      if (chunk.includes('[data-diagram-figure="process-split"][data-has-inspector][data-inspector-align="bands"]')) return chunk;
      from = css.indexOf(marker, to);
    }
    assert.fail(`process-split: ${orientation} alignment block exists`);
  };
  const wide = alignBlock('landscape');
  assert.match(wide, /@container diagram \(min-width: [0-9.]+em\)/, 'the wide alignment follows the stacked reading threshold');
  assert.ok(wide.includes(`${scope} [data-diagram-inspector] {`), 'alignment is opt-in by attribute');
  assert.ok(wide.includes(`padding-block-start: calc(${String(design.y)} * var(--graphics-unit));`), 'the first note starts on the first band top');
  assert.ok(wide.includes(`grid-template-rows: minmax(calc(${String(execution.y - design.y)} * var(--graphics-unit)), auto) auto;`), 'the row span is the band-top delta');
  assert.ok(wide.includes(`${scope} [data-diagram-inspector-note="design"] { grid-row: 1; }`), 'the first note owns row one');
  assert.ok(wide.includes(`${scope} [data-diagram-inspector-note="execution"] { grid-row: 2; }`), 'the second note owns row two');
  assert.doesNotMatch(wide, /[0-9]px/, 'band offsets are geometry scaled by the diagram unit, not pixels');
  const tall = alignBlock('portrait');
  assert.ok(tall.includes(`padding-block-start: calc(${String(portraitDesign.y)} * var(--graphics-unit));`), 'portrait aligns to the narrow reading bands');
  assert.ok(tall.includes(`grid-template-rows: minmax(calc(${String(portraitExecution.y - portraitDesign.y)} * var(--graphics-unit)), auto) auto;`), 'portrait rows follow the narrow reading');
});

test('diagram: every spec is registered in the generated drawing map', () => {
  const specs = readdirSync(join(ROOT, 'apps/web/src/diagrams/specs'))
    .filter((name) => name.endsWith('.ts'))
    .map((name) => name.slice(0, -'.ts'.length))
    .sort();
  for (const id of specs) assert.ok(DIAGRAMS[id], `${id}: not registered in diagrams/generated/registry.ts`);
  assert.deepEqual(Object.keys(DIAGRAMS).sort(), specs, 'the generated registry and the spec set disagree');
});

/* Slot laws as shipped artifacts: the narrowest compiled reading fits the
   smallest supported slot, and no reading is wider than any slot. */
test('diagram: every generated drawing fits the slot laws', () => {
  for (const [id, drawing] of Object.entries(DIAGRAMS)) {
    const widths = drawing.readings.map((reading) => reading.bounds.width);
    assert.ok(Math.min(...widths) <= DIAGRAM.reading.fitWidthU, `${id}: narrowest reading ${Math.min(...widths)}u exceeds fit width ${DIAGRAM.reading.fitWidthU}u`);
    for (const width of widths) {
      assert.ok(width <= DIAGRAM.reading.reachableWidthU, `${id}: reading ${width}u can never paint in any slot`);
    }
  }
});

test('diagram: a labelled forward edge reserves the layer gap', async () => {
  const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs/surface-gap.ts')).href)) as { default: DiagramSpec };
  const geometry = await layoutDiagram(loaded.default);
  const left = geometry.nodes.find((node) => node.id === 'agent');
  const right = geometry.nodes.find((node) => node.id === 'system');
  const label = geometry.edges[0]?.labelBox;
  assert.ok(left && right && label, 'the labelled edge lays out with a box');
  assert.ok(right.x - (left.x + left.width) >= label.width + 20, 'the gap holds the widest label and both node clearances');
});

test('diagram: a handoff needs sibling bands', () => {
  const spec = {
    ...fixture,
    groups: [{ id: 'kernel', title: 'Kernel' }, { id: 'inner', title: 'Inner', parent: 'kernel' }],
    nodes: [
      { id: 'host', title: 'Host ports' },
      { id: 'catalog', parent: 'kernel', title: 'Catalog' },
      { id: 'deep', parent: 'inner', title: 'Deep' },
    ],
    edges: [{ id: 'cross', from: 'catalog', to: 'deep' }],
  };
  assert.match(specProblems(spec).join('\n'), /siblings/);
});

test('diagram: an icon is a canonical name and a shape holds only a title', () => {
  const problems = (node: unknown): string => specProblems({ ...fixture, groups: [], edges: [], nodes: [node] }).join('\n');
  assert.match(problems({ id: 'a', title: 'A', icon: 'nope' }), /unknown icon/);
  assert.match(problems({ id: 'a', title: 'A', icon: 'icon-cube' }), /unknown icon/);
  assert.match(problems({ id: 'a', title: 'A', icon: 1 }), /icon must be text/);
  /* The glyph is decorative, so a contour may carry one beside its role label;
     the data lines stay card-only. */
  assert.doesNotMatch(problems({ id: 'a', title: 'A', icon: 'cube', shape: 'stadium' }), /holds only a title/);
  assert.match(problems({ id: 'a', title: 'A', meta: 'x', shape: 'stadium' }), /holds only a title/);
  /* One kind per notation role: a triangle has no standard meaning and a
     circle is an ellipse in a square box. */
  assert.match(problems({ id: 'a', title: 'A', shape: 'triangle' }), /unknown shape/);
  assert.match(problems({ id: 'a', title: 'A', shape: 'circle' }), /unknown shape/);
  assert.deepEqual(specProblems({ ...fixture, groups: [], edges: [], nodes: [{ id: 'a', title: 'A', icon: 'cube' }] }), []);
});

test('diagram: a shape names a notation role; the exit rule stays', () => {
  const scene = (node: Record<string, unknown>, legend?: unknown): string[] => specProblems({
    ...fixture,
    groups: [],
    legend,
    nodes: [
      { id: 'yes', title: 'Yes' },
      { id: 'no', title: 'No' },
      { id: 'ask', title: 'Ready?', shape: 'diamond', ...node },
    ],
    edges: [
      { from: 'ask', to: 'yes', label: 'yes' },
      { from: 'ask', to: 'no', label: 'no' },
    ],
  });
  assert.deepEqual(scene({}), []);
  assert.match(scene({ shape: 'triangle' }).join('\n'), /unknown shape/);
  assert.match(scene({}, [{ mark: 'shape', shape: 'diamond', label: 'Decision' }]).join('\n'), /unknown field "legend"/);
});

test('diagram: a role is closed and owns its channel and weight', () => {
  const node = (value: unknown): string => specProblems({
    ...fixture,
    groups: [],
    edges: [],
    nodes: [{ id: 'a', title: 'A', role: value }],
  }).join('\n');
  assert.match(node('primary'), /unknown role primary \(use neutral, control, human, agent, product, classifier\)/);
  assert.match(node('robot'), /unknown role robot/);
  assert.match(node(1), /unknown role 1/);
  assert.deepEqual(specProblems({ ...fixture, groups: [], edges: [], nodes: [{ id: 'a', title: 'A', role: 'human' }] }), []);
});

test('diagram: removed fields fail explicitly', () => {
  const spec = (extra: Record<string, unknown>): string => specProblems({
    ...fixture,
    ...extra,
  }).join('\n');
  assert.match(spec({ legend: [] }), /unknown field "legend"/);
  const node = (extra: Record<string, unknown>): string => specProblems({
    ...fixture,
    groups: [],
    edges: [],
    nodes: [{ id: 'a', title: 'A', ...extra }],
  }).join('\n');
  assert.match(node({ tone: 'primary' }), /unknown field "tone"/);
  assert.match(node({ brand: true }), /unknown field "brand"/);
  assert.match(node({ channel: 'dashed' }), /unknown field "channel"/);
  assert.match(node({ emphasis: 'quiet' }), /unknown field "emphasis"/);
});

test('diagram: an edge channel owns the relation carrier and the wavy meaning', async () => {
  const edgeSpec = (extra: Record<string, unknown>): string => specProblems({
    ...fixture,
    edges: [{ from: 'host', to: 'outside', ...extra }],
  }).join('\n');
  assert.match(edgeSpec({ channel: 'zigzag' }), /unknown channel/);
  assert.match(edgeSpec({ dashed: true }), /unknown field "dashed"/);
  assert.deepEqual(specProblems({
    ...fixture,
    edges: [{ from: 'host', to: 'outside', channel: 'wavy' }],
  }), []);
  const geometry = await layoutDiagram({
    ...fixture,
    edges: [{ from: 'host', to: 'outside', channel: 'wavy' }],
  });
  assert.equal(geometry.edges[0]?.channel, 'wavy');
  assert.deepEqual(geometry.text.legend, [
    { mark: 'edge', channel: 'wavy', label: 'Flexible transfer' },
  ]);
  assert.match(geometry.text.structure.join('\n'), /Host ports → Provider APIs — Flexible transfer/);
});

test('diagram: a role rejects shape combinations the notation cannot paint', () => {
  const scene = (shape: string, role: string): string => specProblems({
    ...fixture,
    groups: [],
    edges: [],
    nodes: [{ id: 'a', title: 'A', shape, role }],
  }).join('\n');
  assert.match(scene('diamond', 'agent'), /cannot be dashed/);
  assert.match(scene('stadium', 'agent'), /cannot be dashed/);
  assert.match(scene('diamond', 'classifier'), /cannot be dotted/);
  assert.match(scene('diamond', 'product'), /product needs a card/);
  assert.doesNotMatch(scene('diamond', 'human'), /cannot be dashed/);
  assert.deepEqual(specProblems({ ...fixture, groups: [], edges: [], nodes: [{ id: 'a', title: 'A', shape: 'stadium', role: 'human' }] }), []);
});

test('diagram: the derived key explains every role, shape, and dashed band', async () => {
  const spec: DiagramSpec = {
    id: 'key',
    kind: 'flow',
    alt: 'A human starts work that an agent finishes in a dashed lane.',
    groups: [{ id: 'auto', title: 'Agents', dashed: true }],
    nodes: [
      { id: 'code', title: 'Code', role: 'control' },
      { id: 'write', title: 'Write', role: 'human' },
      { id: 'decide', title: 'Ready?', shape: 'diamond', role: 'human' },
      { id: 'run', parent: 'auto', title: 'Run', role: 'agent' },
      { id: 'check', parent: 'auto', title: 'Check', role: 'agent' },
      { id: 'ship', title: 'Ship', role: 'product' },
    ],
    edges: [
      { from: 'write', to: 'decide' },
      { from: 'decide', to: 'ship', label: 'yes' },
      { from: 'decide', to: 'auto', label: 'no' },
      { from: 'run', to: 'check' },
    ],
  };
  const geometry = await layoutDiagram(spec);
  assert.deepEqual(geometry.text.legend?.map((entry) =>
    entry.mark === 'role' ? `role:${entry.role}` : entry.mark === 'shape' ? `shape:${entry.shape}` : entry.mark),
  ['role:control', 'role:human', 'role:agent', 'role:product', 'shape:diamond', 'band']);
  for (const entry of geometry.text.legend ?? []) {
    assert.ok(entry.label.length > 0, 'every key entry has a label');
    if (entry.mark === 'role') {
      const role = DIAGRAM_ROLES[entry.role];
      assert.equal(entry.label, role.label);
      assert.equal(entry.channel, role.channel);
      assert.equal(entry.emphasis, role.emphasis);
    }
    if (entry.mark === 'shape') assert.equal(entry.label, DIAGRAM_SHAPES[entry.shape].label);
  }
  assert.deepEqual(specProblems(spec), []);
  const text = geometry.text.structure.join('\n');
  assert.match(text, /Human work — Write/);
  assert.match(text, /Decision — Human work — Ready\?/);
  assert.match(text, /Agent work — Run/);
  assert.match(text, /Product system — Ship/);
  assert.match(text, /Agents \(unattended\)/);
});

test('diagram: the derived key lists roles in first-appearance order', async () => {
  const geometry = await layoutDiagram({
    id: 'key-order',
    kind: 'flow',
    alt: 'An agent hands work to a human, who hands it back to an agent.',
    nodes: [
      { id: 'a', title: 'Agent first', role: 'agent' },
      { id: 'b', title: 'Human second', role: 'human' },
      { id: 'c', title: 'Agent last', role: 'agent' },
    ],
    edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }],
  });
  assert.deepEqual(
    geometry.text.legend?.map((entry) => entry.mark === 'role' ? entry.role : entry.mark),
    ['agent', 'human'],
  );
});

test('diagram: classifier and repeats speak in structure without a marker key', async () => {
  const spec: DiagramSpec = {
    id: 'classifier-repeat',
    kind: 'flow',
    alt: 'A classifier selects work, then a parallel batch and a sequential repeat run.',
    groups: [{ id: 'groups', title: 'Groups', repeat: { mode: 'sequential', of: 'area group', limit: 4 } }],
    nodes: [
      { id: 'pick', parent: 'groups', title: 'Pick', role: 'classifier' },
      { id: 'batch', parent: 'groups', title: 'Batch', repeat: { mode: 'parallel', of: 'item', limit: 2 } },
    ],
    edges: [{ from: 'pick', to: 'batch' }],
  };
  assert.deepEqual(specProblems(spec), []);
  const geometry = await layoutDiagram(spec);
  assert.deepEqual(geometry.text.legend, [
    { mark: 'role', role: 'classifier', channel: 'dotted', emphasis: 'strong', label: 'Model classifier' },
  ]);
  const text = geometry.text.structure.join('\n');
  assert.match(text, /Model classifier — Pick/);
  assert.match(text, /Parallel multi-instance \(item, at most 2\) — Batch/);
  assert.match(text, /Groups — Sequential multi-instance \(area group, at most 4\)/);
});

test('diagram: repeat markers reject invalid shape and bounds', () => {
  const problems = (extra: Record<string, unknown>): string => specProblems({
    ...fixture,
    groups: [],
    edges: [],
    nodes: [{ id: 'a', title: 'A', ...extra }],
  }).join('\n');
  assert.match(problems({ shape: 'diamond', repeat: { mode: 'parallel', of: 'item' } }), /cannot carry a repeat/);
  assert.match(problems({ shape: 'fork', repeat: { mode: 'sequential', of: 'item' } }), /only a parallel repeat/);
  assert.deepEqual(specProblems({ ...fixture, groups: [], edges: [], nodes: [{ id: 'a', title: 'A', shape: 'fork', repeat: { mode: 'parallel', of: 'item', limit: 4 } }] }), []);
  assert.match(problems({ repeat: { mode: 'both', of: 'item' } }), /repeat mode must be parallel or sequential/);
  assert.match(problems({ repeat: { mode: 'parallel', of: '' } }), /repeat of must be text/);
  assert.match(problems({ repeat: { mode: 'parallel', of: 'item', limit: 0 } }), /repeat limit must be a positive integer/);
  assert.match(problems({ repeat: { mode: 'parallel', of: 'item', extra: true } }), /unknown field "extra"/);
});

test('diagram: role controls geometry channel and weight', async () => {
  const spec: DiagramSpec = {
    ...fixture,
    nodes: [
      { id: 'host', title: 'Host ports', role: 'human' },
      { id: 'catalog', title: 'Catalog', role: 'agent' },
      { id: 'provider', title: 'Provider' },
    ],
    groups: [],
    edges: [{ from: 'host', to: 'provider' }],
  };
  const geometry = await layoutDiagram(spec);
  const node = (id: string) => geometry.nodes.find((entry) => entry.id === id);
  assert.equal(node('host')?.role, 'human');
  assert.equal(node('host')?.channel, 'solid');
  assert.equal(node('host')?.emphasis, 'quiet');
  assert.equal(node('catalog')?.role, 'agent');
  assert.equal(node('catalog')?.channel, 'dashed');
  assert.equal(node('catalog')?.emphasis, 'strong');
  assert.equal(node('provider')?.role, 'neutral');
  assert.equal(node('provider')?.channel, 'solid');
  assert.equal(node('provider')?.emphasis, 'strong');
  const classifier = await layoutDiagram({
    ...fixture,
    groups: [],
    edges: [],
    nodes: [{ id: 'pick', title: 'Pick', role: 'classifier' }],
  });
  assert.equal(classifier.nodes[0]?.role, 'classifier');
  assert.equal(classifier.nodes[0]?.channel, 'dotted');
  assert.equal(classifier.nodes[0]?.emphasis, 'strong');
  assert.equal(Object.keys(DIAGRAM_ROLES).length, 6);
});

test('diagram: a drawing with no meaningful marks carries no key', async () => {
  const geometry = await layoutDiagram(fixture);
  assert.equal(geometry.text.legend, undefined);
});

const loopFixture = (loop: boolean): DiagramSpec => ({
  id: 'loop-fixture',
  kind: 'flow',
  direction: 'DOWN',
  size: 'sm',
  alt: 'Two bands joined by a return tie.',
  groups: [
    { id: 'build', title: 'Build', direction: 'RIGHT' },
    { id: 'close', title: 'Close', direction: 'RIGHT' },
    { id: 'exit', title: 'Exit', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'shot', parent: 'build', title: 'One-shot' },
    { id: 'commit', parent: 'build', title: 'Commit' },
    { id: 'review', parent: 'close', title: 'Review' },
    { id: 'inspect', parent: 'close', title: 'Inspect' },
    { id: 'merge', parent: 'exit', title: 'Merge' },
  ],
  edges: [
    { from: 'shot', to: 'commit' },
    { from: 'commit', to: 'review' },
    { from: 'review', to: 'inspect' },
    { from: 'inspect', to: 'merge' },
    ...(loop ? [{ id: 'loop', from: 'inspect', to: 'shot', loop: true, channel: 'dashed' as const }] : []),
  ],
});

test('diagram: a loop tie closes a cycle without crossing tiles or chrome', async () => {
  const geometry = await layoutDiagram(loopFixture(true));
  const loop = geometry.edges.find((edge) => edge.id === 'loop');
  assert.ok(loop && loop.points.length >= 2, 'the tie takes its own route');
  for (let index = 1; index < loop.points.length; index += 1) {
    const previous = pointAt(loop.points, index - 1);
    const next = pointAt(loop.points, index);
    assert.ok(previous[0] === next[0] || previous[1] === next[1], 'the tie is orthogonal');
    for (const tile of geometry.nodes) {
      if (tile.id === 'inspect' || tile.id === 'shot') continue;
      assert.equal(crosses(previous, next, tile), false, `the tie crosses tile ${tile.id}`);
    }
    for (const band of geometry.groups) {
      assert.equal(crossesChrome(previous, next, band), false, `the tie crosses ${band.id} chrome`);
    }
  }
});

const skipLoop: DiagramSpec = {
  id: 'loop-skip',
  kind: 'flow',
  direction: 'DOWN',
  size: 'sm',
  alt: 'Three stacked bands with a return tie that skips the middle band.',
  groups: [
    { id: 'top', title: 'Top', direction: 'RIGHT' },
    { id: 'middle', title: 'Middle', direction: 'RIGHT' },
    { id: 'bottom', title: 'Bottom', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 't1', parent: 'top', title: 'T1' },
    { id: 't2', parent: 'top', title: 'T2' },
    { id: 'm1', parent: 'middle', title: 'M1' },
    { id: 'm2', parent: 'middle', title: 'M2' },
    { id: 'b1', parent: 'bottom', title: 'B1' },
    { id: 'b2', parent: 'bottom', title: 'B2' },
  ],
  edges: [
    { from: 't1', to: 't2' },
    { from: 't2', to: 'm1' },
    { from: 'm1', to: 'm2' },
    { from: 'm2', to: 'b1' },
    { from: 'b1', to: 'b2' },
    { id: 'again', from: 'b2', to: 't1', loop: true, channel: 'dashed' },
  ],
};

test('diagram: a loop that skips a band stays orthogonal and clears tiles', async () => {
  assert.deepEqual(specProblems(skipLoop), []);
  const geometry = await layoutDiagram(skipLoop);
  const loop = geometry.edges.find((edge) => edge.id === 'again');
  assert.ok(loop, 'the tie has a route');
  for (let index = 1; index < loop.points.length; index += 1) {
    const previous = pointAt(loop.points, index - 1);
    const next = pointAt(loop.points, index);
    assert.ok(previous[0] === next[0] || previous[1] === next[1], 'the tie is orthogonal');
    for (const tile of geometry.nodes) {
      if (tile.id === 'b2' || tile.id === 't1') continue;
      assert.equal(crosses(previous, next, tile), false, `the tie crosses tile ${tile.id}`);
    }
    for (const band of geometry.groups) {
      assert.equal(crossesChrome(previous, next, band), false, `the tie crosses ${band.id} chrome`);
    }
  }
});

const sideLoop: DiagramSpec = {
  id: 'side-loop',
  kind: 'flow',
  direction: 'RIGHT',
  size: 'sm',
  alt: 'Three bands side by side with a return tie that skips the middle band.',
  groups: [
    { id: 'left', title: 'Left', direction: 'DOWN' },
    { id: 'middle', title: 'Middle', direction: 'DOWN' },
    { id: 'right', title: 'Right', direction: 'DOWN' },
  ],
  nodes: [
    { id: 'l1', parent: 'left', title: 'L1' },
    { id: 'l2', parent: 'left', title: 'L2' },
    { id: 'm1', parent: 'middle', title: 'M1' },
    { id: 'm2', parent: 'middle', title: 'M2' },
    { id: 'r1', parent: 'right', title: 'R1' },
    { id: 'r2', parent: 'right', title: 'R2' },
  ],
  edges: [
    { from: 'l1', to: 'l2' },
    { from: 'l2', to: 'm1' },
    { from: 'm1', to: 'm2' },
    { from: 'm2', to: 'r1' },
    { from: 'r1', to: 'r2' },
    { id: 'again', from: 'r2', to: 'l1', loop: true, channel: 'dashed' },
  ],
};

test('diagram: a side-by-side loop stays orthogonal and clears tiles', async () => {
  assert.deepEqual(specProblems(sideLoop), []);
  const geometry = await layoutDiagram(sideLoop);
  const [left, middle, right] = geometry.groups;
  assert.ok(left && middle && right, 'the three bands exist');
  const loop = geometry.edges.find((edge) => edge.id === 'again');
  assert.ok(loop, 'the tie has a route');
  for (let index = 1; index < loop.points.length; index += 1) {
    const previous = pointAt(loop.points, index - 1);
    const next = pointAt(loop.points, index);
    assert.ok(previous[0] === next[0] || previous[1] === next[1], 'the tie is orthogonal');
    for (const tile of geometry.nodes) {
      if (tile.id === 'r2' || tile.id === 'l1') continue;
      assert.equal(crosses(previous, next, tile), false, `the tie crosses tile ${tile.id}`);
    }
    for (const band of geometry.groups) {
      assert.equal(crossesChrome(previous, next, band), false, `the tie crosses ${band.id} chrome`);
    }
  }
});

/* A label sits beside its wire, so the loop buys a strip inside the band gap:
   the wire drops one strip, and a handoff that shares the gap takes the far
   edge. Without the strip the text lands on the band frame. */
const labelledLoop: DiagramSpec = {
  id: 'labelled-loop',
  kind: 'flow',
  direction: 'DOWN',
  size: 'sm',
  alt: 'Review returns an open round to staging.',
  groups: [
    { id: 'review', title: 'Review', meta: '1–3 passes', direction: 'RIGHT' },
    { id: 'decide', title: 'Decide', direction: 'RIGHT' },
  ],
  nodes: [
    { id: 'stage', parent: 'review', title: 'Stage' },
    { id: 'sweep', parent: 'review', title: 'Sweep' },
    { id: 'audit', parent: 'decide', title: 'Audit' },
    { id: 'fix', parent: 'decide', title: 'Fix' },
  ],
  edges: [
    { from: 'stage', to: 'sweep' },
    { from: 'audit', to: 'fix' },
    { from: 'sweep', to: 'audit' },
    { id: 'again', from: 'fix', to: 'stage', loop: true, channel: 'dashed', label: 'open or incomplete' },
  ],
};

test('diagram: a labelled loop owns a clear label box and orthogonal route', async () => {
  assert.deepEqual(specProblems(labelledLoop), []);
  const geometry = await layoutDiagram(labelledLoop);
  const loop = geometry.edges.find((edge) => edge.id === 'again');
  assert.ok(loop, 'the loop exists');
  const box = loop.labelBox;
  assert.ok(box, 'the loop label owns a box');
  for (let index = 1; index < loop.points.length; index += 1) {
    const previous = pointAt(loop.points, index - 1);
    const next = pointAt(loop.points, index);
    assert.ok(previous[0] === next[0] || previous[1] === next[1], 'the loop is orthogonal');
    assert.equal(crosses(previous, next, box), false, 'the label misses its wire');
    for (const tile of geometry.nodes) assert.equal(crosses(previous, next, tile), false, `the loop crosses tile ${tile.id}`);
    for (const band of geometry.groups) {
      assert.equal(crossesChrome(previous, next, band), false, `the loop crosses ${band.id} chrome`);
    }
  }
  for (const group of geometry.groups) {
    assert.equal(crossesFrame(box, group), false, 'the label misses band chrome');
  }
});

test('diagram: a forward tie and a return tie keep separate ports and arrow clearance', async () => {
  const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs/process-loop.ts')).href)) as { default: DiagramSpec };
  const drawing = await layoutDrawing(loaded.default);
  const wide = drawing.readings.find((reading) => reading.direction === 'RIGHT');
  assert.ok(wide, 'the wide reading exists');
  const forward = wide.edges.find((edge) => edge.from === 'env' && edge.to === 'shot');
  const loop = wide.edges.find((edge) => edge.id === 'repeat');
  assert.ok(forward && loop, 'the forward tie and return tie exist');
  const forwardEnd = forward.points.at(-1);
  const loopEnd = loop.points.at(-1);
  assert.ok(forwardEnd && loopEnd, 'both ties dock on the target');
  assert.notDeepEqual(forwardEnd, loopEnd, 'the two ties take distinct ports');
  const dx = loopEnd[0] - forwardEnd[0];
  const dy = loopEnd[1] - forwardEnd[1];
  const minimum = DIAGRAM.connector.marker + 2 * DIAGRAM.connector.clearance;
  assert.ok(Math.hypot(dx, dy) >= minimum - 0.01, 'the ports keep the arrowhead footprint and clearance');

  const wideEdges = wide.edges;
  for (const edge of wideEdges) {
    const zone = targetZone(edge.points);
    for (const other of wideEdges) {
      if (other === edge) continue;
      for (let index = 1; index < other.points.length; index += 1) {
        const previous: [number, number] | undefined = other.points[index - 1];
        const next: [number, number] | undefined = other.points[index];
        if (previous && next) {
          assert.equal(crosses(previous, next, zone), false, `${other.id} enters terminal clearance of ${edge.id}`);
        }
      }
    }
  }
});

test('diagram: every reading keeps orthogonal routes, distinct ports, and clear terminals', async () => {
  const specDir = join(ROOT, 'apps/web/src/diagrams/specs');
  for (const name of readdirSync(specDir).filter((entry) => entry.endsWith('.ts')).sort()) {
    const loaded = (await import(pathToFileURL(join(specDir, name)).href)) as { default?: unknown };
    const drawing = await layoutDrawing(loaded.default as DiagramSpec);
    for (const geometry of drawing.readings) {
      const spines = geometry.nodes.flatMap((node) => node.spine === undefined
        ? []
        : [{ id: `${node.id}-spine`, from: node.id, to: node.id, points: node.spine }]);
      const wires = [...geometry.edges, ...spines];
      for (const edge of wires) {
        for (let index = 1; index < edge.points.length; index += 1) {
          const previous = edge.points[index - 1];
          const next = edge.points[index];
          if (previous && next) {
            assert.ok(previous[0] === next[0] || previous[1] === next[1], `${name}: ${edge.id} is not orthogonal`);
          }
        }
      }
      for (const edge of wires) {
        for (let index = 1; index < edge.points.length; index += 1) {
          const previous = pointAt(edge.points, index - 1);
          const next = pointAt(edge.points, index);
          for (const group of geometry.groups) {
            assert.equal(crossesChrome(previous, next, group), false, `${name}: ${edge.id} crosses ${group.id} chrome`);
          }
          for (const node of geometry.nodes) {
            if (node.id === edge.from || node.id === edge.to) continue;
            assert.equal(crosses(previous, next, node), false, `${name}: ${edge.id} crosses node ${node.id}`);
          }
        }
      }
      for (const node of geometry.nodes) {
        const incoming = geometry.edges.filter((edge) => edge.to === node.id);
        const outgoing = geometry.edges.filter((edge) => edge.from === node.id);
        if (incoming.length !== 1 || outgoing.length !== 1) continue;
        const incomingEdge = incoming[0];
        const outgoingEdge = outgoing[0];
        const incomingPoint = incomingEdge?.points.at(-1);
        const outgoingPoint = outgoingEdge?.points[0];
        if (!incomingEdge || !outgoingEdge || !incomingPoint || !outgoingPoint) continue;
        assert.notEqual(
          dockSide(incomingPoint, node),
          dockSide(outgoingPoint, node),
          `${name}: ${node.id} exits through its incoming side`,
        );
      }
      for (let left = 0; left < geometry.edges.length; left += 1) {
        for (let right = left + 1; right < geometry.edges.length; right += 1) {
          const a = geometry.edges[left];
          const b = geometry.edges[right];
          if (!a || !b) continue;
          if (a.from === b.from) {
            assert.notDeepEqual(a.points[0], b.points[0], `${name}: ${a.id} and ${b.id} share a source port`);
          }
          if (a.to === b.to) {
            assert.notDeepEqual(a.points.at(-1), b.points.at(-1), `${name}: ${a.id} and ${b.id} share a target port`);
          }
          for (let i = 1; i < a.points.length; i += 1) {
            const a1 = a.points[i - 1];
            const a2 = a.points[i];
            if (!a1 || !a2) continue;
            for (let j = 1; j < b.points.length; j += 1) {
              const b1 = b.points[j - 1];
              const b2 = b.points[j];
              if (!b1 || !b2) continue;
              assert.ok(sharedSegmentLength(a1, a2, b1, b2) <= 0.5, `${name}: ${a.id} and ${b.id} share a segment`);
              assert.equal(crosses(b1, b2, targetZone(a.points)), false, `${name}: ${b.id} enters ${a.id} terminal clearance`);
              assert.equal(crosses(a1, a2, targetZone(b.points)), false, `${name}: ${a.id} enters ${b.id} terminal clearance`);
            }
          }
        }
      }
    }
  }
});

test('diagram: a loop tie must leave the last tile of its band', () => {
  const scene: DiagramSpec = {
    ...skipLoop,
    edges: [...skipLoop.edges.slice(0, -1), { id: 'again', from: 'b1', to: 't1', loop: true }],
  };
  assert.match(specProblems(scene).join('\n'), /last tile of its band/);
});

test('diagram: a loop tie may be local and a self loop needs the loop flag', () => {
  const scene = (edge: Record<string, unknown>): string => specProblems({
    ...fixture,
    groups: [],
    nodes: [
      { id: 'host', title: 'Host' },
      { id: 'catalog', title: 'Catalog' },
    ],
    edges: [{ from: 'host', to: 'catalog', ...edge }],
  }).join('\n');
  assert.match(scene({ loop: 'yes' }), /loop must be a boolean/);
  assert.equal(scene({ loop: true }), '');
  assert.match(scene({ from: 'host', to: 'host' }), /self loop needs loop: true/);
  assert.equal(scene({ from: 'host', to: 'host', loop: true }), '');
});

/* A label box is an external contract: it must miss every painted obstacle.
   These helpers restate the law without calling the compiler's private test. */
const overlapsRect = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean => a.x < b.x + b.width && a.x + a.width > b.x
  && a.y < b.y + b.height && a.y + a.height > b.y;

const crossesFrame = (
  box: { x: number; y: number; width: number; height: number },
  group: { x: number; y: number; width: number; height: number; title?: string; meta?: string },
): boolean => {
  if (!overlapsRect(box, group)) return false;
  const inside = box.x >= group.x + 1 && box.y >= group.y + 1
    && box.x + box.width <= group.x + group.width - 1
    && box.y + box.height <= group.y + group.height - 1;
  if (!inside) return true;
  if (group.title !== undefined && box.y < group.y + DIAGRAM.group.label) return true;
  if (group.meta !== undefined && box.y + box.height > group.y + group.height - DIAGRAM.group.band) return true;
  return false;
};

test('diagram: every label box misses tiles, wires, stops, labels, and band frames', async () => {
  const specDir = join(ROOT, 'apps/web/src/diagrams/specs');
  for (const name of readdirSync(specDir).filter((entry) => entry.endsWith('.ts')).sort()) {
    const loaded = (await import(pathToFileURL(join(specDir, name)).href)) as { default?: unknown };
    const geometry = await layoutDiagram(loaded.default as DiagramSpec);
    const labelled = geometry.edges.filter((edge) => edge.label !== undefined && edge.labelBox !== undefined);
    for (const edge of labelled) {
      const box = edge.labelBox;
      if (!box) continue;
      assert.ok(box.x >= 0 && box.y >= 0, `${name}: ${edge.id} escapes the origin`);
      assert.ok(box.x + box.width <= geometry.bounds.width + 0.01, `${name}: ${edge.id} escapes the width`);
      assert.ok(box.y + box.height <= geometry.bounds.height + 0.01, `${name}: ${edge.id} escapes the height`);
      for (const node of geometry.nodes) {
        assert.equal(overlapsRect(box, node), false, `${name}: ${edge.id} covers tile ${node.id}`);
      }
      for (const group of geometry.groups) {
        assert.equal(crossesFrame(box, group), false, `${name}: ${edge.id} crosses band ${group.id}`);
      }
      for (const stop of geometry.stops) {
        assert.equal(overlapsRect(box, stop), false, `${name}: ${edge.id} covers stop ${stop.id}`);
        for (let index = 1; index < stop.points.length; index += 1) {
          const previous = stop.points[index - 1];
          const next = stop.points[index];
          if (previous && next) assert.equal(crosses(previous, next, box), false, `${name}: ${edge.id} crosses stop wire ${stop.id}`);
        }
      }
      for (const other of labelled) {
        if (other === edge || other.labelBox === undefined) continue;
        assert.equal(overlapsRect(box, other.labelBox), false, `${name}: labels ${edge.id} and ${other.id} collide`);
      }
      const wires = [
        ...geometry.edges,
        ...geometry.nodes.flatMap((node) => node.spine === undefined
          ? []
          : [{ id: `${node.id}-spine`, points: node.spine }]),
      ];
      for (const wire of wires) {
        for (let index = 1; index < wire.points.length; index += 1) {
          const previous = wire.points[index - 1];
          const next = wire.points[index];
          if (previous && next) assert.equal(crosses(previous, next, box), false, `${name}: ${edge.id} crosses wire ${wire.id}`);
        }
      }
    }
  }
});

test('diagram: a last tile leaves opposite its incoming edge', async () => {
  const cases = [
    ['process-split', 'align', 'milestones', 'setup'],
    ['precommit-round', 'unify', 'join', 'audit'],
    ['process-loop', 'inspect', 'review', 'merge'],
  ] as const;
  for (const [specName, nodeId, incomingFrom, outgoingTo] of cases) {
    const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs', `${specName}.ts`)).href)) as { default: DiagramSpec };
    const drawing = await layoutDrawing(loaded.default);
    for (const geometry of drawing.readings) {
      assertOppositeDocks(geometry, nodeId, incomingFrom, outgoingTo, `${specName}:${geometry.direction}`);
    }
  }
});

test('diagram: the blocked exit clears its tile and its own wire', async () => {
  const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs/precommit-round.ts')).href)) as { default: DiagramSpec };
  const geometry = await layoutDiagram(loaded.default);
  const edge = geometry.edges.find((entry) => entry.label === 'blocked');
  assert.equal(edge?.to, 'oos-check', 'the blocked exit enters the scope check');
  const tile = geometry.nodes.find((node) => node.id === edge?.to);
  assert.ok(edge?.labelBox && tile, 'the blocked exit and its tile exist');
  assert.equal(overlapsRect(edge.labelBox, tile), false, 'the label misses the tile');
  const points: [number, number][] = edge.points;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const next = points[index];
    if (previous && next) assert.equal(crosses(previous, next, edge.labelBox), false, 'the label misses its wire');
  }
});


test('diagram: precommit models one parallel sweep, the classifier, and the serial repair path', async () => {
  const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs/precommit-round.ts')).href)) as { default: DiagramSpec };
  const drawing = await layoutDrawing(loaded.default);
  const geometry = drawing.readings.find((reading) => {
    const setup = reading.groups.find((entry) => entry.id === 'setup');
    return reading.direction === 'DOWN' && setup !== undefined && setup.width > setup.height;
  }) ?? drawing.readings[0];
  const node = (id: string) => geometry.nodes.find((entry) => entry.id === id);
  const group = (id: string) => geometry.groups.find((entry) => entry.id === id);
  assert.equal(node('select')?.role, 'classifier');
  assert.equal(node('select')?.channel, 'dotted');
  assert.deepEqual(node('fork')?.repeat, { mode: 'parallel', of: 'gate × pass', limit: 4 });
  assert.equal(node('fork')?.shape, 'fork');
  assert.equal(node('join')?.shape, 'join');
  assert.equal(node('oos-check')?.shape, 'diamond');
  assert.equal(node('oos-check')?.title, 'Out-of-scope?');
  assert.equal(node('blockers-check')?.shape, 'diamond');
  assert.equal(node('blockers-check')?.title, 'Blocking findings?');
  for (const id of ['oos-check', 'blockers-check'] as const) {
    const exits = geometry.edges.filter((edge) => edge.from === id);
    assert.equal(exits.length, 2, `${id} has two exits`);
    assert.ok(exits.every((edge) => typeof edge.label === 'string' && edge.label.length > 0), `${id} labels every exit`);
  }
  assert.equal(node('remove')?.meta, 'delete per entry');
  assert.deepEqual(group('removal')?.repeat, { mode: 'sequential', of: 'area group', limit: 4 });
  assert.deepEqual(group('fix-group')?.repeat, { mode: 'sequential', of: 'area group', limit: 4 });
  assert.ok(geometry.text.legend?.every((entry) => entry.mark === 'role' || entry.mark === 'shape' || entry.mark === 'band'), 'no repeat marker key entry');
  assert.ok(geometry.text.legend?.some((entry) => entry.mark === 'role' && entry.role === 'control'), 'plain control-plane steps have a key entry');
  assert.ok(geometry.text.legend?.some((entry) => entry.mark === 'shape' && entry.shape === 'stadium'), 'the terminal shape has a key entry');
  const facts = MODEL.facts['workflows']['precommit'] as unknown as { diagram: DiagramSpec };
  const authors = facts.diagram;
  assert.ok(authors.nodes.filter((entry) => entry.href === '#step-sweep').length >= 2, 'parallel branches share one step panel');
  assert.equal(loaded.default.nodes.some((entry) => entry.href?.startsWith('#')), false, 'detail links stay out of the compiled spec');
  for (const [id, title, meta] of [
    ['create-ledger', 'Init ledger', 'run-scoped'],
    ['prepare-audit', 'Build audit', 'open findings'],
    ['audit', 'Reconcile', 'write ledger'],
    ['claim-removal', 'Record claim', 'removal · ledger'],
    ['claim-fix', 'Record claim', 'fix · ledger'],
  ] as const) {
    assert.equal(node(id)?.title, title, `${id} is visible`);
    assert.equal(node(id)?.meta, meta, `${id} identifies its ledger operation`);
    assert.equal(node(id)?.role, 'control', `${id} is deterministic`);
  }
  for (const [from, to] of [
    ['select', 'create-ledger'], ['create-ledger', 'prepare-audit'], ['prepare-audit', 'stage'],
    ['unify', 'audit'], ['audit', 'gate'], ['gate', 'oos-check'], ['oos-check', 'remove'],
    ['oos-check', 'blockers-check'], ['remove', 'claim-removal'], ['claim-removal', 'blockers-check'],
    ['blockers-check', 'plan'], ['blockers-check', 'tests'], ['plan', 'fix'], ['fix', 'claim-fix'],
    ['claim-fix', 'tests'],
  ] as const) {
    assert.ok(geometry.edges.some((edge) => edge.from === from && edge.to === to && edge.channel === 'solid'), `${from} flows to ${to}`);
  }
  for (const [from, to, label] of [
    ['remove', 'remove', 'next entry'],
    ['claim-removal', 'remove', 'next area group'],
    ['claim-fix', 'plan', 'next area group'],
    ['tests', 'prepare-audit', 'Repeats until clear or stopped'],
  ] as const) {
    const loop = geometry.edges.find((edge) => edge.from === from && edge.to === to);
    assert.ok(loop?.channel === 'dashed' && loop.label === label, `${from} returns to ${to} after the ledger operation`);
  }
  const text = geometry.text.structure.join('\n');
  assert.match(text, /Model classifier — Select gates/);
  assert.match(text, /Sweep clear\? → Out-of-scope\? \(blocked\)/);
  assert.match(text, /Out-of-scope\? → Remove \(yes\)/);
  assert.match(text, /Out-of-scope\? → Blocking findings\? \(no\)/);
  assert.match(text, /Record claim → Blocking findings\?/);
  assert.match(text, /Blocking findings\? → Plan fixes \(yes\)/);
  assert.match(text, /Blocking findings\? → Run tests \(no\)/);
  assert.match(text, /Select gates → Init ledger/);
  assert.match(text, /Init ledger → Build audit/);
  assert.match(text, /Build audit → Stage diff/);
  assert.match(text, /Unify → Reconcile/);
  assert.match(text, /Reconcile → Sweep clear\?/);
  assert.match(text, /Remove → Record claim/);
  assert.match(text, /Plan fixes → Run phases/);
  assert.match(text, /Run phases → Record claim/);
  assert.match(text, /Record claim → Run tests/);
  assert.match(text, /Repeats until clear or stopped/);
  assert.match(text, /stopped/);
});

test('diagram: PR review models one parallel sweep, the classifier, and the serial report path', async () => {
  const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs/review-pipeline.ts')).href)) as { default: DiagramSpec };
  const drawing = await layoutDrawing(loaded.default);
  const geometry = drawing.readings.find((reading) => {
    const resolve = reading.groups.find((entry) => entry.id === 'resolve');
    return reading.direction === 'DOWN' && resolve !== undefined && resolve.width > resolve.height;
  }) ?? drawing.readings[0];
  const node = (id: string) => geometry.nodes.find((entry) => entry.id === id);
  const group = (id: string) => geometry.groups.find((entry) => entry.id === id);
  assert.equal(node('select')?.role, 'classifier');
  assert.equal(node('select')?.channel, 'dotted');
  assert.deepEqual(node('fork')?.repeat, { mode: 'parallel', of: 'gate × pass', limit: 4 });
  assert.equal(node('fork')?.shape, 'fork');
  assert.equal(node('join')?.shape, 'join');
  assert.equal(node('filed')?.shape, 'diamond');
  assert.match(group('review')?.title ?? '', /≤4 live/);
  const facts = MODEL.facts['workflows']['prReview'] as unknown as { diagram: DiagramSpec };
  const authors = facts.diagram;
  assert.ok(authors.nodes.filter((entry) => entry.href === '#step-sweep').length >= 2, 'parallel branches share one step panel');
  assert.equal(loaded.default.nodes.some((entry) => entry.href?.startsWith('#')), false, 'detail links stay out of the compiled spec');
  assert.equal(authors.edges.filter((entry) => entry.loop === true).length, 0, 'one-shot workflow has no loop tie');
  const text = geometry.text.structure.join('\n');
  assert.match(text, /Model classifier — Select gates/);
  assert.match(text, /Findings filed\? → Approved \(clear\)/);
  assert.match(text, /Findings filed\? → Unify \(flagged\)/);
  assert.match(text, /Unify → Verdicts/);
  assert.match(text, /Verdicts → Verify HEAD/);
  assert.match(text, /Verify HEAD → Report written/);
});

test('diagram: fork and join junctions split and rejoin connectors on one spine', async () => {
  const loaded = (await import(pathToFileURL(join(ROOT, 'apps/web/src/diagrams/specs/precommit-round.ts')).href)) as { default: DiagramSpec };
  const drawing = await layoutDrawing(loaded.default);
  const onBox = (point: [number, number], box: { x: number; y: number; width: number; height: number }): boolean => {
    const x = point[0];
    const y = point[1];
    const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
    return ((near(x, box.x) || near(x, box.x + box.width)) && y >= box.y - 0.01 && y <= box.y + box.height + 0.01)
      || ((near(y, box.y) || near(y, box.y + box.height)) && x >= box.x - 0.01 && x <= box.x + box.width + 0.01);
  };
  const spineBounds = (spine: [number, number][], horizontal: boolean): { fixed: number; low: number; high: number } => {
    const values = spine.map((point) => (horizontal ? point[1] : point[0]));
    return { fixed: horizontal ? spine[0]?.[0] ?? 0 : spine[0]?.[1] ?? 0, low: Math.min(...values), high: Math.max(...values) };
  };
  const onSpine = (point: [number, number], spine: [number, number][], horizontal: boolean): boolean => {
    const bounds = spineBounds(spine, horizontal);
    const fixed = horizontal ? point[0] : point[1];
    const along = horizontal ? point[1] : point[0];
    return Math.abs(fixed - bounds.fixed) < 0.01 && along >= bounds.low - 0.01 && along <= bounds.high + 0.01;
  };
  for (const geometry of drawing.readings) {
    const node = (id: string) => geometry.nodes.find((entry) => entry.id === id);
    const fork = node('fork');
    const join = node('join');
    const stage = node('stage');
    const unify = node('unify');
    const reviews = geometry.groups.find((group) => group.id === 'review');
    assert.ok(fork?.spine && join?.spine && fork && join && stage && unify && reviews);
    assert.equal(fork.width, 0);
    assert.equal(fork.height, 0);
    assert.equal(join.width, 0);
    assert.equal(join.height, 0);
    const horizontal = reviews.direction === 'RIGHT' || reviews.direction === 'LEFT';
    const branchOf = (from: string, to: string) => geometry.edges.find((edge) => edge.from === from && edge.to === to);
    const sweeps = geometry.nodes.filter((entry) => entry.parent === 'review' && entry.title === 'Gate sweep' && entry.shape === 'card');
    assert.equal(sweeps.length, 2);
    for (const sweep of sweeps) {
      const out = branchOf('fork', sweep.id);
      const back = branchOf(sweep.id, 'join');
      assert.ok(out && back);
      assert.equal(out.arrow, 'end');
      assert.equal(back.arrow, 'none');
      assert.ok(onSpine(out.points[0] ?? [0, 0], fork.spine, horizontal), 'fork leg meets the spine');
      assert.ok(onBox(out.points.at(-1) ?? [0, 0], sweep), 'fork leg docks on the tile');
      assert.ok(onSpine(back.points.at(-1) ?? [0, 0], join.spine, horizontal), 'join leg meets the spine');
      assert.ok(onBox(back.points[0] ?? [0, 0], sweep), 'join leg leaves the tile');
      const outStart = out.points[0] ?? [0, 0];
      const outEnd = out.points.at(-1) ?? [0, 0];
      const backStart = back.points[0] ?? [0, 0];
      const backEnd = back.points.at(-1) ?? [0, 0];
      assert.equal(horizontal ? outStart[1] : outStart[0], horizontal ? outEnd[1] : outEnd[0], 'fork leg follows the flow axis');
      assert.equal(horizontal ? backStart[1] : backStart[0], horizontal ? backEnd[1] : backEnd[0], 'join leg follows the flow axis');
    }
    const head = branchOf('stage', 'fork');
    const tail = branchOf('join', 'unify');
    assert.ok(head && tail);
    assert.equal(head.arrow, 'none');
    assert.equal(tail.arrow, 'end');
    assert.ok(onSpine(head.points.at(-1) ?? [0, 0], fork.spine, horizontal), 'trunk meets the fork spine');
    assert.ok(onSpine(tail.points[0] ?? [0, 0], join.spine, horizontal), 'trunk leaves the join spine');
    const spines = [fork.spine, join.spine];
    for (const spine of spines) {
      assert.ok(spine[0][0] === spine[1][0] || spine[0][1] === spine[1][1], 'spine is orthogonal');
      for (const edge of geometry.edges) {
        for (let left = 1; left < spine.length; left += 1) {
          for (let right = 1; right < edge.points.length; right += 1) {
            assert.ok(sharedSegmentLength(spine[left - 1]!, spine[left]!, edge.points[right - 1]!, edge.points[right]!) <= 0.5, 'spine shares no segment with an edge');
          }
        }
      }
    }
  }
});

test('diagram: every semantic role paints one class in the shared role sheet', () => {
  const css = readFileSync(join(ROOT, 'packages/ui/src/internal/scene.module.css'), 'utf8');
  const roles = readFileSync(join(ROOT, 'packages/ui/src/internal/diagram-roles.module.css'), 'utf8');
  for (const role of DIAGRAM_ROLE_IDS) {
    assert.match(roles, new RegExp(`\\.${role}\\s*\\{`), `${role}: role class is missing`);
  }
  const classes = [...roles.matchAll(/^\.([a-z-]+)\s*\{/gm)].map(([, name]) => name ?? '').sort();
  assert.deepEqual(classes, [...DIAGRAM_ROLE_IDS].sort(), 'the role sheet carries exactly the contract roles');
  assert.equal(Object.keys(DIAGRAM_ROLES).length, DIAGRAM_ROLE_IDS.length);
  assert.doesNotMatch(css, /\.primary\s*\{/, 'legacy primary tone class is gone');
  assert.doesNotMatch(css, /\.accent\s*\{/, 'legacy accent tone class is gone');
  assert.doesNotMatch(css, /\.card\.brand\b/, 'legacy brand class is gone');
});

test('diagram: shape selectors name exactly the notation shapes', () => {
  const css = readFileSync(join(ROOT, 'packages/ui/src/internal/scene.module.css'), 'utf8');
  const selectors = [...css.matchAll(/\[data-diagram-shape='([a-z-]+)'\]/g)]
    .map(([, shape]) => shape ?? '');
  const notation = DIAGRAM_SHAPE_IDS.filter((shape) => DIAGRAM_SHAPES[shape].kind === 'notation');
  assert.deepEqual([...new Set(selectors)].sort(), [...notation].sort(),
    'every shape selector names one declared notation shape, and none is missing');
});

test('diagram: committed artifacts match the specs', async () => {
  const { files } = await buildDiagramArtifacts({
    root: ROOT,
    specDir: 'apps/web/src/diagrams/specs',
    outDir: 'apps/web/src/diagrams/generated',
  });
  assert.ok(files.size >= 2, 'the diagram set is not empty');
  assert.ok(files.has('apps/web/src/diagrams/generated/registry.ts'), 'the registry is an artifact');
  assert.deepEqual(
    checkDiagramArtifacts(files, { root: ROOT, outDir: 'apps/web/src/diagrams/generated' }),
    [],
  );
  const outputs = diagramOutputPaths({
    root: ROOT,
    specDir: 'apps/web/src/diagrams/specs',
    outDir: 'apps/web/src/diagrams/generated',
  });
  assert.ok(outputs.includes('apps/web/src/diagrams/generated/registry.ts'), 'the output plan names the registry');
});

test('diagram: an orphan generated file is reported stale', () => {
  const dir = mkdtempSync(join(tmpdir(), 'diagram-orphan-'));
  try {
    mkdirSync(join(dir, 'out'), { recursive: true });
    writeFileSync(join(dir, 'out/stale.ts'), 'stale');
    assert.deepEqual(checkDiagramArtifacts(new Map(), { root: dir, outDir: 'out' }), ['out/stale.ts']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* Focus policy (merged from diagram-focus.test.ts). */
/* Focus policy fixture: two bands and one fork between them. */
const focusNode = (id: string, parent: string, shape: 'card' | 'fork' = 'card'): DiagramGeometry['nodes'][number] => ({
  id, parent, title: id, size: 'md', shape, role: 'neutral', channel: 'solid', emphasis: 'strong', depth: 1, x: 0, y: 0, width: 10, height: 10,
});
const edge = (id: string, from: string, to: string): DiagramGeometry['edges'][number] => ({
  id, from, to, arrow: 'end', channel: 'solid', tone: 'neutral', points: [[0, 0], [1, 1]],
});

const focusGeometry: DiagramGeometry = {
  id: 'focus-fixture',
  kind: 'flow',
  direction: 'RIGHT',
  bounds: { width: 100, height: 100 },
  groups: [
    { id: 'vm', title: 'vm', depth: 0, x: 0, y: 0, width: 50, height: 50 },
    { id: 'host', title: 'host', depth: 0, x: 50, y: 0, width: 50, height: 50 },
  ],
  nodes: [
    focusNode('a', 'vm'), focusNode('b', 'vm'), focusNode('split', 'vm', 'fork'),
    focusNode('c', 'host'), focusNode('d', 'host'), focusNode('e', 'host'),
  ],
  edges: [
    edge('e1', 'a', 'b'), edge('e2', 'b', 'split'), edge('e3', 'split', 'c'),
    edge('e4', 'split', 'd'), edge('e5', 'b', 'e'),
  ],
  stops: [],
  text: { alt: 'fixture', structure: [] },
};

const sorted = (set: ReadonlySet<string>): string[] => [...set].sort();

test('diagram focus: a node lights its neighbours and routes through a junction', () => {
  const lit = diagramFocus(focusGeometry, { kind: 'node', id: 'b' });
  assert.deepEqual(sorted(lit.nodes), ['a', 'b', 'c', 'd', 'e'], 'b lights a and e and, through the fork, c and d');
  assert.deepEqual(sorted(lit.edges), ['e1', 'e2', 'e3', 'e4', 'e5'], 'the fork routes light with the focus');
  assert.deepEqual(sorted(lit.junctions), ['split']);
  assert.deepEqual(sorted(lit.groups), ['host', 'vm'], 'both containing bands stay lit');
});

test('diagram focus: an edge lights only its end tiles and its own route', () => {
  const lit = diagramFocus(focusGeometry, { kind: 'edge', id: 'e3' });
  assert.deepEqual(sorted(lit.nodes), ['b', 'c', 'd'], 'the fork end expands to the tiles behind it');
  assert.deepEqual(sorted(lit.edges), ['e3'], 'sibling routes dim');
  assert.deepEqual(sorted(lit.junctions), ['split'], 'the spine stays lit');
});

test('diagram focus: an unknown relation lights nothing', () => {
  const lit = diagramFocus(focusGeometry, { kind: 'node', id: 'missing' });
  assert.deepEqual(sorted(lit.nodes), []);
  assert.deepEqual(sorted(lit.edges), []);
});
