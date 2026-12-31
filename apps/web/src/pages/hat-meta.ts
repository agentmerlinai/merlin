import type { RuntimeSectionMeta } from './runtime-meta';

/* Section list for the top-level Hat document: feeds search index labels
   and matches the Section ids in hat/hat.surface.ts. */
export const HAT_SECTIONS: RuntimeSectionMeta[] = [
  { id: 'thesis', label: 'Product thesis' },
  { id: 'merlin-fit', label: 'Hat in Merlin' },
  { id: 'layers', label: 'Layers' },
  { id: 'step', label: 'Step and outcomes' },
  { id: 'contracts', label: 'Contracts' },
  { id: 'compose', label: 'Composition' },
  { id: 'durability', label: 'Durability' },
  { id: 'telemetry', label: 'Telemetry' },
  { id: 'scope', label: 'Scope' },
];
