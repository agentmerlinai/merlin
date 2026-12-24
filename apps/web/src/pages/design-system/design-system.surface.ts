/* eslint-disable @typescript-eslint/no-deprecated -- `link` is a catalog run key; the rule mistakes it for String.prototype.link. */
import { defineNestedSurface } from '@merlin/surface/source';
import { PILLARS } from '../../docs/pillars.ts';
import { MERLIN } from '../../docs/model.ts';
import { TIERS } from './catalog-model.ts';
import { byTier, countLabel } from './catalog-model.ts';
import { paragraph } from '../../surfaces/inline.ts';

/* The story is a surface, not a set of page sections. Each act owns one
   question; the model supplies every fact, the catalog supplies every mark.
   Only the registered specimens paint a component. */

const DRIFT = [
  {
    title: 'A copied button.',
    body: 'Focus, contrast, and dark mode leave with the copy. The value loses its owner.',
  },
  {
    title: 'A new brand.',
    body: 'A find-and-replace becomes a fork. No named knob exists to move.',
  },
  {
    title: 'An agent writes UI.',
    body: 'It cannot see your tokens or your seams, so it invents both.',
  },
  {
    title: 'The docs move on.',
    body: 'The page describes a system the code no longer is, and nothing fails.',
  },
];

const RULES = [
  {
    title: 'Accessible by construction.',
    body: 'Focus is a token. Contrast is solved. Motion has an off switch.',
    href: '/design-system/reference/values/#accessibility',
  },
  {
    title: 'Adapt at the seam you own.',
    body: 'Every seam is a named API with a validator. Raw CSS has none.',
    href: '/design-system/reference/customize/#overrides',
  },
  {
    title: 'Boring blocks, rich compositions.',
    body: 'Small pieces stay predictable. Compositions carry the product.',
    href: '/design-system/components/',
  },
  {
    title: 'One owner, one sheet.',
    body: 'A value lives in one registry. The sheet is its output.',
    href: '/design-system/reference/values/#tokens',
  },
  {
    title: 'Roles, not hexes.',
    body: 'Components read semantic roles. No component holds a colour.',
    href: '/design-system/reference/values/#colour',
  },
  {
    title: 'Generated, not transcribed.',
    body: 'The analyzer reads the source. The manifest and these pages are its output.',
    href: '/design-system/components/',
  },
];

const FACTS = [
  {
    title: 'Computed colour.',
    body: 'OKLCH ramps, a contrast solve for CTA text, and one role for both themes.',
  },
  {
    title: 'One scale.',
    body: 'Type, space, density, and corners come from tokens, not local values.',
  },
  {
    title: 'Parsed contracts.',
    body: 'Props, variants, and parts come from the source. A prop the code lacks cannot reach the page.',
  },
];

const FLOW = MERLIN.system.flow;
const PRECEDENCE = MERLIN.system.precedence.slice(0, 5);

const tierCard = (tier: (typeof TIERS)[number]) => ({
  id: `kit-${tier.id}`,
  type: 'Card' as const,
  props: { id: `kit-${tier.id}`, title: tier.label, eyebrow: countLabel(byTier(tier.id).length) },
  children: [
    {
      id: `kit-${tier.id}-specimen`,
      type: 'Specimen' as const,
      props: { id: `story-${tier.id}`, frame: 'bare' as const },
      children: [],
    },
    {
      id: `kit-${tier.id}-lead`,
      type: 'Prose' as const,
      props: { blocks: [paragraph(tier.lead)] },
      children: [],
    },
    {
      id: `kit-${tier.id}-open`,
      type: 'ButtonLink' as const,
      props: { label: `Open ${tier.label.toLowerCase()}`, href: tier.href, variant: 'outline' as const },
      children: [],
    },
  ],
});

