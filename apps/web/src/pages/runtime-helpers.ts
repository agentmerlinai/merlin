import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import type { NestedElement } from '@merlin/surface/source';
import { paragraph } from '../surfaces/inline';

/* Shared element builders for the runtime pages. One definition per
   builder so a section/prose/table/callout cannot drift between pages. */

export type ProseBlocks = SurfaceComponentProps['Prose']['blocks'];
export type TableColumns = SurfaceComponentProps['Table']['columns'];
export type TableRows = SurfaceComponentProps['Table']['rows'];
type CalloutVariant = NonNullable<SurfaceComponentProps['Callout']['variant']>;
export { paragraph };

type HeaderIcon = NonNullable<SurfaceComponentProps['Header']['icon']>;

export const section = (id: string, eyebrow: string, title: string, children: readonly NestedElement[], lead?: string, icon?: HeaderIcon): NestedElement => ({
  id,
  type: 'Section',
  props: { id },
  children,
  slots: {
    header: [{
      id: `${id}-header`,
      type: 'Header',
      props: { level: 2, eyebrow, title, ...(lead === undefined ? {} : { lead }), ...(icon === undefined ? {} : { icon }) },
      children: [],
    }],
  },
});

export const prose = (id: string, blocks: ProseBlocks): NestedElement => ({
  id,
  type: 'Prose',
  props: { blocks },
  children: [],
});

export const table = (id: string, label: string, columns: TableColumns, rows: TableRows): NestedElement => ({
  id,
  type: 'Table',
  props: { label, columns, rows, surface: 'none' },
  children: [],
});

/* A typeset equation: compact TeX in, compiler-rendered markup out. The
   label, when present, is the eyebrow above the equation. */
export const math = (id: string, tex: string, label?: string): NestedElement => ({
  id,
  type: 'Math',
  props: { tex, ...(label === undefined ? {} : { label }) },
  children: [],
});

export const callout = (id: string, title: string, blocks: ProseBlocks, variant: CalloutVariant = 'note'): NestedElement => ({
  id,
  type: 'Callout',
  props: { variant, title, blocks },
  children: [],
});
