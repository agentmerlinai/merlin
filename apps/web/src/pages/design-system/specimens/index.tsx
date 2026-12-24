import type { ReactNode } from 'react';
import { CATALOG } from '../catalog-model.ts';
import { REFERENCE_SPECIMENS } from './reference.tsx';

/* One registry joins two kinds of specimen: the component showcase that names
   a catalog id, and the design-system sample that paints a model value. The
   surface selects either by id. A missing pair fails at load, so a new
   component cannot ship without a specimen. */

type Showcase = {
  id: string;
  render: () => ReactNode;
};

const isShowcase = (value: unknown): value is Showcase => {
  if (value === null || typeof value !== 'object') return false;
  const candidate = value as { id?: unknown; render?: unknown };
  return typeof candidate.id === 'string' && typeof candidate.render === 'function';
};

const modules = import.meta.glob<Record<string, unknown>>('../showcases/*.tsx', { eager: true });

const showcases = Object.values(modules)
  .flatMap((module) => Object.values(module))
  .filter(isShowcase);

const ids = showcases.map((showcase) => showcase.id);
const problems = [
  ...(new Set(ids).size === ids.length ? [] : ['a showcase id repeats']),
  ...ids.filter((id) => !CATALOG.some((entry) => entry.id === id)).map((id) => `${id}: showcase has no component`),
  ...CATALOG.filter((entry) => !ids.includes(entry.id)).map((entry) => `${entry.id}: component has no showcase`),
  ...Object.keys(REFERENCE_SPECIMENS).filter((id) => ids.includes(id)).map((id) => `${id}: two specimens share an id`),
];
if (problems.length > 0) throw new Error(`specimens:\n${problems.join('\n')}`);

const showcaseMap = Object.fromEntries(showcases.map((showcase) => [showcase.id, showcase.render]));

export const SPECIMENS: Record<string, (() => ReactNode) | undefined> = {
  ...showcaseMap,
  ...REFERENCE_SPECIMENS,
};

export const specimenFor = (id: string): (() => ReactNode) => {
  const specimen = SPECIMENS[id];
  if (!specimen) throw new Error(`specimens: unknown specimen "${id}"`);
  return specimen;
};
