import { useId } from 'react';
import { DIAGRAM } from '@merlin/theme/diagram';
import {
  ArrowMarker,
  lineClassName,
  type DiagramLineArrow,
  type DiagramLineTone,
} from '../../internal/DiagramLine';
import { wavePath } from '../../internal/wave-path';
import styles from './WavyArrow.module.css';

/* Renderer for the wavy edge channel: a flexible transfer where one source
   adapts into several outcomes along a non-prescribed path. The channel
   meaning lives in the diagram contract; the primitive owns only geometry,
   stroke, and arrowhead. */
export type WavyArrowProps = {
  /** Marker id. Pass a stable id when the arrow is server-rendered inside an
      island, where a generated id can differ at hydration. */
  id?: string | undefined;
  points: number[][];
  arrow?: DiagramLineArrow;
  tone?: DiagramLineTone;
  className?: string;
};

export function WavyArrow({ id, points, arrow = 'end', tone = 'line', className }: WavyArrowProps) {
  const generated = useId();
  if (points.length < 2) return null;
  const marker = id ?? `wavy-${generated.replaceAll(':', '')}`;
  const head = DIAGRAM.connector.marker;
  const trim = {
    start: arrow === 'both' ? head : 0,
    end: arrow === 'none' ? 0 : head,
  };
  const path = wavePath(points, trim);
  if (!path) return null;
  return (
    <g className={className} data-component="WavyArrow" aria-hidden="true">
      {arrow === 'none' ? null : <ArrowMarker id={marker} tone={tone} anchor="base" />}
      <path
        className={[lineClassName(tone), styles['wave']].join(' ')}
        d={path}
        markerEnd={arrow === 'none' ? undefined : `url(#${marker})`}
        markerStart={arrow === 'both' ? `url(#${marker})` : undefined}
      />
    </g>
  );
}
