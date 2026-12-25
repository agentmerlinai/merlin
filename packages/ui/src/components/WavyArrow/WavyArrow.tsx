import { useId } from 'react';
import { DIAGRAM } from '@merlin/theme/diagram';
import {
  ArrowMarker,
  hitLineClassName,
  lineClassName,
  type DiagramLineArrow,
  type DiagramLineTone,
} from '../../internal/DiagramLine';
import { curlyPath, wavePath } from '../../internal/wave-path';
import styles from './WavyArrow.module.css';

/* Renderer for the wavy edge channel: a flexible transfer where one source
   adapts into several outcomes along a non-prescribed path. Smooth swaps the
   sampled polyline for cubic curves (the curly crossing); the primitive owns
   only geometry, stroke, and arrowhead, never the meaning. */
export type WavyArrowProps = {
  /** Marker id. Pass a stable id when the arrow is server-rendered inside an
      island, where a generated id can differ at hydration. */
  id?: string | undefined;
  points: number[][];
  /** Paint cubic curves instead of the sampled polyline. */
  smooth?: boolean;
  arrow?: DiagramLineArrow;
  tone?: DiagramLineTone;
  /** Paint an invisible wide duplicate of the route for pointer travel. The
      visible stroke never changes; the duplicate only receives the pointer. */
  hit?: boolean;
  className?: string;
};

export function WavyArrow({ id, points, smooth = false, arrow = 'end', tone = 'line', hit = false, className }: WavyArrowProps) {
  const generated = useId();
  if (points.length < 2) return null;
  const marker = id ?? `wavy-${generated.replaceAll(':', '')}`;
  const head = DIAGRAM.connector.marker;
  const trim = {
    start: arrow === 'both' ? head : 0,
    end: arrow === 'none' ? 0 : head,
  };
  const path = smooth ? curlyPath(points, trim) : wavePath(points, trim);
  if (!path) return null;
  return (
    <g className={className} data-component="WavyArrow" aria-hidden="true">
      {arrow === 'none' ? null : <ArrowMarker id={marker} tone={tone} anchor="base" />}
      {hit ? <path className={hitLineClassName} d={path} /> : null}
      <path
        className={[lineClassName(tone), styles['wave']].join(' ')}
        d={path}
        markerEnd={arrow === 'none' ? undefined : `url(#${marker})`}
        markerStart={arrow === 'both' ? `url(#${marker})` : undefined}
      />
    </g>
  );
}
