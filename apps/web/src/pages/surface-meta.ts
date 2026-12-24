/* The surface document's section lists. One array per page feeds the rail, the
   search index, and the page body, so a label cannot point at a block the page
   does not render. */

export type SurfaceSectionMeta = { id: string; label: string };

export const SURFACE_THESIS_SECTIONS: SurfaceSectionMeta[] = [
  { id: 'gap', label: 'The gap' },
  { id: 'idea', label: 'The idea' },
  { id: 'value', label: 'What changes' },
  { id: 'scope', label: 'The scope' },
  { id: 'proof', label: 'The proof' },
];

export const SURFACE_ARCHITECTURE_SECTIONS: SurfaceSectionMeta[] = [
  { id: 'sources', label: 'Source layers' },
  { id: 'pipeline', label: 'One pipeline' },
  { id: 'invariants', label: 'Invariants' },
  { id: 'labor', label: 'Division of labor' },
  { id: 'artifacts', label: 'Artifacts' },
];

export const SURFACE_CUSTOMIZATION_SECTIONS: SurfaceSectionMeta[] = [
  { id: 'space', label: 'The design space' },
  { id: 'precedence', label: 'Precedence' },
  { id: 'brand', label: 'Brand is global' },
  { id: 'extend', label: 'The authoring loop' },
];

export const SURFACE_SAFETY_SECTIONS: SurfaceSectionMeta[] = [
  { id: 'boundary', label: 'The edit boundary' },
  { id: 'laws', label: 'The laws' },
  { id: 'islands', label: 'Islands' },
  { id: 'review', label: 'Section review' },
  { id: 'limits', label: 'What gates cannot prove' },
];

export const SURFACE_INTEGRATION_SECTIONS: SurfaceSectionMeta[] = [
  { id: 'abi', label: 'The React ABI' },
  { id: 'stops', label: 'Two stop points' },
  { id: 'adapter', label: 'The adapter' },
  { id: 'embed', label: 'Embed a surface' },
];

export const SURFACE_MILESTONE_SECTIONS: SurfaceSectionMeta[] = [
  { id: 'slices', label: 'Slices' },
  { id: 'demo', label: 'The demo' },
  { id: 'non-goals', label: 'Non-goals' },
  { id: 'risks', label: 'Risks' },
];
