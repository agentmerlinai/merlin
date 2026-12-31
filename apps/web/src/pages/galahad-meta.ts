import type { RuntimeSectionMeta } from './runtime-meta';

/* Section list for the top-level Galahad document: feeds search index labels
   and matches the Section ids in galahad/galahad.surface.ts. */
export const GALAHAD_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'thesis', label: 'Product thesis' },
  { id: 'merlin-fit', label: 'Galahad in Merlin' },
  { id: 'layers', label: 'Layers' },
  { id: 'step', label: 'Run and outcomes' },
  { id: 'contracts', label: 'Contracts' },
  { id: 'compose', label: 'Composition' },
  { id: 'durability', label: 'Durability' },
  { id: 'telemetry', label: 'Telemetry' },
  { id: 'scope', label: 'Scope' },
];
