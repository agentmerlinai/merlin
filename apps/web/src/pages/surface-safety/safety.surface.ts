import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface } from '@merlin/surface/source';

/* The safety surface. The agent may change any page, never the system. The
   compiler enforces every law before a human sees a rendered section, and the
   human approves one section at a time. */

const BOUNDARY_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Agent may write', 'Agent may not write'];

const BOUNDARY_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Typed source: components, slots, content', 'Generated CSS, tokens, or kit code'],
  ['Declared catalog props and variants', 'A raw colour, length, font, or class'],
  ['Section edits on stable ids', 'A new component, variant, or archetype'],
  ['Content as data', 'HTML, scripts, or arbitrary markup'],
];

const LAW_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Law', 'Checks', 'Failure'];

const LAW_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Catalog', 'Known types, props, variants, slots; enums; no className, style, hex, or raw length', 'Compile error with path and expected set'],
  ['Type', '`satisfies SurfaceSource`; `tsc` proves every prop and child id', 'Type error before the compiler runs'],
  ['Tree', 'One PageFrame root, one parent per element, no cycles, every element reachable', 'Compile error at the path'],
  ['Slot', 'Only declared slots; every required slot filled; children for the default slot', 'Compile error with the element'],
  ['Page', 'One level-1 heading; top-level ids match props.id; table widths', 'Compile error with the node'],
  ['Link', 'Every link resolves to a route or an absolute URL; the primary action is linked', 'Compile error with the link'],
  ['Token', 'Resolved role tokens only; AA contrast in light and dark', 'Compile error with the failing pair'],
  ['Scope', 'One surface per route; design-system components only on design-system routes', 'Build error'],
  ['Evidence', 'Build, types, two viewports, a11y tree, axe, visual diff, hashes', 'Packet incomplete; review cannot start'],
];

const PACKET_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Part', 'What it proves'];

const PACKET_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Intent', 'One line: what this section is for'],
  ['Edit', 'The surface change, anchored to the section id'],
  ['Gates', 'Every law, its result, and the artifact hash'],
  ['Evidence', 'Desktop and phone render, plus the a11y tree'],
  ['Provenance', 'The winning layer for every resolved value'],
];

const REVIEW: SurfaceComponentProps['RailList']['items'] = [
  { title: 'The agent writes a surface edit and runs the gates.' },
  { title: 'The packet renders the section at two viewports with the gate report.' },
  { title: 'The approver reads the section and the reason, not a diff.' },
  { title: 'A comment targets an element; the agent patches that section id.' },
];

const LIMITS: SurfaceComponentProps['Prose']['blocks'] = [
  {
    kind: 'p',
    runs: [
      'The laws prove structure, vocabulary, contrast, reachability, binding, and evidence. They cannot prove taste. A page can pass every gate and still choose the wrong emphasis, repeat the same three-card rhythm, or bury the one sentence that matters.',
    ],
  },
  {
    kind: 'p',
    runs: [
      'The mitigations are narrower than a promise: page archetypes, page-tier compositions, a fresh-context critic, a golden corpus, and selection telemetry that exposes monoculture. Review still matters for judgment. The system makes the mechanical failures impossible, not the human ones invisible.',
    ],
  },
];

const HONESTY: SurfaceComponentProps['Prose']['blocks'] = [
  {
    kind: 'p',
    runs: [
      'A static page may not ship a control that does nothing. In a surface, an action is a link with a route; the compiler rejects a link that has no route. An interactive control exists only inside a Mount island, and the island owns its disabled state.',
    ],
  },
];

const MOUNT_CODE: SurfaceComponentProps['CodeBlock']['code'] = `elements: {
  search: {
    type: 'Mount',
    props: { island: 'search' },
    children: [],
  },
}`;

