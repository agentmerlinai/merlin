import { defineNestedSurface } from '@merlin/surface/source';
import { navChildren, navNode } from '../../data/nav.ts';
import { JOURNEYS } from '../../docs/journeys.ts';

/* The docs hub is a collection: four journeys and the top of the tree. It reads
   the generated manifest, so a new document appears here without a second
   list. The card is the unit; a journey links its steps, a document links its
   direct children. */

const labels = (ids: readonly string[]) =>
  ids.map((id) => {
    const node = navNode(id);
    if (!node) throw new Error(`docs surface: journey names unknown route "${id}"`);
    return { label: node.label, href: node.href };
  });

const documents = navChildren('docs');

const journeyCard = (journey: (typeof JOURNEYS)[number], index: number) => ({
  id: `journey-${journey.id}-card`,
  type: 'Card' as const,
  props: { title: journey.label, eyebrow: `Journey ${String(index + 1)}` },
  children: [
    {
      id: `journey-${journey.id}-note`,
      type: 'Prose' as const,
      props: { blocks: [{ kind: 'p', runs: [journey.note] }] },
      children: [],
    },
    {
      id: `journey-${journey.id}-links`,
      type: 'LinkList' as const,
      props: { label: 'Read in order', links: labels(journey.steps) },
      children: [],
    },
  ],
});

const documentCard = (document: (typeof documents)[number]) => {
  /* A leaf document has no sections. An empty LinkList would fail its own
     contract, so the child list appears only when it names something. */
  const children = [
    {
      id: `doc-${document.id}-note`,
      type: 'Prose' as const,
      props: { blocks: [{ kind: 'p', runs: [document.lead ?? `Open ${document.label}.`] }] },
      children: [],
    },
    {
      id: `doc-${document.id}-open`,
      type: 'ButtonLink' as const,
      props: { label: `Open ${document.label}`, href: document.href, variant: 'outline' as const },
      children: [],
    },
    ...(document.children.length === 0
      ? []
      : [
          {
            id: `doc-${document.id}-links`,
            type: 'LinkList' as const,
            props: {
              label: 'Sections',
              links: document.children.map((child) => ({ label: child.label, href: child.href })),
            },
            children: [],
          },
        ]),
  ];
  return {
    id: `doc-${document.id}-card`,
    type: 'Card' as const,
    props: { title: document.label, eyebrow: 'Document' },
    children,
  };
};

export const docs = defineNestedSurface({
  id: 'docs',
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
          eyebrow: 'Merlin documentation',
          title: 'Three layers, one discipline.',
          lead: 'Tokens own the values. The kit owns the components. The surface owns the page. Every layer has one owner, and the build proves the seams.',
        },
        children: [],
      },
      {
        id: 'journeys',
        type: 'Section',
        props: { id: 'journeys' },
        children: [
          {
            id: 'journeys-grid',
            type: 'Grid',
            props: { columns: 2 },
            children: JOURNEYS.map((journey, index) => journeyCard(journey, index) as never),
          },
        ],
        slots: {
          header: [
            {
              id: 'journeys-header',
              type: 'Header',
              props: { level: 2, eyebrow: 'Four ways in', title: 'Start with the boundary you need.' },
              children: [],
            },
          ],
        },
      },
      {
        id: 'map',
        type: 'Section',
        props: { id: 'map' },
        children: [
          {
            id: 'map-grid',
            type: 'Grid',
            props: { columns: 3 },
            children: documents.map((document) => documentCard(document) as never),
          },
        ],
        slots: {
          header: [
            {
              id: 'map-header',
              type: 'Header',
              props: { level: 2, eyebrow: 'The map', title: 'Every document, one level deep.' },
              children: [],
            },
          ],
        },
      },
    ],
  },
});

export default docs;
