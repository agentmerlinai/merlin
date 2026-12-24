/* eslint-disable @typescript-eslint/no-deprecated -- `link` is a catalog run key; the rule mistakes it for String.prototype.link. */
import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface, type NestedElement } from '@merlin/surface/source';
import type { Part, Prop } from '../../docs/model.ts';
import { CATALOG, entryFor, hrefFor, manifestFor, TIERS, type CatalogEntry } from '../design-system/catalog-model.ts';
import { paragraph } from '../../surfaces/inline.ts';

/* One surface per component. The specimen and the contract are the same
   object, sliced by question: what it looks like, what it accepts, how it is
   built, where it yields, and what it promises. */

const variantNote = (variants: Record<string, string[]> = {}) =>
  Object.entries(variants).map(([group, values]) => `${group}: ${values.join(' · ')}`).join(' — ');

const propRows = (props: Prop[]): SurfaceComponentProps['Table']['rows'] =>
  props.map((prop) => [
    { code: `${prop.name}${prop.optional ? '?' : ''}` },
    { code: prop.type },
  ]);

const propsBlock = (label: string, props: Prop[]): SurfaceComponentProps['Table'] => ({
  label,
  columns: ['Prop', 'Type'],
  rows: propRows(props),
  size: 'sm',
  surface: 'none',
});

const partNode = (id: string, part: Part, index: number): NestedElement => {
  const partId = `part-${String(index)}`;
  const bodyId = `${partId}-body`;
  return {
    id: partId,
    type: 'Disclosure' as const,
    props: {
      label: part.name,
      ...(variantNote(part.variants) ? { meta: variantNote(part.variants) } : {}),
    },
    children: [
      part.props.length > 0
        ? {
            id: bodyId,
            type: 'Table' as const,
            props: propsBlock(`${id} ${part.name} props`, part.props),
            children: [],
          }
        : {
            id: bodyId,
            type: 'Prose' as const,
            props: { blocks: [paragraph('No props.')] },
            children: [],
          },
    ],
  };
};

const listOrNone = (values: readonly string[]) => (values.length === 0 ? 'None.' : values.join(' · '));

