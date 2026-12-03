/* The catalog joins the discovered showcases to the generated contract model.
   Neither side is a hand list: a component cannot ship without a specimen or a
   specimen without a component. `docs.order` is authored next to the contract,
   so the reading order follows the component, not the file name. */

import type { ReactNode } from 'react';
import { MODEL, type ComponentEntry } from '../../docs/model';
import { TIERS } from '../../docs/tiers.mjs';
import { DETAILS } from './catalog-data.mjs';

export type Showcase = {
  id: string;
  title: string;
  description: string;
  render: () => ReactNode;
};

export type TierId = 'blocks' | 'structures' | 'compositions';

export type CatalogEntry = Showcase & {
  tier: TierId;
  order: number;
  when: string;
  instead?: string;
  a11y: string;
  related: string[];
  href: string;
  referencedBy: string[];
};

const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

const isShowcase = (value: unknown): value is Showcase => {
  const candidate = value as Showcase;
  return typeof candidate?.id === 'string' && typeof candidate.render === 'function';
};

const modules = import.meta.glob('./showcases/*.tsx', { eager: true }) as Record<
  string,
  Record<string, unknown>
>;

export const showcases = Object.values(modules)
  .flatMap((module) => Object.values(module))
  .filter(isShowcase);

const problems = () => {
  const ids = showcases.map((showcase) => showcase.id);
  const known = Object.keys(DETAILS);
  return [
    ...(new Set(ids).size === ids.length ? [] : ['a showcase id repeats']),
    ...ids.filter((id) => !DETAILS[id]).map((id) => `${id}: showcase has no component detail`),
    ...known.filter((id) => !ids.includes(id)).map((id) => `${id}: component has no showcase`),
  ];
};

const problemsFound = problems();
if (problemsFound.length > 0) throw new Error(`catalog:\n${problemsFound.join('\n')}`);

export { TIERS };
export type Tier = (typeof TIERS)[number];

const entries: CatalogEntry[] = showcases
  .map((showcase) => ({
    ...showcase,
    ...DETAILS[showcase.id],
    href: `/design-system/components/${showcase.id}/`,
    referencedBy: [],
  }))
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

/* A component's backlinks are the inverse of the authored `related` edges, so
   the page cannot list a component that does not name it. */
for (const entry of entries) {
  entry.referencedBy = entries
    .filter((other) => other.related.includes(entry.id))
    .map((other) => other.id);
}

export const CATALOG: CatalogEntry[] = entries;

export const byTier = (tier: TierId) => CATALOG.filter((entry) => entry.tier === tier);

export const countLabel = (count: number) =>
  `${count} ${count === 1 ? 'component' : 'components'}`;

export const entryFor = (id: string): CatalogEntry => {
  const entry = CATALOG.find((item) => item.id === id);
  if (!entry) throw new Error(`catalog: unknown component "${id}"`);
  return entry;
};

export const hrefFor = (id: string) => entryFor(id).href;

/* The definition the prop table and the seams section read. One lookup for the
   whole page, so the markup and the contract cannot disagree. */
const manifest = new Map(MODEL.components.map((component) => [kebab(component.name), component]));

export const manifestFor = (id: string): ComponentEntry => {
  const entry = manifest.get(id);
  if (!entry) throw new Error(`catalog: no contract for "${id}"`);
  return entry;
};
