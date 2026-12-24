/* The diagram details binding owns links, scoped ids, and validation. These
   tests pin the resolver contract without coupling to React or CSS. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDiagramDetails } from '../../packages/surface/diagram-details.ts';
import type { DiagramDetail } from '../../packages/surface/diagram-details.ts';
import { DIAGRAMS } from '../../apps/web/src/diagrams/generated/registry.ts';

const drawing = (id: string) => {
  const value = DIAGRAMS[id];
  assert.ok(value, `missing diagram ${id}`);
  return value;
};

const details = (node: string, key = node): DiagramDetail[] => [{
  key,
  nodes: [node],
  blocks: [{ kind: 'p', runs: [`Explanation for ${node}.`] }],
}];

test('diagram details: two instances scope their links and panel ids', () => {
  const first = resolveDiagramDetails(drawing('doc-inspector'), details('source'), 'first');
  const second = resolveDiagramDetails(drawing('doc-inspector'), details('source'), 'second');
  const firstNode = first.drawing.readings[0].nodes.find((node) => node.id === 'source');
  const secondNode = second.drawing.readings[0].nodes.find((node) => node.id === 'source');
  assert.equal(firstNode?.href, '#first-detail-source');
  assert.equal(secondNode?.href, '#second-detail-source');
  assert.equal(first.entries[0]?.id, 'first-detail-source');
  assert.equal(second.entries[0]?.id, 'second-detail-source');
});

test('diagram details: one panel can be shared by several compiled nodes', () => {
  const resolved = resolveDiagramDetails(drawing('precommit-round'), [{
    key: 'sweep',
    nodes: ['sweep-a', 'sweep-b'],
    blocks: [{ kind: 'p', runs: ['One parallel sweep.'] }],
  }], 'map');
  const nodes = resolved.drawing.readings[0].nodes;
  assert.equal(nodes.find((node) => node.id === 'sweep-a')?.href, '#map-detail-sweep');
  assert.equal(nodes.find((node) => node.id === 'sweep-b')?.href, '#map-detail-sweep');
  assert.equal(resolved.entries.length, 1);
});

test('diagram details: invalid bindings fail loudly', () => {
  assert.throws(
    () => resolveDiagramDetails(drawing('doc-inspector'), details('missing'), 'x'),
    /targets unknown node "missing"/,
  );
  assert.throws(
    () => resolveDiagramDetails(drawing('doc-inspector'), [...details('source'), ...details('compile', 'source')], 'x'),
    /repeats detail key "source"/,
  );
  assert.throws(
    () => resolveDiagramDetails(drawing('doc-inspector'), [...details('source'), ...details('source', 'again')], 'x'),
    /links to more than one detail panel/,
  );
  assert.throws(
    () => resolveDiagramDetails(drawing('precommit-round'), details('fork'), 'x'),
    /targets junction "fork"/,
  );
  assert.throws(
    () => resolveDiagramDetails(drawing('doc-inspector'), [{
      key: 'mixed',
      nodes: ['source', 'compile'],
      blocks: [{ kind: 'p', runs: ['x'] }],
    }], 'x'),
    /targets nodes with different identities/,
  );
});
