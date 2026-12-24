import { defineNestedSurface } from '@merlin/surface/source';
import { byTier, countLabel, TIERS, type CatalogEntry, type Tier } from './catalog-model.ts';

/* The catalog is a collection: one hub over four tiers, and one surface per
   tier. The card is the unit and its id is the component id, so the tier page
   keeps every old `tier/#component` address. */

const backLink = (label: string, href: string) => ({
  kind: 'p' as const,
  runs: [{ link: { href, text: label } }],
});

const card = (entry: CatalogEntry, mode: 'catalog' | 'tier') => ({
  id: mode === 'catalog' ? `card-${entry.id}` : entry.id,
  type: 'CardLink' as const,
  props: {
    ...(mode === 'tier' ? { id: entry.id } : {}),
    title: entry.title,
    note: mode === 'tier' ? entry.when : entry.description,
    href: entry.href,
  },
  children: [],
});

const hubSection = (tier: Tier) => ({
  id: tier.id,
  type: 'Section' as const,
  props: { id: tier.id },
  children: [
    {
      id: `${tier.id}-grid`,
      type: 'Grid' as const,
      props: { columns: 3 },
      children: byTier(tier.id).map((entry) => card(entry, 'catalog') as never),
    },
  ],
  slots: {
    header: [
      {
        id: `${tier.id}-header`,
        type: 'Header' as const,
        props: {
          level: 2,
          eyebrow: countLabel(byTier(tier.id).length),
          title: tier.label,
          lead: `${tier.lead} ${tier.detail}`,
        },
        children: [],
      },
    ],
  },
});

export const catalogHub = defineNestedSurface({
  id: 'design-system-components',
  primaryAction: '/design-system/components/blocks/',
  frame: 'document',
  root: {
    id: 'frame',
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
          title: 'Every piece, one level at a time.',
          lead: 'Blocks, structures, compositions, and page pieces. Each card names the job; each tier page shows the live component and its rules.',
        },
        children: [
          {
            id: 'top-cta',
            type: 'ButtonLink',
            props: { label: 'Start with blocks', href: '/design-system/components/blocks/' },
            children: [],
          },
          {
            id: 'top-back',
            type: 'Prose',
            props: { blocks: [backLink('← Back to the story', '/design-system/')] },
            children: [],
          },
        ],
      },
      ...TIERS.map((tier) => hubSection(tier) as never),
    ],
  },
});

const tierSurface = (tier: Tier) => {
  const entries = byTier(tier.id);
  return defineNestedSurface({
    id: `design-system-components-${tier.id}`,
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
            title: tier.label,
            lead: `${tier.lead} ${tier.detail}`,
          },
          children: [
            {
              id: 'top-back',
              type: 'Prose',
              props: { blocks: [backLink('← All components', '/design-system/components/')] },
              children: [],
            },
          ],
        },
        {
          id: 'index',
          type: 'Grid',
          props: { id: 'index', columns: 3 },
          children: entries.map((entry) => card(entry, 'tier') as never),
        },
      ],
    },
  });
};

export const catalogTiers = TIERS.map(tierSurface);

export const surfaces = [catalogHub, ...catalogTiers];