export const designSystem = defineNestedSurface({
  id: 'design-system',
  primaryAction: '/design-system/components/',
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
          title: 'A design system agents can change safely.',
          lead: 'Designed knobs. One owner per value. A build that proves the pages against the code.',
        },
        children: [
          {
            id: 'top-badges',
            type: 'Cluster',
            props: { gap: 'tight' },
            children: [
              { id: 'badge-designed', type: 'Badge', props: { label: PILLARS[0]?.label ?? 'Designed', variant: 'primary' }, children: [] },
              { id: 'badge-owned', type: 'Badge', props: { label: PILLARS[1]?.label ?? 'One owner', variant: 'accent' }, children: [] },
              { id: 'badge-proven', type: 'Badge', props: { label: PILLARS[2]?.label ?? 'Proven', variant: 'success', dot: true }, children: [] },
            ],
          },
          {
            id: 'top-cta',
            type: 'CTAGroup',
            props: {
              primary: { label: 'See the kit', href: '/design-system/components/' },
              secondary: { label: 'Read the reference', href: '/design-system/reference/' },
            },
            children: [],
          },
        ],
      },
      {
        id: 'problem',
        type: 'Section',
        props: { id: 'problem' },
        children: [
          {
            id: 'problem-drift',
            type: 'FeatureGroup',
            props: { label: 'Four failure modes', items: DRIFT, columns: 2 },
            children: [],
          },
          {
            id: 'problem-promise',
            type: 'DefinitionList',
            props: {
              label: 'The promise',
              variant: 'metric',
              items: PILLARS.map((pillar) => ({ term: pillar.label, detail: pillar.line })),
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'problem-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '01 · The problem',
                title: 'Agent interfaces drift.',
                lead: 'A copy starts small. Then the details diverge.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'principles',
        type: 'Section',
        props: { id: 'principles' },
        children: [
          {
            id: 'principles-list',
            type: 'LinkList',
            props: {
              label: 'Six rules, three properties',
              links: RULES.map((rule) => ({ label: rule.title, href: rule.href, note: rule.body })),
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'principles-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '02 · Principles',
                title: 'Six rules, three properties.',
                lead: 'Designed to change. One owner per value. Proven by the build. Each row links to its proof.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'approach',
        type: 'Section',
        props: { id: 'approach' },
        children: [
          {
            id: 'approach-flow',
            type: 'NumberedList',
            props: {
              label: 'Token path',
              items: FLOW.map((step) => `${step.title}. ${step.body}`),
            },
            children: [],
          },
          {
            id: 'approach-lab',
            type: 'Card',
            props: { title: 'Move a hue.', eyebrow: 'Live lab' },
            children: [
              {
                id: 'approach-lab-copy',
                type: 'Prose',
                props: { blocks: [paragraph('Every role, surface, focus ring, and state recomputes. The corner preset also reshapes the rail marker.')] },
                children: [],
              },
              { id: 'approach-lab-island', type: 'Mount', props: { island: 'lab' }, children: [] },
              { id: 'approach-rail', type: 'Specimen', props: { id: 'reference-rail', frame: 'bare' }, children: [] },
            ],
          },
          {
            id: 'approach-facts',
            type: 'FeatureGroup',
            props: { label: 'Three properties', items: FACTS, columns: 3 },
            children: [],
          },
          {
            id: 'approach-link',
            type: 'Prose',
            props: {
              blocks: [{
                kind: 'p',
                runs: [{ link: { href: '/design-system/reference/', text: 'Where every value comes from →' } }],
              }],
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'approach-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '03 · How it works',
                title: 'Two hues in. One computed sheet out.',
                lead: 'Registries feed one engine. The engine writes the sheet. The analyzer writes the contract. These pages read both.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'kit',
        type: 'Section',
        props: { id: 'kit' },
        children: [
          {
            id: 'kit-grid',
            type: 'Grid',
            props: { columns: 4 },
            children: TIERS.map((tier) => tierCard(tier) as never),
          },
          {
            id: 'kit-link',
            type: 'Prose',
            props: {
              blocks: [{
                kind: 'p',
                runs: [{ link: { href: '/design-system/components/', text: 'All components →' } }],
              }],
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'kit-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: '04 · The kit',
                title: 'Blocks, structures, compositions, pages.',
                lead: `${String(TIERS.length)} levels. Each level adds one kind of decision, and every page below is generated from the parsed contract.`,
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
            id: 'extend-table',
            type: 'NumberedList',
            props: {
              label: 'Override ladder',
              items: PRECEDENCE.map((step) => `${step.level} · ${step.example}`),
            },
            children: [],
          },
          {
            id: 'extend-note',
            type: 'Prose',
            props: {
              blocks: [paragraph('Raw CSS is the last resort. The full ladder, every validator, and every guard are in the reference.')],
            },
            children: [],
          },
          {
            id: 'extend-link',
            type: 'Prose',
            props: {
              blocks: [{
                kind: 'p',
                runs: [{ link: { href: '/design-system/reference/seams/#extension-points', text: 'Every seam, with its guard →' } }],
              }],
            },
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
                eyebrow: '05 · Change it',
                title: 'Change one owner, not the copy.',
                lead: 'Each rung owns less than the one above it, and each rung has a validator. Raw CSS has none.',
              },
              children: [],
            },
          ],
        },
      },
      {
        id: 'next',
        type: 'Section',
        props: { id: 'next' },
        children: [
          {
            id: 'next-cta',
            type: 'CTAGroup',
            props: {
              primary: { label: 'Read the reference', href: '/design-system/reference/' },
              secondary: { label: 'See the proof', href: '/design-system/reference/operating/' },
            },
            children: [],
          },
        ],
        slots: {
          header: [
            {
              id: 'next-header',
              type: 'Header',
              props: {
                level: 2,
                eyebrow: 'Next',
                title: 'Every claim here has a gate.',
                lead: 'The reference is generated from the same registries the build reads. A stale value, page, or claim fails it.',
              },
              children: [],
            },
          ],
        },
      },
    ],
  },
});

export default designSystem;
