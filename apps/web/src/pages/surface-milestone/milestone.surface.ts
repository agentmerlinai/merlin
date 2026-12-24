import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface } from '@merlin/surface/source';

/* The milestone surface. The smallest proof: a static page system an agent can
   author, a compiler that proves the page fits, and a human who approves
   rendered sections. Everything else waits. */

const SLICE_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Slice', 'Artifact', 'Exit'];

const SLICE_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['M1.0 Spine', 'One pricing surface end to end', 'Build green; route in dist; no generated copy'],
  ['M1.1 Customization', 'Surface and section overrides, variants, three archetypes, chooser', 'Three pages, one kit, zero CSS edits'],
  ['M1.2 Safe editing', 'Issues, one-pass repair, packet, approval, provenance', 'Five injected defects caught; page approved under five minutes'],
  ['M1.3 Product proof', 'Typed React surface, sample product, docs surface, deck, two migrated routes', 'Integration under one day; parity green'],
  ['M1.4 Polish', 'Second adapter, bundle budget, codegen behind the same ABI', 'The surface ABI does not change'],
];

const DEMO: SurfaceComponentProps['NumberedList']['items'] = [
  'The brief: a three-plan pricing page, one primary action, three objections answered.',
  'The agent writes the typed surface first: one root, named sections, catalog components.',
  'The critic flags a table used for one plan; the agent repairs the subtree.',
  'The gates pass; the packet shows five sections at desktop and phone.',
  'The reviewer comments on one section; the agent patches that id and rebuilds.',
  'The pack moves the hue and the action; the site deploys static and the same page embeds live.',
];

const METRICS: SurfaceComponentProps['DefinitionList']['items'] = [
  { term: 'Time to first render', detail: 'From brief to a gated render. Target: under five minutes.' },
  { term: 'Repairs per section', detail: 'The count of agent patches before approval. Target: one or fewer.' },
  { term: 'Review minutes', detail: 'From packet open to decision. Target: under five minutes per page.' },
  { term: 'Gate escapes', detail: 'Defects a reviewer finds after the gates pass. Target: zero.' },
  { term: 'Selection spread', detail: 'Share of sections on the top component. Target: no monoculture.' },
];

const NON_GOAL_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Deferred', 'Milestone', 'Why'];

const NON_GOALS: SurfaceComponentProps['Table']['rows'] = [
  ['Hosted CMS', 'Later', 'The static site is the first target'],
  ['More adapters', 'Later', 'The surface ABI is stable'],
  ['Freeform canvas', 'Not planned', 'The design system is the editor'],
  ['Raw CSS in a page', 'Not planned', 'Every value has one owner'],
  ['A second component vocabulary', 'Not planned', 'The catalog is the only vocabulary'],
  ['Multi-tenant auth', 'Not planned', 'The static site has no session'],
];

const RISK_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Risk', 'Guard'];

const RISK_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['The compiler becomes a second framework', 'The kit and tokens stay the only source; the compiler resolves and emits'],
  ['The surface becomes a second source of truth', 'One surface module; the static entry imports it directly'],
  ['A second component vocabulary', 'The catalog is the only vocabulary; the compiler rejects an unknown type'],
  ['Review becomes a rubber stamp', 'One decision per section; gate summary before any bulk action; measure review time'],
  ['Agent monoculture', 'Generated chooser, selection telemetry, anti-examples, golden pages'],
  ['Valid but ugly', 'Archetypes, page-tier compositions, critic, accepted limits'],
  ['Static dishonesty', 'Link law plus an explicit island boundary'],
];

const WHY_PUBLIC: SurfaceComponentProps['Prose']['blocks'] = [
  {
    kind: 'p',
    runs: [
      'A public scope is a gate. Every deferred item names the milestone that owns it, so the next request has a home and milestone 1 keeps its shape. The page is also the honest version of the demo: what ships, what is measured, and what is still a judgment call.',
    ],
  },
];

