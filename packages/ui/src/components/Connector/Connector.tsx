import { useId } from 'react';
import {
  ArrowMarker,
  hitLineClassName,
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
  /** Marker id. Pass a stable id when the connector is server-rendered inside
      an island, where a generated id can differ at hydration. */
  id?: string | undefined;
  points: number[][];
  arrow?: ConnectorArrow;
  tone?: ConnectorTone;
  dashed?: boolean;
  /** Paint an invisible wide duplicate of the route for pointer travel. The
      visible stroke never changes; the duplicate only receives the pointer. */
  hit?: boolean;
  className?: string;
};

const route = (points: number[][]) =>
  points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');

export function Connector({
  id,
  points,
  arrow = 'end',
  tone = 'line',
  dashed = false,
  hit = false,
  className,
}: ConnectorProps) {
  const generated = useId();
  if (points.length < 2) return null;
  const marker = id ?? `connector-${generated.replaceAll(':', '')}`;
  return (
    <g className={className} data-component="Connector" aria-hidden="true">
      {arrow === 'none' ? null : <ArrowMarker id={marker} tone={tone} />}
      {hit ? <path className={hitLineClassName} d={route(points)} /> : null}
      <path
        className={lineClassName(tone, dashed)}
        d={route(points)}
        markerEnd={arrow === 'none' ? undefined : `url(#${marker})`}
        markerStart={arrow === 'both' ? `url(#${marker})` : undefined}
      />
    </g>
  );
}
