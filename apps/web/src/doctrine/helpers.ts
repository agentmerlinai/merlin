import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import type { NestedElement } from '@merlin/surface/source';

export type Run = string | { code: string } | { link: { href: string; text: string } };

export const prose = (id: string, runs: Run[], variant?: 'prose' | 'note'): NestedElement => ({
  id,
  type: 'Prose',
  props: { blocks: [{ kind: 'p', runs }], ...(variant === undefined ? {} : { variant }) },
  children: [],
});

export const section = (
  id: string,
  eyebrow: string,
  title: string,
  lead: string,
  children: readonly NestedElement[],
): NestedElement => ({
  id,
  type: 'Section',
  props: { id },
  children,
  slots: {
    header: [
      {
        id: `${id}-header`,
        type: 'Header',
        props: { level: 2, eyebrow, title, lead },
        children: [],
      },
    ],
  },
});

export const closing = (title: string, lead: string): NestedElement => ({
  id: 'close',
  type: 'PageHeader',
  props: { id: 'close', level: 2, spacing: 'close', title, lead },
  children: [],
});

export const width = (id: string, children: readonly NestedElement[]): NestedElement => ({
  id,
  type: 'Wide',
  props: {},
  children: [...children],
});

export const stack = (id: string, children: readonly NestedElement[]): NestedElement => ({
  id,
  type: 'Stack',
  props: {},
  children: [...children],
});

export const proseBlocks = (id: string, blocks: Extract<SurfaceComponentProps['Prose'], { blocks: unknown }>['blocks'], variant?: 'prose' | 'note'): NestedElement => ({
  id,
  type: 'Prose',
  props: { blocks: [...blocks], ...(variant === undefined ? {} : { variant }) },
  children: [],
});