const root = (entry: CatalogEntry): NestedElement => {
  const component = manifestFor(entry.id);
  const tier = TIERS.find((item) => item.id === entry.tier);
  if (!tier) throw new Error(`component surface: ${entry.id} names unknown tier "${entry.tier}"`);

  const variants = variantNote(component.variants);
  const parts = component.parts.map((part, index) => partNode(entry.id, part, index));

  return {
    id: 'page',
    type: 'PageFrame' as const,
    props: {},
    children: [
      {
        id: 'top',
        type: 'PageHeader' as const,
        props: {
          id: 'top',
          level: 1,
          spacing: 'hero',
          title: entry.title,
          lead: entry.when,
        },
        children: [
          {
            id: 'top-back',
            type: 'Prose' as const,
            props: {
              blocks: [{
                kind: 'p',
                runs: [{ link: { href: tier.href, text: `← All ${tier.label.toLowerCase()}` } }],
              }],
            },
            children: [],
          },
        ],
      },
      {
        id: 'overview',
        type: 'DocBlock' as const,
        props: { id: 'overview', title: 'Specimen', variant: 'component' },
        children: [
          {
            id: 'overview-specimen',
            type: 'Specimen' as const,
            props: { id: entry.id },
            children: [],
          },
          ...(entry.instead
            ? [
                {
                  id: 'overview-instead',
                  type: 'DefinitionList' as const,
                  props: { label: 'Choose instead', items: [{ term: 'Choose instead', detail: entry.instead }] },
                  children: [],
                },
              ]
            : []),
          {
            id: 'overview-note',
            type: 'Prose' as const,
            props: {
              blocks: [paragraph('Props, parts, and seams are read from the source; nothing on this page is typed by hand.')],
            },
            children: [],
          },
        ],
      },
      {
        id: 'props',
        type: 'DocBlock' as const,
        props: { id: 'props', title: 'Props', variant: 'component' },
        children: [
          ...(variants
            ? [
                {
                  id: 'props-variants',
                  type: 'Prose' as const,
                  props: { blocks: [paragraph(variants)] },
                  children: [],
                },
              ]
            : []),
          ...(component.props.length > 0
            ? [
                {
                  id: 'props-table',
                  type: 'Table' as const,
                  props: propsBlock(`${entry.id} props`, component.props),
                  children: [],
                },
              ]
            : [
                {
                  id: 'props-none',
                  type: 'Prose' as const,
                  props: { blocks: [paragraph('No props.')] },
                  children: [],
                },
              ]),
        ],
      },
      {
        id: 'parts',
        type: 'DocBlock' as const,
        props: { id: 'parts', title: 'Parts', variant: 'component' },
        children: component.parts.length > 0
          ? parts
          : [
              {
                id: 'parts-none',
                type: 'Prose' as const,
                props: { blocks: [paragraph('No parts.')] },
                children: [],
              },
            ],
      },
      {
        id: 'seams',
        type: 'DocBlock' as const,
        props: { id: 'seams', title: 'Seams', variant: 'component' },
        children: [
          {
            id: 'seam-list',
            type: 'DefinitionList' as const,
            props: {
              label: `${entry.title} seams`,
              variant: 'term',
              items: [
                { term: 'Public tokens', detail: listOrNone(component.seams.public) },
                { term: 'Private tokens', detail: listOrNone(component.seams.private) },
                { term: 'Inherits', detail: listOrNone(component.inherits) },
                { term: 'As child', detail: component.asChild ? 'Supported. The recipe moves onto one child element.' : 'Not supported.' },
                { term: 'Sheet', detail: component.sheet ?? 'None.' },
              ],
            },
            children: [],
          },
        ],
      },
      {
        id: 'accessibility',
        type: 'DocBlock' as const,
        props: { id: 'accessibility', title: 'Accessibility', variant: 'component' },
        children: [
          {
            id: 'accessibility-note',
            type: 'Prose' as const,
            props: { blocks: [paragraph(entry.a11y)] },
            children: [],
          },
          {
            id: 'accessibility-table',
            type: 'Table' as const,
            props: {
              label: `${entry.title} accessibility`,
              columns: ['Property', 'Value'],
              rows: [
                ['Roles', { code: listOrNone(component.contract.a11y.roles) }],
                ['Keyboard', { code: listOrNone(component.contract.a11y.keyboard) }],
                ['Name from', component.contract.a11y.nameFrom],
              ],
              size: 'sm',
            },
            children: [],
          },
          ...(component.contract.behavior.length > 0
            ? [
                {
                  id: 'accessibility-behavior',
                  type: 'Prose' as const,
                  props: {
                    blocks: [{ kind: 'ul' as const, items: component.contract.behavior.map((line) => [line]) }],
                  },
                  children: [],
                },
              ]
            : []),
        ],
      },
      {
        id: 'related',
        type: 'DocBlock' as const,
        props: { id: 'related', title: 'Related', variant: 'component' },
        children: [
          ...(entry.related.length > 0
            ? [
                {
                  id: 'related-links',
                  type: 'LinkList' as const,
                  props: {
                    label: 'Related',
                    links: entry.related.map((id) => ({ label: entryFor(id).title, href: hrefFor(id) })),
                  },
                  children: [],
                },
              ]
            : []),
          ...(entry.referencedBy.length > 0
            ? [
                {
                  id: 'referenced-links',
                  type: 'LinkList' as const,
                  props: {
                    label: 'Referenced by',
                    links: entry.referencedBy.map((id) => ({ label: entryFor(id).title, href: hrefFor(id) })),
                  },
                  children: [],
                },
              ]
            : []),
          {
            id: 'related-tier',
            type: 'ButtonLink' as const,
            props: {
              label: `Every ${tier.label.toLowerCase()} component`,
              href: tier.href,
              variant: 'outline',
            },
            children: [],
          },
        ],
      },
    ],
  };
};

const componentSurface = (entry: CatalogEntry) => {
  const tier = TIERS.find((item) => item.id === entry.tier);
  if (!tier) throw new Error(`component surface: ${entry.id} names unknown tier "${entry.tier}"`);
  return defineNestedSurface({
    id: `design-system-components-${entry.id}`,
    primaryAction: tier.href,
    frame: 'document',
    root: root(entry),
  });
};

export const componentSurfaces = CATALOG.map(componentSurface);

export const surfaces = componentSurfaces;
