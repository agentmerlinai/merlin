/* The catalog metadata a surface can read. Node-safe on purpose: the surface
   compiler imports this module under tsx, so it reads the generated model and
   never the showcase glob. The showcase registry is a separate React module. */

import { kebab } from '@merlin/ui/contract';
import { MERLIN, type ComponentEntry } from '../../docs/model.ts';
import { TIERS } from '../../docs/tiers.ts';

export { TIERS };
export type Tier = (typeof TIERS)[number];
export type TierId = 'blocks' | 'structures' | 'compositions' | 'page';

export type CatalogEntry = {
  id: string;
  title: string;
  description: string;
  tier: TierId;
  order: number;
  when: string;
  instead?: string;
  a11y: string;
  related: string[];
  referencedBy: string[];
  href: string;
};

const details = (component: ComponentEntry) => {
  const docs = component.contract.docs;
  if (!docs) throw new Error(`catalog: ${component.name} is missing contract.docs`);
  return docs;
};

const entries: CatalogEntry[] = MERLIN.components
  .map((component) => {
    const docs = details(component);
    const id = kebab(component.name);
    return {
      id,
      title: component.name,
      description: docs.when,
      tier: docs.tier as TierId,
      order: docs.order,
      when: docs.when,
      ...(docs.instead ? { instead: docs.instead } : {}),
      a11y: docs.a11y,
      related: docs.related ?? [],
      referencedBy: [],
      href: `/design-system/components/${id}/`,
    };
  })
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

for (const entry of entries) {
  entry.referencedBy = entries
    .filter((other) => other.related.includes(entry.id))
    .map((other) => other.id);
}

export const CATALOG: CatalogEntry[] = entries;

export const byTier = (tier: TierId) => CATALOG.filter((entry) => entry.tier === tier);

export const countLabel = (count: number) =>
  `${String(count)} ${count === 1 ? 'component' : 'components'}`;

export const entryFor = (id: string): CatalogEntry => {
  const entry = CATALOG.find((item) => item.id === id);
  if (!entry) throw new Error(`catalog: unknown component "${id}"`);
  return entry;
};

export const hrefFor = (id: string) => entryFor(id).href;

const manifest = new Map(MERLIN.components.map((component) => [kebab(component.name), component]));

export const manifestFor = (id: string): ComponentEntry => {
  const entry = manifest.get(id);
  if (!entry) throw new Error(`catalog: no contract for "${id}"`);
  return entry;
};
