/* The diagrams page section list. One array feeds the rail, the search index,
   and the page body, so a label cannot point at a block the page does not
   render. */

export type DiagramSectionMeta = { id: string; label: string };

export const DIAGRAMS_SECTIONS: DiagramSectionMeta[] = [
  { id: 'compiled', label: 'Compiled' },
  { id: 'vocabulary', label: 'Vocabulary' },
  { id: 'structure', label: 'Structure' },
  { id: 'rendering', label: 'Rendering' },
  { id: 'truth', label: 'Truth' },
  { id: 'reference', label: 'Reference' },
];
