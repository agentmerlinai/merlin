/* eslint-disable @typescript-eslint/no-deprecated -- `link` is a prose-run key; the rule mistakes it for String.prototype.link. */
import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface, type NestedElement } from '@merlin/surface/source';
import { DIAGRAM } from '@merlin/theme/diagram';
import type { DiagramFieldDoc, DiagramKind, DiagramNodeShape } from '@merlin/ui/diagram-contract';
import {
  DIAGRAM_CHANNELS,
  DIAGRAM_EMPHASIS,
  DIAGRAM_FIELDS,
  DIAGRAM_KINDS,
  DIAGRAM_LIMITS,
  DIAGRAM_ROLES,
  DIAGRAM_ROLE_IDS,
  DIAGRAM_SHAPES,
  DIAGRAM_SHAPE_IDS,
  DIAGRAM_VOCABULARIES,
} from '@merlin/ui/diagram-contract';

/* The diagram compiler guide. Every table is projected from the browser-safe
   contract or the theme lattice; no role, shape, field, or limit is restated
   here. Behavior prose stays on the Diagram component page. */

type TableRows = SurfaceComponentProps['Table']['rows'];
type TableColumns = SurfaceComponentProps['Table']['columns'];

const prose = (id: string, runs: Array<string | { code: string } | { link: { href: string; text: string } }>): NestedElement => ({
  id,
  type: 'Prose',
  props: { blocks: [{ kind: 'p', runs }] },
  children: [],
});

const section = (
  id: string,
  eyebrow: string,
  title: string,
  lead: string,
  children: readonly NestedElement[],
): NestedElement => ({
  id,
  type: 'Section',
  props: { id },
  children,
  slots: {
    header: [
      {
        id: `${id}-header`,
        type: 'Header',
        props: { level: 2, eyebrow, title, lead },
        children: [],
      },
    ],
  },
});

const table = (id: string, label: string, columns: TableColumns, rows: TableRows): NestedElement => ({
  id,
  type: 'Table',
  props: { label, columns, rows, surface: 'none' },
  children: [],
});

const diagram = (
  id: string,
  diagramId: string,
  extra: Partial<SurfaceComponentProps['Diagram']> = {},
  slots?: { footer?: NestedElement[]; inspector?: NestedElement[] },
): NestedElement => ({
  id,
  type: 'Diagram',
  props: { id: diagramId, ...extra },
  children: [],
  ...(slots === undefined
    ? {}
    : {
        slots: {
          ...(slots.footer === undefined ? {} : { footer: slots.footer }),
          ...(slots.inspector === undefined ? {} : { inspector: slots.inspector }),
        },
      }),
});

type DetailEntry = NonNullable<SurfaceComponentProps['Diagram']['details']>[number];

const roleDetails: DetailEntry[] = DIAGRAM_ROLE_IDS.map((roleId) => {
  const role = DIAGRAM_ROLES[roleId];
  return {
    key: roleId,
    nodes: [roleId],
    blocks: [{ kind: 'p', runs: [role.summary] }],
    fields: [
      { term: 'Label', detail: role.label },
      { term: 'Channel', detail: DIAGRAM_CHANNELS[role.channel].label },
      { term: 'Weight', detail: DIAGRAM_EMPHASIS[role.emphasis].label },
    ],
  };
});

const shapeDetail = (shapeId: DiagramNodeShape, node: string): DetailEntry => {
  const shape = DIAGRAM_SHAPES[shapeId];
  const keyOrder = 'legendOrder' in shape ? String(shape.legendOrder) : '—';
  return {
    key: shapeId,
    nodes: [node],
    blocks: [{ kind: 'p', runs: [shape.summary] }],
    fields: [
      { term: 'Label', detail: shape.label },
      { term: 'Kind', detail: shape.kind },
      { term: 'Key order', detail: keyOrder },
    ],
  };
};

const flowShapeDetails: DetailEntry[] = [
  shapeDetail('stadium', 'start'),
  shapeDetail('hexagon', 'prepare'),
  shapeDetail('diamond', 'decide'),
  shapeDetail('ellipse', 'join'),
];

const repeatShapeDetails: DetailEntry[] = [shapeDetail('card', 'stage')];

const junctionIds = DIAGRAM_SHAPE_IDS.filter((shapeId) => DIAGRAM_SHAPES[shapeId].kind === 'junction');

const junctionNote = (): NestedElement => prose(
  'structure-junction-note',
  [junctionIds.map((shapeId) => `${DIAGRAM_SHAPES[shapeId].label}: ${DIAGRAM_SHAPES[shapeId].summary}`).join(' ')],
);

