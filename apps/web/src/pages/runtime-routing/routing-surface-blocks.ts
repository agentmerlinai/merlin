import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import type { NestedElement } from '@merlin/surface/source';
import { profileById, tierById, type Price } from '../../data/batch-catalog';
import { formatTimeText, paragraph, type Runs } from '../../surfaces/inline';
import { prose, section, table, type ProseBlocks, type TableRows } from '../runtime-helpers';
import { RUNTIME_ROUTING_SECTIONS } from '../runtime-meta';
import type { PolicyTarget } from '../../data/routing-policy';

export type { ProseBlocks, TableRows };

export const chapter = (id: string, title: string, children: NestedElement[]): NestedElement => {
  const meta = RUNTIME_ROUTING_SECTIONS.find(item => item.id === id);
  if (!meta) throw new Error(`Unknown routing chapter: ${id}`);
  return section(id, meta.label, title, children);
};

export const disclosure = (id: string, label: string, children: NestedElement[], meta?: string): NestedElement => ({
  id,
  type: 'Disclosure',
  props: { label, ...(meta === undefined ? {} : { meta }) },
  children,
});

export const inspect = (key: string, text: string): NonNullable<SurfaceComponentProps['Diagram']['details']>[number] => ({
  key, nodes: [key], blocks: [paragraph(text)],
});

export const codeBlock = (id: string, code: string, title: string): NestedElement => ({
  id, type: 'CodeBlock', props: { code, language: 'yaml', title, wrap: true, surface: 'none' }, children: [],
});

export const p = (...runs: Runs): ProseBlocks[number] => ({ kind: 'p', runs });
export const bullets = (...items: Runs[]): ProseBlocks[number] => ({ kind: 'ul', items });
export const numbered = (...items: Runs[]): ProseBlocks[number] => ({ kind: 'ol', items });

export const usd2 = (n: number): string => `$${n.toFixed(2)}`;
export const usd4 = (n: number): string => `$${n.toFixed(4)}`;
export const count = (n: number): string => n.toLocaleString('en-US');
export const duration = (seconds: number): string => formatTimeText({ kind: 'duration', seconds });
export const num = (x: number, digits = 2): string => String(Number(x.toFixed(digits)));
export const times = (x: number, digits = 2): string => `${num(x, digits)}×`;
export const money = (n: number): string =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
export const rateLine = (price: Price): string => `${money(price.input)} / ${money(price.output)}`;

export const targetLine = (target: PolicyTarget): string => {
  const profile = profileById(target.profile);
  return `${profile.model} · ${tierById(profile, target.tier).label} · ${target.cache_write ?? 'default'}`;
};

export { paragraph, prose, table };
