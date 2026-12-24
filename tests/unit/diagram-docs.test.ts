/* The diagrams guide proves the contract and the gallery against one source.
   Tables are compared to the contract records, and every gallery spec must
   validate, lay out, and appear on the page exactly once. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { surfaceSections } from '../../packages/surface/sections.ts';
import {
  DIAGRAM_CHANNELS,
  DIAGRAM_EMPHASIS,
  DIAGRAM_FIELDS,
  DIAGRAM_KIND_IDS,
  DIAGRAM_KINDS,
  DIAGRAM_LIMITS,
  DIAGRAM_ROLES,
  DIAGRAM_ROLE_IDS,
  DIAGRAM_SHAPES,
  DIAGRAM_SHAPE_IDS,
  DIAGRAM_VOCABULARIES,
} from '../../packages/ui/diagram-contract.ts';
import type { DiagramFieldDoc, DiagramSpec } from '../../packages/ui/diagram-contract.ts';
import { layoutDrawing, specProblems } from '../../packages/ui/diagram.ts';
import { DIAGRAMS } from '../../apps/web/src/diagrams/generated/registry.ts';
import { diagramsDoc } from '../../apps/web/src/pages/diagrams/diagrams.surface.ts';
import { DIAGRAMS_SECTIONS } from '../../apps/web/src/pages/diagram-meta.ts';
import {
  DIAGRAM_FEATURE_IDS,
  DIAGRAM_GALLERY,
  GALLERY_COVERAGE,
  GALLERY_IDS,
} from '../../apps/web/src/pages/diagrams/gallery.ts';

type Element = {
  type: string;
  props: Record<string, unknown>;
  children?: readonly string[];
  slots?: Record<string, readonly string[]>;
};

const elements = diagramsDoc.source.elements as Record<string, Element>;
const table = (id: string): Array<unknown[]> => {
  const element = elements[id];
  assert.equal(element?.type, 'Table', `${id}: not a table`);
  return (element?.props['rows'] as Array<Array<unknown>>) ?? [];
};
const code = (row: unknown[]): string => {
  const cell = row[0] as { code?: string };
  assert.ok(cell && typeof cell === 'object' && typeof cell.code === 'string', 'row does not start with a code cell');
  return cell.code;
};

test('diagram docs: the gallery covers every contract vocabulary and feature', () => {
  const missing = GALLERY_COVERAGE.missing;
  for (const [key, values] of Object.entries(missing)) {
    assert.deepEqual(values, [], `${key}: missing gallery coverage`);
  }
  assert.deepEqual([...GALLERY_COVERAGE.features].sort(), [...DIAGRAM_FEATURE_IDS].sort(),
    'the feature list and the gallery disagree');
  assert.equal(new Set(GALLERY_IDS).size, GALLERY_IDS.length, 'gallery ids repeat');
  for (const id of GALLERY_IDS) assert.ok(DIAGRAMS[id], `${id}: not in the generated registry`);
});

test('diagram docs: every gallery spec validates and lays out', async () => {
  for (const entry of DIAGRAM_GALLERY) {
    assert.deepEqual(specProblems(entry.spec), [], `${entry.id}: spec problems`);
    const drawing = await layoutDrawing(entry.spec as DiagramSpec);
    assert.ok(drawing.readings.length >= 1, `${entry.id}: no reading`);
    if ((entry.features as readonly string[]).includes('readings')) {
      assert.ok(drawing.readings.length > 1, `${entry.id}: claims readings but has one footprint`);
    }
  }
});

test('diagram docs: the page renders each gallery drawing once and uses no code block', () => {
  const figures = Object.values(elements)
    .filter((element) => element.type === 'Diagram')
    .map((element) => String(element.props['id']));
  assert.deepEqual([...figures].sort(), [...GALLERY_IDS].sort(), 'the page and the gallery disagree');
  assert.equal(new Set(figures).size, figures.length, 'a drawing id repeats on the page');
  assert.equal(
    Object.values(elements).filter((element) => element.type === 'CodeBlock').length,
    0,
    'the page carries no authoring code block',
  );
  const abstract = Object.values(elements)
    .filter((element) => element.type === 'Diagram' && element.props['presentation'] === 'abstract')
    .map((element) => element.props['id']);
  assert.deepEqual(abstract, ['doc-motif'], 'one drawing demonstrates abstract presentation');
  assert.deepEqual(surfaceSections(diagramsDoc), DIAGRAMS_SECTIONS, 'rail labels and page sections drift');
  assert.deepEqual(DIAGRAMS_SECTIONS.map((section) => section.id),
    ['compiled', 'vocabulary', 'structure', 'rendering', 'truth', 'reference']);
});

type Detail = {
  key: string;
  nodes: string[];
  blocks: Array<{ kind: string; runs?: unknown[] }>;
  fields?: Array<{ term: string; detail: string }>;
};
const detailsOf = (id: string): Detail[] => {
  const element = elements[id];
  assert.equal(element?.type, 'Diagram', `${id}: not a diagram`);
  return (element?.props['details'] as Detail[] | undefined) ?? [];
};

test('diagram docs: the page vocabulary is projected from the contract', () => {
  const roleDetails = detailsOf('vocabulary-figure');
  assert.deepEqual(roleDetails.map((entry) => entry.key), [...DIAGRAM_ROLE_IDS]);
  for (const entry of roleDetails) {
    const role = DIAGRAM_ROLES[entry.key as keyof typeof DIAGRAM_ROLES];
    assert.deepEqual(entry.nodes, [entry.key]);
    assert.deepEqual(entry.blocks, [{ kind: 'p', runs: [role.summary] }]);
    assert.deepEqual(entry.fields, [
      { term: 'Label', detail: role.label },
      { term: 'Channel', detail: DIAGRAM_CHANNELS[role.channel].label },
      { term: 'Weight', detail: DIAGRAM_EMPHASIS[role.emphasis].label },
    ]);
  }

  assert.equal(elements['vocabulary-shapes'], undefined, 'the shapes table is gone');
  assert.equal(elements['vocabulary-kinds'], undefined, 'the kinds table is gone');

  const shapeTargets: Array<[figure: string, key: string, node: string]> = [
    ['rendering-flows', 'stadium', 'start'],
    ['rendering-flows', 'hexagon', 'prepare'],
    ['rendering-flows', 'diamond', 'decide'],
    ['rendering-flows', 'ellipse', 'join'],
    ['structure-repeats', 'card', 'stage'],
  ];
  const shapeEntries = new Map<string, Detail>();
  for (const [figure, key, node] of shapeTargets) {
    const entry = detailsOf(figure).find((item) => item.key === key);
    assert.ok(entry, `${figure}: missing shape detail ${key}`);
    assert.deepEqual(entry.nodes, [node], `${figure}/${key}: target drift`);
    const shape = DIAGRAM_SHAPES[key as keyof typeof DIAGRAM_SHAPES];
    const keyOrder = 'legendOrder' in shape && shape.legendOrder !== undefined ? String(shape.legendOrder) : '—';
    assert.deepEqual(entry.blocks, [{ kind: 'p', runs: [shape.summary] }], `${figure}/${key}: summary drift`);
    assert.deepEqual(entry.fields, [
      { term: 'Label', detail: shape.label },
      { term: 'Kind', detail: shape.kind },
      { term: 'Key order', detail: keyOrder },
    ], `${figure}/${key}: fields drift`);
    shapeEntries.set(key, entry);
  }

  const junctions = DIAGRAM_SHAPE_IDS.filter((shapeId) => DIAGRAM_SHAPES[shapeId].kind === 'junction');
  const junctionFooter = elements['structure-repeats']?.slots?.['footer'] ?? [];
  assert.equal(junctionFooter.length, 1, 'the repeats figure carries one junction note');
  const junction = elements[junctionFooter[0] ?? ''];
  assert.equal(junction?.type, 'Prose', 'the junction note is prose');
  assert.deepEqual(junction?.props['blocks'], [{
    kind: 'p',
    runs: [junctions.map((shapeId) => `${DIAGRAM_SHAPES[shapeId].label}: ${DIAGRAM_SHAPES[shapeId].summary}`).join(' ')],
  }], 'junction note drift');
  assert.deepEqual([...shapeEntries.keys(), ...junctions].sort(), [...DIAGRAM_SHAPE_IDS].sort(), 'shape coverage drift');

  const kindFigures: Array<[figure: string, kind: keyof typeof DIAGRAM_KINDS]> = [
    ['rendering-flows', 'flow'],
    ['structure-bands', 'architecture'],
    ['rendering-states', 'state'],
  ];
  const kindIds: string[] = [];
  for (const [figure, kindId] of kindFigures) {
    const footer = elements[figure]?.slots?.['footer'] ?? [];
    assert.equal(footer.length, 1, `${figure}: missing kind note`);
    const note = elements[footer[0] ?? ''];
    assert.equal(note?.type, 'Prose', `${figure}: kind note is prose`);
    const kind = DIAGRAM_KINDS[kindId];
    assert.deepEqual(note?.props['blocks'], [{ kind: 'p', runs: [`${kind.label}: ${kind.summary}`] }], `${figure}: kind note drift`);
    const drawingId = String(elements[figure]?.props['id']);
    const spec = DIAGRAM_GALLERY.find((entry) => entry.id === drawingId)?.spec;
    assert.equal(spec?.kind, kindId, `${figure}: kind note and drawing kind disagree`);
    kindIds.push(kindId);
  }
  assert.deepEqual([...kindIds].sort(), [...DIAGRAM_KIND_IDS].sort(), 'kind coverage drift');

  const groups: Array<[keyof typeof DIAGRAM_FIELDS, string]> = [
    ['spec', 'fields-spec'],
    ['node', 'fields-node'],
    ['group', 'fields-group'],
    ['edge', 'fields-edge'],
    ['repeat', 'fields-repeat'],
  ];
  for (const [group, id] of groups) {
    const rows = table(id);
    const entries = Object.entries(DIAGRAM_FIELDS[group]) as Array<[string, DiagramFieldDoc]>;
    assert.deepEqual(rows.map(code), entries.map(([field]) => field), `${id}: field keys drift`);
    for (const [index, [, doc]] of entries.entries()) {
      assert.equal(rows[index]?.[1], doc.summary, `${id}/${String(index)}: summary drift`);
      assert.equal(rows[index]?.[3], doc.default ?? '—', `${id}/${String(index)}: default drift`);
    }
  }

  const limits = table('reference-limits');
  assert.deepEqual(limits.map(code), Object.keys(DIAGRAM_LIMITS));
  for (const row of limits) {
    assert.equal(row[1], String(DIAGRAM_LIMITS[code(row) as keyof typeof DIAGRAM_LIMITS]));
  }

  const vocabularies = table('reference-vocabularies');
  assert.deepEqual(vocabularies.map(code), Object.keys(DIAGRAM_VOCABULARIES));
  for (const row of vocabularies) {
    const values = DIAGRAM_VOCABULARIES[code(row) as keyof typeof DIAGRAM_VOCABULARIES];
    assert.equal(row[1], values.join(', '));
  }

  const lattice = table('reference-lattice');
  assert.ok(lattice.length >= 20, `the lattice table is too small (${lattice.length})`);
  for (const row of lattice) assert.equal(typeof row[1], 'string');
});

test('diagram docs: the inspector panels target compiled nodes', () => {
  const figure = Object.values(elements).find(
    (element) => element.type === 'Diagram' && element.props['id'] === 'doc-inspector',
  );
  assert.ok(figure, 'the inspector drawing renders');
  assert.ok((figure.slots?.['footer'] ?? []).length === 1, 'the inspector drawing carries a footer');
  const spec = DIAGRAM_GALLERY.find((entry) => entry.id === 'doc-inspector')?.spec;
  assert.ok(spec, 'the inspector spec exists');
  const nodeIds = new Set(spec.nodes.map((node) => node.id));
  const details = detailsOf('truth-figure');
  assert.equal(details.length, spec.nodes.length, 'one panel per node');
  for (const entry of details) {
    assert.equal(entry.nodes.length, 1, `${entry.key}: one node per panel`);
    const node = entry.nodes[0] ?? '';
    assert.ok(nodeIds.has(node), `${entry.key}: target ${node} is not a compiled node`);
  }
});