export const safety = defineNestedSurface({
  id: 'surface-safety',
  primaryAction: '/surface/milestone/',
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
          eyebrow: 'Safe editing',
          title: 'The agent may change any page. Never the system.',
          lead: 'A design system is only safe if the agent cannot leave it. The compiler enforces every law before a human sees a rendered section, and the human approves one section at a time.',
        },
        children: [
          {
            id: 'top-badges',
            type: 'Cluster',
            props: { gap: 'tight' },
            children: [
              { id: 'badge-gated', type: 'Badge', props: { label: 'gated', variant: 'success', dot: true }, children: [] },
              { id: 'badge-approver', type: 'Badge', props: { label: 'approver-first', variant: 'primary' }, children: [] },
            ],
          },
          {
            id: 'top-cta',
            type: 'CTAGroup',
            props: {
              primary: { label: 'Read the milestone', href: '/surface/milestone/' },
              secondary: { label: 'Read the architecture', href: '/surface/architecture/' },
            },
            children: [],
          },
        ],
      },
      {
        id: 'boundary',
        type: 'Section',
        props: { id: 'boundary' },
        children: [
          {
            id: 'boundary-table',
            type: 'Table',
            props: {
              label: 'Agent write boundary',
              columns: BOUNDARY_COLUMNS,
              rows: BOUNDARY_ROWS,
            },
            children: [],
          },
          {
            id: 'boundary-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'The escape is deliberate: a new component, variant, or archetype enters through the authoring loop, as code with a contract and a showcase. The agent can request it; it cannot smuggle it into a page.',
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
              id: 'boundary-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '01 · The edit boundary',
                title: 'One boundary, one escape.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'laws',
        type: 'Section',
        props: { id: 'laws' },
        children: [
          {
            id: 'laws-table',
            type: 'Table',
            props: {
              label: 'Compiler laws',
              columns: LAW_COLUMNS,
              rows: LAW_ROWS,
            },
            children: [],
          },
          {
            id: 'laws-issue',
            type: 'CodeBlock',
            props: {
              language: 'json',
              code: `{
  "code": "required_slot",
  "path": "elements.plans",
  "slot": "header",
  "why": "Every Section needs one Header in its header slot.",
  "fix": "add a Header element and reference it"
}`,
            },
            children: [],
          },
          {
            id: 'laws-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'The gate order is fixed. Each layer returns all of its issues, so the agent repairs in one pass instead of one error per build. The first failing layer stops the pipeline.',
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
              id: 'laws-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '02 · The laws',
                title: 'Every law, one pass, every issue.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'islands',
        type: 'Section',
        props: { id: 'islands' },
        children: [
          {
            id: 'islands-code',
            type: 'CodeBlock',
            props: { code: MOUNT_CODE, language: 'text' },
            children: [],
          },
          {
            id: 'islands-note',
            type: 'Callout',
            props: {
              variant: 'note',
              title: 'How the island resolves.',
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'An interactive region is one ',
                    { code: 'Mount' },
                    ' element with an island id. The app component map decides what ',
                    { code: 'search' },
                    ' renders. The surface names the island; it never imports it.',
                  ],
                },
              ],
            },
            children: [],
          },
          {
            id: 'islands-honesty',
            type: 'Disclosure',
            props: { label: 'Static honesty', meta: 'a link or an island' },
            children: [
              {
                id: 'islands-honesty-prose',
                type: 'Prose',
                props: { blocks: HONESTY },
                children: [],
              },
            ],
          },
        ],
        slots: {
          header: [
            {
              id: 'islands-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '03 · Islands',
                title: 'A static section ships no JavaScript.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'review',
        type: 'Section',
        props: { id: 'review' },
        children: [
          {
            id: 'review-list',
            type: 'RailList',
            props: { label: 'The review loop', items: REVIEW },
            children: [],
          },
          {
            id: 'review-table',
            type: 'Table',
            props: {
              label: 'The review packet',
              columns: PACKET_COLUMNS,
              rows: PACKET_ROWS,
            },
            children: [],
          },
          {
            id: 'review-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'The approver makes one decision per section: approve, comment, or reject. Element comments are the repair channel. The packet never offers a bulk approval before the gate summary, and it never asks the reviewer to read a diff.',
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
              id: 'review-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '04 · Section review',
                title: 'A section is the unit a human signs.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'limits',
        type: 'Section',
        props: { id: 'limits' },
        children: [
          {
            id: 'limits-prose',
            type: 'Prose',
            props: { blocks: LIMITS },
            children: [],
          },
          {
            id: 'limits-disclosure',
            type: 'Disclosure',
            props: { label: 'What the system measures instead', meta: 'no vanity score' },
            children: [
              {
                id: 'limits-disclosure-prose',
                type: 'Prose',
                props: {
                  blocks: [
                    {
                      kind: 'p',
                      runs: [
                        'Review minutes, repairs per section, gate escapes, and the component selection distribution. A monoculture shows up as one component taking most sections. A slop pattern shows up as the same critic issue across pages. Neither is a score; both are leads for the catalog.',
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
              id: 'limits-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '05 · What gates cannot prove',
                title: 'The gates cannot prove taste.',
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
          title: 'A page that cannot drift from the product.',
          lead: 'The same component tree embeds live and prerenders static. The integration page shows the binding and the adapter.',
        },
        children: [],
      },
    ],
  },
});

export default safety;
