import test from 'node:test';
import assert from 'node:assert/strict';
import { diagramFocus } from '../../packages/ui/src/internal/diagram-focus.ts';
import type { DiagramGeometry } from '../../packages/ui/diagram-contract.ts';

/* Focus policy fixture: two bands and one fork between them. */
const node = (id: string, parent: string, shape: 'card' | 'fork' = 'card'): DiagramGeometry['nodes'][number] => ({
  id, parent, title: id, size: 'md', shape, role: 'neutral', channel: 'solid', emphasis: 'strong', depth: 1, x: 0, y: 0, width: 10, height: 10,
});
const edge = (id: string, from: string, to: string): DiagramGeometry['edges'][number] => ({
  id, from, to, arrow: 'end', channel: 'solid', tone: 'neutral', points: [[0, 0], [1, 1]],
});

const geometry: DiagramGeometry = {
  id: 'focus-fixture',
  kind: 'flow',
  direction: 'RIGHT',
  bounds: { width: 100, height: 100 },
  groups: [
    { id: 'vm', title: 'vm', depth: 0, x: 0, y: 0, width: 50, height: 50 },
    { id: 'host', title: 'host', depth: 0, x: 50, y: 0, width: 50, height: 50 },
  ],
  nodes: [
    node('a', 'vm'), node('b', 'vm'), node('split', 'vm', 'fork'),
    node('c', 'host'), node('d', 'host'), node('e', 'host'),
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
  const lit = diagramFocus(geometry, { kind: 'node', id: 'b' });
  assert.deepEqual(sorted(lit.nodes), ['a', 'b', 'c', 'd', 'e'], 'b lights a and e and, through the fork, c and d');
  assert.deepEqual(sorted(lit.edges), ['e1', 'e2', 'e3', 'e4', 'e5'], 'the fork routes light with the focus');
  assert.deepEqual(sorted(lit.junctions), ['split']);
  assert.deepEqual(sorted(lit.groups), ['host', 'vm'], 'both containing bands stay lit');
});

test('diagram focus: an edge lights only its end tiles and its own route', () => {
  const lit = diagramFocus(geometry, { kind: 'edge', id: 'e3' });
  assert.deepEqual(sorted(lit.nodes), ['b', 'c', 'd'], 'the fork end expands to the tiles behind it');
  assert.deepEqual(sorted(lit.edges), ['e3'], 'sibling routes dim');
  assert.deepEqual(sorted(lit.junctions), ['split'], 'the spine stays lit');
});

test('diagram focus: an unknown relation lights nothing', () => {
  const lit = diagramFocus(geometry, { kind: 'node', id: 'missing' });
  assert.deepEqual(sorted(lit.nodes), []);
  assert.deepEqual(sorted(lit.edges), []);
});
