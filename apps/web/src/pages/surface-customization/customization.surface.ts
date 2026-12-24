import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface } from '@merlin/surface/source';

/* The customization surface. Every page the kit can express is reachable by a
   declared key at one rung. A key that no rung declares is a compile error,
   never a silent drop. */

const LEVEL_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Level', 'Owner', 'May set', 'May not set'];

const LEVEL_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Kit', 'Code', 'Components, contracts, variants, slots, archetypes, axes', 'Any site value'],
  ['Pack', 'Agent or human', 'Every theme axis', 'Composition'],
  ['Surface', 'Agent', 'Density, motion, layout knobs, section order, archetype', 'Brand hue or palette'],
  ['Section', 'Agent', 'Variant, emphasis, declared density and motion, slots', 'Raw colour, size, font, class'],
  ['Element', 'Agent', 'Text, link, action binding, visibility', 'Layout, style, structure'],
];

const PRECEDENCE: SurfaceComponentProps['NumberedList']['items'] = [
  'Kit defaults: the computed floor. It always exists.',
  'Pack: a named climate. It validates when it is defined.',
  'Surface: composition, density, motion, and order for one page.',
  'Section: the variant, the slots, and the emphasis inside a page.',
  'Element: the text, the link, and the action on one node.',
];

const BRAND_COLUMNS: SurfaceComponentProps['Table']['columns'] = ['Decision', 'Allowed at', 'Rule'];

const BRAND_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Hue, palette, action role', 'Site-global, set by the pack', 'A page may not re-hue the product'],
  ['Density, motion, layout', 'Pack default, surface override', 'Stays inside the declared range'],
  ['Variant, emphasis, slots', 'Section', 'Only variants the contract names'],
  ['Text, link, action, visibility', 'Element', 'No raw value and no class'],
];

const AUTHORING: SurfaceComponentProps['NumberedList']['items'] = [
  'Add or change the contract: when, instead, slots, variants, and a11y.',
  'Implement the component or variant against role tokens only.',
  'Add a showcase and the page specimen.',
  'Run npm run generate; the manifest, routes, counts, and public contract follow.',
];

const WHY_BRAND: SurfaceComponentProps['Prose']['blocks'] = [
  {
    kind: 'p',
    runs: [
      'Brand is a site-wide promise. A page that changes the hue makes the next page a different product and makes review impossible: the reviewer cannot tell a brand change from a page change. Composition, density, motion, and expression are enough to make a page distinct.',
    ],
  },
];

const WHY_PROVENANCE: SurfaceComponentProps['Prose']['blocks'] = [
  {
    kind: 'p',
    runs: [
      'The merge records the winning layer for every leaf. The review packet can say “hue from pack acme; density overridden at section plans.” A value never has two owners, and a reviewer never has to guess where it came from.',
    ],
  },
];

const CONTRACT: SurfaceComponentProps['CodeBlock']['code'] = `{
  "a11y": { "roles": ["list"], "nameFrom": "prop" },
  "behavior": ["Every claim is one list item."],
  "docs": {
    "tier": "page",
    "when": "State two to six parallel claims.",
    "instead": "Use a card for one subject."
  }
}`;

