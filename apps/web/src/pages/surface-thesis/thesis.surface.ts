import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface } from '@merlin/surface/source';

/* The thesis surface. It states the shift: an agent writes typed intent, the
   compiler proves it against one catalog, and a human approves rendered
   sections. It names no class, no style, and no React node. */

const GAP: SurfaceComponentProps['Prose']['blocks'] = [
  {
    kind: 'p',
    runs: [
      'An agent can produce a page in minutes. The page is often valid HTML and still wrong: the component is too generic, the heading order is broken, the colour is a raw hex, and the action has no destination. A design review catches it, then the next prompt repeats it.',
    ],
  },
  {
    kind: 'p',
    runs: [
      'The design system already holds the decisions that prevent this. It cannot enforce them on an agent, because its rules live in prose, a canvas, and a reviewer’s memory.',
    ],
  },
];

const IDEA: SurfaceComponentProps['Prose']['blocks'] = [
  {
    kind: 'p',
    runs: [
      'Merlin makes the design system executable. A page is one typed surface: a root, named sections, and catalog components. TypeScript proves the shape, the compiler proves the graph, and the same tree renders live or prerenders static.',
    ],
  },
  {
    kind: 'p',
    runs: [
      'The agent writes intent. The compiler writes the component tree. A human approves the rendered section, not a diff.',
    ],
  },
];

const SOURCE_TREE: SurfaceComponentProps['CodeBlock']['code'] = `surfaces/pricing.surface.ts
  defineSurface({ id, primaryAction, source })

  source: { root, elements }
    elements     // typed by one Zod catalog
    props        // z.infer; no class, style, or node
    slots        // named regions the L2 owner declares`;

const VALUE_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Requirement', 'Mechanism'];

const VALUE_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Agent-optimized', 'Typed source first; one Zod catalog; a generated chooser; one issue pass'],
  ['Fully customizable', 'Kit, pack, surface, section, and element rungs; no raw CSS'],
  ['Static page system', 'Prerendered HTML and CSS; no JavaScript for a static section'],
  ['Controllable UX', 'Archetypes, order, variants, slots, states, motion, actions, content'],
  ['Safe editing', 'TypeScript, catalog, tree, slot, token, page, and evidence law; section approval'],
  ['One artifact, two stops', 'The same component tree embeds live and prerenders static'],
];

const SCOPE_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Milestone', 'Ships', 'Stays out'];

const SCOPE_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Now', 'Typed surfaces, the token and kit system, guarded edits, static HTML and React', 'Raw CSS, freeform canvas, arbitrary markup'],
  ['Next', 'Agent authoring loop with rendered-section review and repair', 'A hosted CMS'],
  ['Later', 'More adapters, more compositions, more content models', 'A second design system'],
];

const PROOF: SurfaceComponentProps['RailList']['items'] = [
  { title: 'The agent receives a pricing brief and writes the surface first.' },
  { title: 'It chooses a table for one plan; the critic names a definition list.' },
  { title: 'The compiler gates pass; the packet shows five sections at two viewports.' },
  { title: 'The reviewer comments on one section; the agent patches that id.' },
  { title: 'The pack moves the hue and the action; contrast still passes.' },
  { title: 'The site deploys static, and the same page mounts live with a callback.' },
];

