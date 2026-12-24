import styles from './Shape.module.css';

/* The kit owns every shape an architecture diagram needs. A caller supplies
   geometry in the SVG's user units; it never supplies a path or a fill. The
   tone names a visual family for the shape; diagram meaning lives on the
   Diagram role. */
/* One kind per standard notation role: rect is a process box, stadium a
   terminal, ellipse a connector, diamond a decision, hexagon a preparation.
   A circle is an ellipse in a square box; a second name for one meaning would
   let a drawing claim two vocabularies. */
export type ShapeKind = 'rect' | 'stadium' | 'ellipse' | 'diamond' | 'hexagon';
export type ShapeTone = 'container' | 'outline' | 'fill' | 'muted' | 'accent' | 'primary';

export type ShapeProps = {
  kind?: ShapeKind;
  x?: number;
  y?: number;
  width: number;
  height: number;
  radius?: number;
  tone?: ShapeTone;
  dashed?: boolean;
  className?: string;
  /** Marks the painted contour as the state surface a host control exposes. */
  dataSurface?: boolean;
};

const polygon = (kind: 'diamond' | 'hexagon', x: number, y: number, w: number, h: number) => {
  const midX = x + w / 2;
  const midY = y + h / 2;
  if (kind === 'diamond') return `${midX},${y} ${x + w},${midY} ${midX},${y + h} ${x},${midY}`;
  return `${x + w * 0.25},${y} ${x + w * 0.75},${y} ${x + w},${midY} ${x + w * 0.75},${y + h} ${x + w * 0.25},${y + h} ${x},${midY}`;
};

export function Shape({
  kind = 'rect',
  x = 0,
  y = 0,
  width,
  height,
  radius = 0,
  tone = 'outline',
  dashed = false,
  className,
  dataSurface = false,
}: ShapeProps) {
  const root = [styles['shape'], styles[tone], dashed ? styles['dashed'] : null, className].filter(Boolean).join(' ');
  const shared = {
    className: root,
    'data-component': 'Shape',
    'data-surface': dataSurface ? '' : undefined,
    'aria-hidden': true,
    focusable: 'false',
  } as const;
  if (kind === 'ellipse') {
    return <ellipse {...shared} cx={x + width / 2} cy={y + height / 2} rx={width / 2} ry={height / 2} />;
  }
  if (kind === 'rect' || kind === 'stadium') {
    return <rect {...shared} x={x} y={y} width={width} height={height} rx={kind === 'stadium' ? height / 2 : radius} />;
  }
  return <polygon {...shared} points={polygon(kind, x, y, width, height)} />;
}
