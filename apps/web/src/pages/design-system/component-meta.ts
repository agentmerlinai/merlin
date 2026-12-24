/* The component page's sections. The page renders one block per entry and
   passes the same array to the shell rail and the search index. */

export type ComponentSection = { id: string; label: string };

export const COMPONENT_SECTIONS: ComponentSection[] = [
  { id: 'overview', label: 'Specimen' },
  { id: 'props', label: 'Props' },
  { id: 'parts', label: 'Parts' },
  { id: 'seams', label: 'Seams' },
  { id: 'accessibility', label: 'Accessibility' },
  { id: 'related', label: 'Related' },
];