export const customization = defineNestedSurface({
  id: 'surface-customization',
  primaryAction: '/surface/safety/',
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
          eyebrow: 'Customization',
          title: 'Total control inside a declared space.',
          lead: 'Fully customizable does not mean arbitrary CSS. It means every page the kit can express is reachable by declared keys at one level, with no escape hatch.',
        },
        children: [
          {
            id: 'top-badges',
            type: 'Cluster',
            props: { gap: 'tight' },
            children: [
              { id: 'badge-rungs', type: 'Badge', props: { label: 'five rungs', variant: 'primary' }, children: [] },
              { id: 'badge-values', type: 'Badge', props: { label: 'no raw values', variant: 'accent' }, children: [] },
            ],
          },
          {
            id: 'top-cta',
            type: 'CTAGroup',
            props: {
              primary: { label: 'Read safe editing', href: '/surface/safety/' },
              secondary: { label: 'See the design system', href: '/design-system/' },
            },
            children: [],
          },
        ],
      },
      {
        id: 'space',
        type: 'Section',
        props: { id: 'space' },
        children: [
          {
            id: 'space-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'The design space is every page the current kit, tokens, variants, archetypes, and content model can express. It is bounded and total. A key that no rung declares is a compile error, not a silent drop.',
                  ],
                },
              ],
            },
            children: [],
          },
          {
            id: 'space-figure',
            type: 'Diagram',
            props: { id: 'surface-layers' },
            children: [],
            slots: {
              footer: [
                {
                  id: 'space-note',
                  type: 'Prose',
                  props: { blocks: [{ kind: 'p', runs: ['one declared key at each level; no CSS escape'] }] },
                  children: [],
                },
              ],
            },
          },
          {
            id: 'space-table',
            type: 'Table',
            props: {
              label: 'Customization levels',
              columns: LEVEL_COLUMNS,
              rows: LEVEL_ROWS,
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'space-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '01 · The design space',
                title: 'Five rungs, one declared key.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'precedence',
        type: 'Section',
        props: { id: 'precedence' },
        children: [
          {
            id: 'precedence-list',
            type: 'NumberedList',
            props: { label: 'Merge order, least to most specific', items: PRECEDENCE },
            children: [],
          },
          {
            id: 'precedence-why',
            type: 'Disclosure',
            props: { label: 'Why every value carries provenance', meta: 'one owner per leaf' },
            children: [
              {
                id: 'precedence-why-prose',
                type: 'Prose',
                props: { blocks: WHY_PROVENANCE },
                children: [],
              },
            ],
          },
          {
            id: 'precedence-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'The merge engine in ',
                    { code: 'packages/theme/merge.ts' },
                    ' already resolves layers in this order and records the winner. The compiler reuses it; it does not invent a second cascade.',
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
              id: 'precedence-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '02 · Precedence',
                title: 'The most specific layer wins, and says so.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'brand',
        type: 'Section',
        props: { id: 'brand' },
        children: [
          {
            id: 'brand-table',
            type: 'Table',
            props: {
              label: 'Allowed and forbidden overrides',
              columns: BRAND_COLUMNS,
              rows: BRAND_ROWS,
            },
            children: [],
          },
          {
            id: 'brand-why',
            type: 'Disclosure',
            props: { label: 'Why brand stays site-global', meta: 'coherence and review' },
            children: [
              {
                id: 'brand-why-prose',
                type: 'Prose',
                props: { blocks: WHY_BRAND },
                children: [],
              },
            ],
          },
        ],
        slots: {
          header: [
            {
              id: 'brand-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '03 · Brand is global',
                title: 'A page may not re-hue the brand.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'extend',
        type: 'Section',
        props: { id: 'extend' },
        children: [
          {
            id: 'extend-prose',
            type: 'Prose',
            props: {
              blocks: [
                {
                  kind: 'p',
                  runs: [
                    'When a page needs a component, a variant, or an archetype the catalog does not have, the agent files a gap. A human enters the authoring loop. The new piece becomes part of the system for every page, not a local hack.',
                  ],
                },
              ],
            },
            children: [],
          },
          {
            id: 'extend-list',
            type: 'NumberedList',
            props: { label: 'The authoring loop', items: AUTHORING },
            children: [],
          },
          {
            id: 'extend-contract',
            type: 'CodeBlock',
            props: { code: CONTRACT, language: 'json' },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'extend-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '04 · The authoring loop',
                title: 'New vocabulary is code, not a prompt.',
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
          title: 'The boundary is the product.',
          lead: 'A design space is only useful if the agent cannot leave it. The safety page shows the locks and the section review.',
        },
        children: [],
      },
    ],
  },
});

export default customization;
