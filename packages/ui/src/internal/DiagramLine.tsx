import { DIAGRAM } from '@merlin/theme/diagram';
import styles from './line.module.css';

/* Shared open-path vocabulary for the diagram toolkit. Tone names the line
   family; the meaning of a line shape (solid, dashed, wavy) lives in the
   diagram contract, never here. */
export type DiagramLineTone = 'line' | 'muted' | 'accent' | 'primary';
export type DiagramLineArrow = 'end' | 'both' | 'none';
export type ArrowMarkerAnchor = 'tip' | 'base';

export const lineClassName = (tone: DiagramLineTone, dashed = false): string =>
  [styles['line'], styles[tone], dashed ? styles['dashed'] : null].filter(Boolean).join(' ');

/** Pointer-only duplicate route class; see `.hit` in line.module.css. */
export const hitLineClassName = styles['hit'] ?? '';

/* Data-derived SVG id fragment: same server/client value by construction, so
   island renderers can mint marker ids without useId. */
export const svgIdPart = (value: string): string => value.replaceAll(/[^A-Za-z0-9_-]/g, '-');

/* One marker recipe for every open arrow path: the paint footprint and the ref
   point come from the diagram lattice, so Connector and WavyArrow heads never
   drift. A base anchor lets a head own the whole point while the stroke stops
   behind it, so a regular-width cap never blunts the tip. */
export function ArrowMarker({
  id,
  tone,
  anchor = 'tip',
}: {
  id: string;
  tone: DiagramLineTone;
  anchor?: ArrowMarkerAnchor;
}) {
  const { marker: size, viewBox, refX, refY } = DIAGRAM.connector;
  const head = [styles['head'], styles[`head-${tone}`]].join(' ');
  const headPath = `M0,0 L${viewBox},${viewBox / 2} L0,${viewBox} Z`;
  return (
    <defs>
      <marker
        id={id}
        viewBox={`0 0 ${viewBox} ${viewBox}`}
        refX={anchor === 'base' ? 0 : refX}
        refY={refY}
        markerWidth={size}
        markerHeight={size}
        markerUnits="userSpaceOnUse"
        orient="auto-start-reverse"
      >
        <path className={head} d={headPath} />
      </marker>
    </defs>
  );
}
