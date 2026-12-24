import { Slot } from '@radix-ui/react-slot';
import { createContext, createElement, useContext } from 'react';
import type { ComponentProps } from 'react';

/* The surface primitive. One place spells the role class; the role owns fill,
   border, radius, and shadow (`packages/theme/surfaces.css`). `none` is the
   edge-sharing declaration: the parent paints the perimeter and this box paints
   nothing, so a child can sit flush without a second stroke. A seam between two
   regions is the surface's, never the child's — see `composition.boundary` in
   `packages/theme/rules.ts`. The depth rule (`composition.surface`) lives here
   so a nested frame throws at render, not in review. */
const ROLES = {
  panel: 'surface-panel',
  well: 'surface-well',
  plate: 'surface-plate',
} as const;

export type SurfaceRole = keyof typeof ROLES;

export type SurfaceProps = ComponentProps<'div'> & {
  surface?: SurfaceRole | 'none';
  asChild?: boolean;
};

type SurfaceFrame = { role: SurfaceRole; depth: number; label: string; chain: string };
const SurfaceFrameContext = createContext<SurfaceFrame | null>(null);
const MAX_PAINTED_DEPTH = 2;

/* The parent frame is the only input: depth counts painted surfaces, so a
   `none` child inherits its parent's frame and paints no step of its own. */
function frameFor(parent: SurfaceFrame | null, surface: SurfaceRole | 'none', label: string): SurfaceFrame | null {
  if (surface === 'none') return parent;
  const depth = (parent?.depth ?? 0) + 1;
  const step = `${surface} (${label})`;
  const from = parent ? `${parent.chain} > ${step}` : step;
  if (surface === 'panel' && parent) {
    throw new Error(`surface: composition.surface forbids panel inside ${parent.chain}; a panel lifts only off the page. Found ${from}.`);
  }
  if (depth > MAX_PAINTED_DEPTH) {
    throw new Error(`surface: composition.surface allows at most ${String(MAX_PAINTED_DEPTH)} painted surfaces; found ${from}.`);
  }
  if (parent?.role === surface) {
    throw new Error(`surface: composition.surface forbids ${surface} inside ${parent.chain}; a frame never repeats its role. Found ${from}.`);
  }
  return { role: surface, depth, label, chain: from };
}

export function Surface({ surface = 'panel', asChild, className, ...props }: SurfaceProps) {
  const parent = useContext(SurfaceFrameContext);
  const component = (props as { 'data-component'?: string })['data-component'];
  const label = [component, className].filter(Boolean).join(' ') || surface;
  const frame = frameFor(parent, surface, label);
  const Comp = asChild ? Slot : 'div';
  const role = surface === 'none' ? undefined : ROLES[surface];
  const attributes = {
    className: [role, className].filter(Boolean).join(' ') || undefined,
    'data-component': 'Surface',
    'data-surface-role': surface,
    ...props,
  };
  const element = createElement(Comp, attributes as ComponentProps<typeof Comp>);
  if (!frame || frame === parent) return element;
  return createElement(SurfaceFrameContext.Provider, { value: frame }, element);
}
