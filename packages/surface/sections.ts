import type { SurfaceDefinition } from './source.ts';

/* The page rail is a projection of the surface, not a second list. A top-level
   Section contributes its id and the label of the Header in its header slot.
   The numeric index is presentation; the rail reads the name after it. */

export type SurfaceSection = { readonly id: string; readonly label: string };

const INDEX = /^\d+\s*·\s*/;

export function sectionLabel(eyebrow: string | undefined, title: string, id: string): string {
  /* `id` is part of the public rail contract; the label ignores it. */
  id satisfies string;
  return (eyebrow ?? title).replace(INDEX, '');
}

export function surfaceSections(definition: SurfaceDefinition): SurfaceSection[] {
  const { source } = definition;
  const root = source.elements[source.root];
  return (root?.children ?? []).flatMap((id) => {
    const element = source.elements[id];
    if (element?.type === 'DocBlock') return [{ id: element.props.id, label: element.props.title }];
    if (element?.type !== 'Section') return [];
    const headerId = element.slots?.header?.[0];
    const header = headerId ? source.elements[headerId] : undefined;
    const label =
      header?.type === 'Header'
        ? sectionLabel(header.props.eyebrow, header.props.title, element.props.id)
        : element.props.id;
    return [{ id: element.props.id, label }];
  });
}
