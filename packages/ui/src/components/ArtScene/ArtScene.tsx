import type { ReactNode } from 'react';
import { ArtFrame } from '../../internal/ArtFrame';

/* The L2 art scene. One figure, one named canvas that owns the scene bounds.
   L3 marks content parts and focal occluders; the art.scene law checks that
   parts stay inside the bounds and clear the occluders. Decoration needs no
   marker. Controls always live outside the named canvas. */
export type ArtSceneProps = {
  id?: string | undefined;
  /** One accessible name for the whole scene. */
  label: string;
  caption?: string | undefined;
  /** Optional key rendered under the canvas, above the footer and caption. */
  legend?: ReactNode;
  /** Page copy under the canvas, before the caption. Shares the scene content edge. */
  footer?: ReactNode;
  /** Place the scene at the start of the slot or centre it. */
  align?: 'start' | 'center' | undefined;
  /** Hug the scene; a narrow slot still scrolls it. */
  fit?: boolean | undefined;
  /** Scene owns its internal clearance; the frame adds no default inset. */
  flush?: boolean | undefined;
  /** Paint the panel surface and scrollport. False keeps a bare page-art canvas. */
  framed?: boolean | undefined;
  className?: string | undefined;
  children: ReactNode;
};

export function ArtScene({
  id,
  label,
  caption,
  legend,
  footer,
  align = 'start',
  fit = false,
  flush = false,
  framed = true,
  className,
  children,
}: ArtSceneProps) {
  return (
    <ArtFrame
      {...(id ? { id } : {})}
      component="ArtScene"
      role="img"
      label={label}
      caption={caption}
      legend={legend}
      footer={footer}
      align={align}
      fit={fit}
      flush={flush}
      framed={framed}
      scene
      iconRole="art"
      className={className}
    >
      {children}
    </ArtFrame>
  );
}