const kindFooter = (kindId: DiagramKind, id: string): NestedElement[] => {
  const kind = DIAGRAM_KINDS[kindId];
  return [prose(id, [`${kind.label}: ${kind.summary}`])];
};

const fieldTable = (id: string, label: string, group: keyof typeof DIAGRAM_FIELDS): NestedElement => {
  const entries = Object.entries(DIAGRAM_FIELDS[group]) as Array<[string, DiagramFieldDoc]>;
  const rows = entries.map(([field, doc]): TableRows[number] => [
    { code: field },
    doc.summary,
    doc.vocabulary === undefined ? '—' : DIAGRAM_VOCABULARIES[doc.vocabulary].join(', '),
    doc.default ?? '—',
  ]);
  return table(id, label, ['Field', 'Summary', 'Vocabulary', 'Default'], rows);
};

const limitRows = Object.entries(DIAGRAM_LIMITS).map(([key, value]): TableRows[number] => [
  { code: key },
  String(value),
]);

const vocabularyRows = Object.entries(DIAGRAM_VOCABULARIES).map(([key, values]): TableRows[number] => [
  { code: key },
  values.join(', '),
]);

const flattenLattice = (prefix: string, value: unknown): Array<[string, string]> => {
  if (typeof value === 'number' || typeof value === 'string') return [[prefix, String(value)]];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, nested]) =>
    flattenLattice(prefix === '' ? key : `${prefix}.${key}`, nested),
  );
};

const latticeRows = flattenLattice('', DIAGRAM).map(([key, value]): TableRows[number] => [
  { code: key },
  value,
]);

const inspectorDetails: DetailEntry[] = [
  {
    key: 'source',
    nodes: ['source'],
    blocks: [{ kind: 'p', runs: ['The author supplies topology, labels, roles, alt text, and links. No coordinate appears in a spec.'] }],
    fields: [
      { term: 'Writes', detail: 'Topology, roles, labels, alt text.' },
      { term: 'Never', detail: 'Coordinates, tones, channels, or key entries.' },
    ],
  },
  {
    key: 'compile',
    nodes: ['compile'],
    blocks: [{ kind: 'p', runs: ['The build validates the closed field table, resolves every role once, and writes one typed module per distinct reading.'] }],
    fields: [
      { term: 'Reads', detail: 'The spec, the closed vocabularies, and the theme lattice.' },
      { term: 'Emits', detail: 'Typed drawings, a registry, and the reading switch sheet.' },
    ],
  },
  {
    key: 'render',
    nodes: ['render'],
    blocks: [{ kind: 'p', runs: ['The renderer paints the compiled geometry. Tiles are real HTML, the SVG layer is decorative, and the generated list speaks the structure.'] }],
    fields: [
      { term: 'Paints', detail: 'Tiles, contours, routes, groups, stops, key, and labels.' },
      { term: 'Speaks', detail: 'Alt text and the generated structure list.' },
    ],
  },
];

