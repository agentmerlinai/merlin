/* eslint-disable @typescript-eslint/no-deprecated -- `link` is a catalog run key; the rule mistakes it for String.prototype.link. */
import { defineNestedSurface } from '@merlin/surface/source';
import { REFERENCE_DOMAINS } from '../design-system/reference-meta.ts';
import { paragraph } from '../../surfaces/inline.ts';

/* The reference index is one card per domain. Each card keeps the domain id as
   an anchor, so `/design-system/reference/#values` still lands where a reader
   expects. The section links are the domain's own list, not a second copy. */

const domainCard = (domain: (typeof REFERENCE_DOMAINS)[number]) => ({
  id: `domain-${domain.id}`,
  type: 'Card' as const,
  props: { id: domain.id, title: domain.label, titleAs: 'h2' as const },
  children: [
    {
      id: `domain-${domain.id}-lead`,
      type: 'Prose' as const,
      props: { blocks: [paragraph(domain.lead)] },
      children: [],
    },
    {
      id: `domain-${domain.id}-links`,
      type: 'LinkList' as const,
      props: {
        label: 'Sections',
        links: domain.sections.map((section) => ({
          label: section.label,
          href: `${domain.href}#${section.id}`,
        })),
      },
      children: [],
    },
    {
      id: `domain-${domain.id}-open`,
      type: 'ButtonLink' as const,
      props: { label: `Open ${domain.label.toLowerCase()}`, href: domain.href, variant: 'outline' as const },
      children: [],
    },
  ],
});

export const reference = defineNestedSurface({
  id: 'design-system-reference',
  primaryAction: '/design-system/',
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
          title: 'The sheet, unfolded.',
          lead: 'Six domains, one source. Every table reads the registry, the contract, or the rule that the build reads.',
        },
        children: [
          {
            id: 'top-back',
            type: 'Prose',
            props: {
              blocks: [{
                kind: 'p',
                runs: [{ link: { href: '/design-system/', text: '← Back to the story' } }],
              }],
            },
            children: [],
          },
        ],
      },
      {
        id: 'domains',
        type: 'Grid',
        props: { id: 'domains', columns: 2 },
        children: REFERENCE_DOMAINS.map((domain) => domainCard(domain) as never),
      },
    ],
  },
});

export default reference;