export const milestone = defineNestedSurface({
  id: 'surface-milestone',
  primaryAction: '/surface/',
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
          eyebrow: 'Milestone 1',
          title: 'The smallest proof.',
          lead: 'A static page system that an agent can author, a compiler that proves the page fits, and a human who approves rendered sections. Everything else waits.',
        },
        children: [
          {
            id: 'top-badges',
            type: 'Cluster',
            props: { gap: 'tight' },
            children: [
              { id: 'badge-progress', type: 'Badge', props: { label: 'in progress', variant: 'accent', dot: true }, children: [] },
              { id: 'badge-slices', type: 'Badge', props: { label: 'five slices', variant: 'primary' }, children: [] },
            ],
          },
          {
            id: 'top-cta',
            type: 'CTAGroup',
            props: {
              primary: { label: 'Read the thesis', href: '/surface/' },
              secondary: { label: 'Read safe editing', href: '/surface/safety/' },
            },
            children: [],
          },
        ],
      },
      {
        id: 'slices',
        type: 'Section',
        props: { id: 'slices' },
        children: [
          {
            id: 'slices-table',
            type: 'Table',
            props: {
              label: 'Milestone slices',
              columns: SLICE_COLUMNS,
              rows: SLICE_ROWS,
            },
            children: [],
          },
          {
            id: 'slices-why',
            type: 'Disclosure',
            props: { label: 'Why the order is fixed', meta: 'spine first' },
            children: [
              {
                id: 'slices-why-prose',
                type: 'Prose',
                props: {
                  blocks: [
                    {
                      kind: 'p',
                      runs: [
                        'The spine proves the pipeline before customization adds keys. Safety follows the design space, because the boundary only means something once the space exists. The product proof comes last, when both stop points are real.',
                      ],
                    },
                  ],
                },
                children: [],
              },
            ],
          },
        ],
        slots: {
          header: [
            {
              id: 'slices-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '01 · Slices',
                title: 'Each slice ends in a working artifact.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'demo',
        type: 'Section',
        props: { id: 'demo' },
        children: [
          {
            id: 'demo-list',
            type: 'NumberedList',
            props: { label: 'The first demo', items: DEMO },
            children: [],
          },
          {
            id: 'demo-figure',
            type: 'Diagram',
            props: { id: 'surface-packet' },
            children: [],
          },
          {
            id: 'demo-metrics',
            type: 'DefinitionList',
            props: { label: 'Demo metrics', variant: 'metric', rule: 'top', items: METRICS },
            children: [],
          },
          {
            id: 'demo-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: ['These are targets, not results. The milestone page changes only when a measured run replaces a target.'],
                },
              ],
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'demo-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '02 · The demo',
                title: 'One brief, one repair, one approval.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'non-goals',
        type: 'Section',
        props: { id: 'non-goals' },
        children: [
          {
            id: 'non-goals-table',
            type: 'Table',
            props: {
              label: 'Deferred work',
              columns: NON_GOAL_COLUMNS,
              rows: NON_GOALS,
            },
            children: [],
          },
          {
            id: 'non-goals-why',
            type: 'Disclosure',
            props: { label: 'Why the scope is public', meta: 'a gate, not a promise' },
            children: [
              {
                id: 'non-goals-why-prose',
                type: 'Prose',
                props: { blocks: WHY_PUBLIC },
                children: [],
              },
            ],
          },
        ],
        slots: {
          header: [
            {
              id: 'non-goals-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '03 · Non-goals',
                title: 'The scope is a gate.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'risks',
        type: 'Section',
        props: { id: 'risks' },
        children: [
          {
            id: 'risks-table',
            type: 'Table',
            props: {
              label: 'Risks and guards',
              columns: RISK_COLUMNS,
              rows: RISK_ROWS,
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'risks-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '04 · Risks',
                title: 'Every risk has a guard.',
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
          title: 'The first slice is the proof.',
          lead: 'The thesis states the shift. The architecture proves the pipeline. Safety proves the boundary. This milestone ships the first slice.',
        },
        children: [],
      },
    ],
  },
});

export default milestone;
