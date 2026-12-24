import type { ReactNode } from 'react';
import { ArtFrame } from '../../internal/ArtFrame';

/* The L2 art scene. One figure, one named canvas that owns the scene bounds.
   L3 marks content parts and focal occluders; the art.scene law checks that
   parts stay inside the bounds and clear the occluders. Decoration needs no
   marker. Controls always live outside the figure. */
export type ArtSceneProps = {
  id?: string | undefined;
  /** One accessible name for the whole scene. */
  label: string;
  caption?: string | undefined;
  /** Optional key rendered under the canvas, above the caption. */
  legend?: ReactNode;
  /** Place the scene at the start of the slot or centre it. */
  align?: 'start' | 'center' | undefined;
  /** Hug the scene; a narrow slot still scrolls it. */
  fit?: boolean | undefined;
  padded?: boolean | undefined;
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
  align = 'start',
  fit = false,
  padded = false,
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
      align={align}
      fit={fit}
      padded={padded}
      framed={framed}
      scene
      className={className}
    >
      {children}
    </ArtFrame>
  );
}