export const diagramsDoc = defineNestedSurface({
  id: 'diagrams',
  frame: 'document',
  root: {
    id: 'page',
    type: 'PageFrame',
    props: {},
    children: [
      {
        id: 'top',
        type: 'PageHeader',
        props: {
          id: 'top',
          level: 1,
          spacing: 'hero',
          eyebrow: 'The diagram compiler',
          title: 'Topology in. Geometry out.',
          lead: 'A diagram is data. One browser-safe contract owns meaning, the build lays out every reading with ELK, and the kit paints the compiled result with a derived key and text equivalent.',
        },
        children: [],
      },
      section('compiled', '01 · Compiled', 'A spec names topology. The build owns every coordinate.', 'The compiler validates the field set, lays out distinct readings, and writes typed modules.', [
        {
          id: 'compiled-diagram',
          type: 'Wide',
          props: {},
          children: [
            diagram('compiled-figure', 'doc-pipeline', {}, {
              footer: [
                prose('compiled-note', ['A drawing is compiled before a page imports it. The browser loads geometry, never the layout engine.']),
              ],
            }),
          ],
        },
        prose('compiled-copy', [
          'The compiler is a build step. It reads one spec, validates every field against the closed tables below, asks the layout engine for each distinct reading, and writes one typed module per drawing plus a registry. A page references the drawing by id.',
          ' ',
          { link: { href: '/design-system/components/diagram/', text: 'Read the Diagram renderer contract →' } },
        ]),
      ]),
      section('vocabulary', '02 · Vocabulary', 'Meaning lives in the role, not the page.', 'The contract owns every role, shape, channel, and weight; the drawing derives its key from the marks it uses.', [
        {
          id: 'vocabulary-diagram',
          type: 'Wide',
          props: {},
          children: [diagram('vocabulary-figure', 'doc-roles', { details: roleDetails })],
        },
        prose('vocabulary-copy', [
          'Each role owns its tile. Shape and kind details open on the diagrams that use them.',
        ]),
      ]),
      section('structure', '03 · Structure', 'Bands hold layers. Fields form a closed set.', 'Groups nest, rungs inherit, and every spec field has one declared meaning and vocabulary.', [
        {
          id: 'structure-diagrams',
          type: 'Wide',
          props: {},
          children: [
            {
              id: 'structure-stack',
              type: 'Stack',
              props: {},
              children: [
                diagram('structure-bands', 'doc-bands', {}, {
                  footer: kindFooter('architecture', 'structure-bands-kind'),
                }),
                diagram('structure-repeats', 'doc-repeats', { details: repeatShapeDetails }, {
                  footer: [junctionNote()],
                }),
              ],
            },
          ],
        },
        prose('structure-copy', [
          'A group is a container: it owns a title or meta line, a direction, an inherited rung, and an optional dashed channel. Nodes never choose their own width. A repeat names its mode, unit, and optional cap; parallel repeats fan out between a fork and a join, while sequential repeats run in order.',
        ]),
        fieldTable('fields-spec', 'Spec fields', 'spec'),
        fieldTable('fields-node', 'Node fields', 'node'),
        fieldTable('fields-group', 'Group fields', 'group'),
        fieldTable('fields-edge', 'Edge fields', 'edge'),
        fieldTable('fields-repeat', 'Repeat fields', 'repeat'),
      ]),
      section('rendering', '04 · Rendering', 'Edges, shapes, and readings stay compiler-owned.', 'The renderer paints the marks and readings the compiler emits; it never measures or lays out.', [
        {
          id: 'rendering-diagrams',
          type: 'Wide',
          props: {},
          children: [
            {
              id: 'rendering-stack',
              type: 'Stack',
              props: {},
              children: [
                diagram('rendering-flows', 'doc-flows', { details: flowShapeDetails }, {
                  footer: kindFooter('flow', 'rendering-flows-kind'),
                }),
                diagram('rendering-states', 'doc-states', {}, {
                  footer: kindFooter('state', 'rendering-states-kind'),
                }),
                diagram('rendering-motif', 'doc-motif', {
                  presentation: 'abstract',
                  caption: 'Abstract presentation scales the same compiled geometry.',
                }),
              ],
            },
          ],
        },
        prose('rendering-copy', [
          'An edge carries a tone, a channel, an arrow position, and an optional condition label. A decision diamond needs two exits, and every exit carries its condition. Each drawing compiles every structurally distinct reading; the slot chooses one and the generated sheet switches it.',
          ' ',
          'Abstract presentation is a styling layer over the same geometry. It scales the drawing down for motifs, hides drawing text and the key, and keeps roles, channels, alt text, and the structure list.',
        ]),
      ]),
      section('truth', '05 · Truth', 'Every mark has a spoken equivalent.', 'The key, the structure list, the alt text, and the inspector panels read one source.', [
        {
          id: 'truth-diagram',
          type: 'Wide',
          props: {},
          children: [
            diagram('truth-figure', 'doc-inspector', { details: inspectorDetails }, {
              footer: [
                prose('truth-note', ['Select a tile to open its panel. Every panel stays in the document, so the server copy is complete without script.']),
              ],
            }),
          ],
        },
        prose('truth-copy', [
          'The compiler derives the key from the roles, shapes, and dashed bands a drawing uses, and writes the same labels into the structure list. A linked tile opens a panel whose identity comes from the compiled node; the page authors only the explanation.',
        ]),
      ]),
      section('reference', '06 · Reference', 'One contract, every accepted value.', 'Limits, vocabularies, and the lattice are projected from the contract and theme.', [
        prose('reference-copy', [
          'No page restates these tables. The documentation reads the same contract the compiler and the renderer validate against, and the theme supplies the geometry lattice.',
        ]),
        table('reference-limits', 'Diagram limits', ['Limit', 'Value'], limitRows),
        table('reference-vocabularies', 'Diagram vocabularies', ['Vocabulary', 'Accepted values'], vocabularyRows),
        table('reference-lattice', 'Diagram lattice', ['Lattice', 'Value'], latticeRows),
      ]),
      {
        id: 'close',
        type: 'PageHeader',
        props: {
          id: 'close',
          level: 2,
          spacing: 'close',
          title: 'One spec, one geometry, one key.',
          lead: 'Every accepted value comes from the contract, every coordinate from the build, and every spoken meaning from the same role and shape records.',
        },
        children: [],
      },
    ],
  },
});

export default diagramsDoc;
