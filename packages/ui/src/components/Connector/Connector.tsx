import { useId } from 'react';
import {
  ArrowMarker,
  lineClassName,
  type DiagramLineArrow,
  type DiagramLineTone,
} from '../../internal/DiagramLine';

/* A connector is the kit's straight open path. The caller supplies the route
   in user units; the kit owns the stroke, the dash, and the arrow. A wavy
   relation uses WavyArrow, the renderer for the flexible-transfer channel. */
export type ConnectorArrow = DiagramLineArrow;
export type ConnectorTone = DiagramLineTone;

export type ConnectorProps = {
  points: number[][];
  arrow?: ConnectorArrow;
  tone?: ConnectorTone;
  dashed?: boolean;
  className?: string;
};

const route = (points: number[][]) =>
  points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');

export function Connector({
  points,
  arrow = 'end',
  tone = 'line',
  dashed = false,
  className,
}: ConnectorProps) {
  if (points.length < 2) return null;
  const marker = `connector-${useId().replaceAll(':', '')}`;
  return (
    <g className={className} data-component="Connector" aria-hidden="true">
      {arrow === 'none' ? null : <ArrowMarker id={marker} tone={tone} />}
      <path
        className={lineClassName(tone, dashed)}
        d={route(points)}
        markerEnd={arrow === 'none' ? undefined : `url(#${marker})`}
        markerStart={arrow === 'both' ? `url(#${marker})` : undefined}
      />
    </g>
  );
}
