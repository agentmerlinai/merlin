import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface } from '@merlin/surface/source';

/* The architecture surface. One typed source lowers once to a React tree. A
   live product stops there; a static build continues the same tree to HTML.
   The adapter is replaceable; the compiler is not. */

const SOURCE_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Source', 'Owner', 'May set'];

const SOURCE_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['pricing.surface.ts', 'Agent', 'One root, sections, catalog components, content'],
  ['catalog.ts', 'Compiler', 'Types, props, slots, and the agent contract'],
  ['registry.tsx', 'App', 'Site paths and compiled diagram ids'],
  ['routes.json', 'Compiler', 'Routes, kinds, and one surface id per page'],
  ['packages/ui/src', 'Kit', 'The L2 components, contracts, and styles'],
];

const STAGE_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Stage', 'Artifact', 'Stop point'];

const STAGE_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Typed source', 'A SurfaceDefinition: id, primary action, source tree', 'TypeScript and catalog law'],
  ['Validated tree', 'Typed elements with resolved slots', 'Live integration stops'],
  ['Static page', 'HTML, CSS, and islands', 'Deployment stops'],
];

const LABOR_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Agent writes', 'Compiler writes'];

const LABOR_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Typed source: root, sections, catalog components, content', 'A validated tree and typed props'],
  ['Surface id, route, primary action, section order', 'Routes, navigation, artifacts, and the page law'],
  ['Slots, variants, and declared content', 'Resolved L2 components and token-bound styles'],
  ['No handler code in a surface', 'Static HTML, CSS, and islands at build time'],
  ['Stable ids for section repair', 'Build, render, evidence, packet, and hashes'],
];

const INVARIANTS: SurfaceComponentProps['NumberedList']['items'] = [
  'The static entry imports the same surface module and component map. It never imports a generated copy.',
  'Every prop comes from the catalog. TypeScript checks the shape; the compiler checks the graph.',
  'Live and static render the same component tree. Parity is by construction, not by a test that can drift.',
];

const PACKAGE: SurfaceComponentProps['DefinitionList']['items'] = [
  { term: 'Renderer', detail: '@merlin/surface: the renderer and the component map' },
  { term: 'Catalog', detail: '@merlin/surface/catalog: one Zod catalog; the authoring types and the agent schema' },
  { term: 'Compiler', detail: '@merlin/surface/compile: the compiler and the published artifacts' },
  { term: 'Kit', detail: '@merlin/ui: the L2 components the map binds' },
  { term: 'Prerender', detail: 'The same tree written as HTML and CSS' },
];

const WHY_PARITY: SurfaceComponentProps['Prose']['blocks'] = [
  {
    kind: 'p',
    runs: [
      'The static build prerenders the component the product imports. There is no second template and no hand-written HTML path. A parity bug would have to be a bug in the component, not a difference between two renderers.',
    ],
  },
];

export const architecture = defineNestedSurface({
  id: 'surface-architecture',
  primaryAction: '/surface/customization/',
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
          eyebrow: 'Architecture',
          title: 'One compiler. Two stop points.',
          lead: 'A typed source lowers once to a React tree. A live product stops there. A static build continues the same tree to HTML. The adapter is replaceable; the compiler is not.',
        },
        children: [
          {
            id: 'top-badges',
            type: 'Cluster',
            props: { gap: 'tight' },
            children: [
              { id: 'badge-pipeline', type: 'Badge', props: { label: 'one pipeline', variant: 'primary' }, children: [] },
              { id: 'badge-renderer', type: 'Badge', props: { label: 'no second renderer', variant: 'accent' }, children: [] },
            ],
          },
          {
            id: 'top-cta',
            type: 'CTAGroup',
            props: {
              primary: { label: 'See the design space', href: '/surface/customization/' },
              secondary: { label: 'See the integration seam', href: '/surface/integration/' },
            },
            children: [],
          },
        ],
      },
      {
        id: 'sources',
        type: 'Section',
        props: { id: 'sources' },
        children: [
          {
            id: 'sources-table',
            type: 'Table',
            props: {
              label: 'Source layers',
              columns: SOURCE_COLUMNS,
              rows: SOURCE_ROWS,
            },
            children: [],
          },
          {
            id: 'sources-tree',
            type: 'CodeBlock',
            props: {
              language: 'text',
              code: `apps/web/src/pages/home/home.surface.ts
  defineSurface({ id, primaryAction, source })

packages/surface/catalog.ts
  SURFACE_COMPONENTS = { type, l2, props, slots }

apps/web/src/surfaces/registry.tsx
  createSurfaceComponents({ href, diagram })`,
            },
            children: [],
          },
          {
            id: 'sources-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'The catalog is a Zod-first object. ',
                    { code: 'z.infer' },
                    ' produces the TypeScript types an author writes against; ',
                    { code: 'z.toJSONSchema' },
                    ' produces the agent contract. There is no second schema.',
                  ],
                },
              ],
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'sources-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '01 · Source layers',
                title: 'One typed file. One catalog.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'pipeline',
        type: 'Section',
        props: { id: 'pipeline' },
        children: [
          {
            id: 'pipeline-figure',
            type: 'Diagram',
            props: {
              id: 'home-pipeline',
              caption: 'One lowering path. The same component renders live and static.',
            },
            children: [],
          },
          {
            id: 'pipeline-table',
            type: 'Table',
            props: {
              label: 'Pipeline stages',
              columns: STAGE_COLUMNS,
              rows: STAGE_ROWS,
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'pipeline-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '02 · One pipeline',
                title: 'Resolve, validate, lower, stop.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'invariants',
        type: 'Section',
        props: { id: 'invariants' },
        children: [
          {
            id: 'invariants-list',
            type: 'NumberedList',
            props: { label: 'Compiler invariants', items: INVARIANTS },
            children: [],
          },
          {
            id: 'invariants-why',
            type: 'Disclosure',
            props: { label: 'Why parity is structural', meta: 'not a test' },
            children: [
              {
                id: 'invariants-why-prose',
                type: 'Prose',
                props: { blocks: WHY_PARITY },
                children: [],
              },
            ],
          },
        ],
        slots: {
          header: [
            {
              id: 'invariants-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '03 · Invariants',
                title: 'Three rules keep the stages honest.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'labor',
        type: 'Section',
        props: { id: 'labor' },
        children: [
          {
            id: 'labor-table',
            type: 'Table',
            props: {
              label: 'Agent and compiler responsibilities',
              columns: LABOR_COLUMNS,
              rows: LABOR_ROWS,
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'labor-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '04 · Division of labor',
                title: 'The agent writes intent. The compiler writes the tree.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'artifacts',
        type: 'Section',
        props: { id: 'artifacts' },
        children: [
          {
            id: 'artifacts-list',
            type: 'DefinitionList',
            props: { label: 'Package entry points', items: PACKAGE },
            children: [],
          },
          {
            id: 'artifacts-tree',
            type: 'CodeBlock',
            props: {
              language: 'text',
              code: `dist/                    HTML, CSS, islands, sitemap, llms.txt
@merlin/surface          renderer + component map
@merlin/surface/catalog  types + agent contract
@merlin/surface/compile  compiler + published artifacts
review/<surface>/        section packet`,
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'artifacts-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '05 · Artifacts',
                title: 'One build, four outputs.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'close',
        type: 'PageHeader',
        props: {
          id: 'close',
          level: 2,
          spacing: 'close',
          title: 'Control is a declared space.',
          lead: 'The compiler can only resolve keys the system declares. The next page shows the four rungs and why no page writes CSS.',
        },
        children: [],
      },
    ],
  },
});

export default architecture;