export const thesis = defineNestedSurface({
  id: 'surface',
  primaryAction: '/surface/architecture/',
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
          eyebrow: 'Surface compiler · milestone 1',
          title: 'A page is a typed program in your design system.',
          lead: 'Agents can write pages. They cannot write yours. Merlin makes the design system executable, so an agent writes intent and the compiler proves it fits.',
        },
        children: [
          {
            id: 'top-badges',
            type: 'Cluster',
            props: { gap: 'tight' },
            children: [
              { id: 'badge-static', type: 'Badge', props: { label: 'static by default', variant: 'accent', dot: true }, children: [] },
              { id: 'badge-milestone', type: 'Badge', props: { label: 'milestone 1', variant: 'primary' }, children: [] },
            ],
          },
          {
            id: 'top-cta',
            type: 'CTAGroup',
            props: {
              primary: { label: 'See the architecture', href: '/surface/architecture/' },
              secondary: { label: 'Read the safety model', href: '/surface/safety/' },
            },
            children: [],
          },
        ],
      },
      {
        id: 'gap',
        type: 'Section',
        props: { id: 'gap' },
        children: [
          {
            id: 'gap-prose',
            type: 'Prose',
            props: { blocks: GAP },
            children: [],
          },
          {
            id: 'gap-figure',
            type: 'Diagram',
            props: { id: 'surface-gap' },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'gap-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '01 · The gap',
                title: 'Valid output is not your output.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'idea',
        type: 'Section',
        props: { id: 'idea' },
        children: [
          {
            id: 'idea-prose',
            type: 'Prose',
            props: { blocks: IDEA },
            children: [],
          },
          {
            id: 'idea-tree',
            type: 'CodeBlock',
            props: { code: SOURCE_TREE, language: 'text' },
            children: [],
          },
          {
            id: 'idea-run',
            type: 'AgentRun',
            props: {
              title: 'Merlin',
              status: { label: 'authoring', variant: 'success', dot: true },
              note: 'One run: read the brief, write the surface, repair one section.',
              steps: [
                { status: 'done', meta: 'source', label: 'read · pricing brief' },
                { status: 'done', meta: 'gate', label: 'check · catalog + types' },
                { status: 'active', meta: 'repair', label: 'patch · plans section' },
                { status: 'pending', label: 'await · human approval' },
              ],
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'idea-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '02 · The idea',
                title: 'Intent in, typed components out.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'value',
        type: 'Section',
        props: { id: 'value' },
        children: [
          {
            id: 'value-table',
            type: 'Table',
            props: {
              label: 'Requirement and mechanism',
              columns: VALUE_COLUMNS,
              rows: VALUE_ROWS,
            },
            children: [],
          },
          {
            id: 'value-features',
            type: 'FeatureGroup',
            props: {
              label: 'What the compiler owns',
              items: [
                { title: 'One vocabulary', body: 'Every page speaks the same catalog, so a new page cannot invent a component.' },
                { title: 'One lowering path', body: 'Live and static render the same tree, so parity is structural.' },
                { title: 'One review unit', body: 'A section is the smallest thing a human approves and an agent repairs.' },
              ],
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'value-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '03 · What changes',
                title: 'What changes for the team.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'scope',
        type: 'Section',
        props: { id: 'scope' },
        children: [
          {
            id: 'scope-table',
            type: 'Table',
            props: {
              label: 'Milestone scope',
              columns: SCOPE_COLUMNS,
              rows: SCOPE_ROWS,
            },
            children: [],
          },
          {
            id: 'scope-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'The compiler is the product boundary. A page arrives as typed intent, the kit supplies every mark, and the agent edits inside the declared design space.',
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
              id: 'scope-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '04 · The scope',
                title: 'The smallest product that proves the idea.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'proof',
        type: 'Section',
        props: { id: 'proof' },
        children: [
          {
            id: 'proof-list',
            type: 'RailList',
            props: { label: 'The first demo', items: PROOF },
            children: [],
          },
          {
            id: 'proof-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'The measured claims live on the ',
                    // eslint-disable-next-line @typescript-eslint/no-deprecated -- `String.prototype.link` is a false positive; this is a catalog run key.
                    { link: { href: '/surface/milestone/', text: 'milestone page' } },
                    '. Every other statement here is a mechanism, not a benchmark.',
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
              id: 'proof-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '05 · The proof',
                title: 'One brief, one repair, one approval.',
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
          title: 'See the machine, then the boundary.',
          lead: 'The architecture page proves the pipeline. The safety page proves the agent cannot leave it.',
        },
        children: [],
      },
    ],
  },
});

export default thesis;
