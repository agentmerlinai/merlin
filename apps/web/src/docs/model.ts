/* The one typed view of the generated model. Pages import this module, never
   a theme or kit registry. Every alias derives from the model builder, so the
   generator stays the single owner of the shape. The raw import keeps
   TypeScript from inferring a literal type for a 100 KB JSON document. */

import raw from '@merlin/provider-merlin/model.json' with { type: 'json' };
import type { Model as GeneratedModel } from '@merlin/engine';
import type { MerlinFacts } from '@merlin/provider-merlin';

export type Model = GeneratedModel;
export type Merlin = MerlinFacts;
export type Axis = MerlinFacts['axes']['config'][number];
export type ComponentEntry = MerlinFacts['components'][number];
export type Prop = ComponentEntry['props'][number];
export type Part = ComponentEntry['parts'][number];
export type ComponentDocs = NonNullable<ComponentEntry['contract']['docs']>;
export type Rule = MerlinFacts['rules'][keyof MerlinFacts['rules']];
export type Pack = MerlinFacts['packs'][number];
export type IconKit = MerlinFacts['iconKits'][number];
export type Fonts = MerlinFacts['fonts'];
export type Seam = MerlinFacts['system']['seams'][number];
export type System = MerlinFacts['system'];
export type Provenance = Model['provenance'][number];

/* A plain JSON import keeps this module loadable by the surface compiler under
   Node and by Vite. The cast names the generated shape once. */
export const MODEL = raw as unknown as Model;
export const MERLIN = MODEL.facts['merlin'] as unknown as Merlin;
