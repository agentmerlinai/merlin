/* L1 cannot import the L2 series registry. This is the single theme-side list;
   graphicsVars exposes one custom property per key and the unit test verifies
   the list against CHART_SERIES. Each pattern declares ONE parametric spec;
   both SVG geometry and CSS background-image are derived from that spec. */
export const CHART_PATTERN_NAMES = [
  'diagonal',
  'diagonal-reverse',
  'dots',
  'horizontal',
  'vertical',
  'grid',
  'cross',
  'zigzag',
] as const;

export type ChartPatternGeometry = {
  paths: readonly string[];
  circles: readonly { cx: number; cy: number; r: number }[];
};

type ChartPatternName = (typeof CHART_PATTERN_NAMES)[number];

export const CHART_PATTERN = Object.freeze({ tile: 8, stroke: 1, pitch: 4 });

const TILE = CHART_PATTERN.tile;
const HALF_TILE = TILE / 2;
const DEG = 180 / Math.PI;
const INK = 'var(--chart-pattern-ink)';
const u = (value: number): string => `calc(${String(Number(value.toFixed(6)))} * var(--graphics-unit))`;

type StripeSpec = { kind: 'stripes'; angle: number; centre: number; period: number };
type DotsSpec = { kind: 'dots'; points: readonly (readonly [number, number])[]; r: number };
type PolylineSpec = { kind: 'polyline'; points: readonly (readonly [number, number])[] };
type LayerSpec = StripeSpec | DotsSpec | PolylineSpec;

type Point = { x: number; y: number };
type Segment = { a: Point; b: Point };

const stripe = (angle: number, centre: number, period: number): StripeSpec =>
  ({ kind: 'stripes', angle, centre, period });

/* Stripe centre is the stop offset from the gradient start edge inside a
   square tile. For angle 180/90 it equals the y/x offset in tile units; for
   ±45 the axis length is 8*sqrt(2) so the centre tile diagonal sits at half
   the gradient line length and repeats with period half-axis length. */
const HALF_AXIS_45 = Number((HALF_TILE * Math.SQRT2).toFixed(6));
const DIAG_PERIOD = HALF_AXIS_45;
const H_STRIPE = stripe(180, 2, CHART_PATTERN.pitch);
const V_STRIPE = stripe(90, 2, CHART_PATTERN.pitch);
const D_STRIPE = stripe(-45, HALF_AXIS_45, DIAG_PERIOD);
const DR_STRIPE = stripe(45, HALF_AXIS_45, DIAG_PERIOD);

const SPECS: Record<ChartPatternName, readonly LayerSpec[]> = {
  diagonal: [D_STRIPE],
  'diagonal-reverse': [DR_STRIPE],
  dots: [{ kind: 'dots', points: [[2, 2], [6, 6]], r: 1 }],
  horizontal: [H_STRIPE],
  vertical: [V_STRIPE],
  grid: [H_STRIPE, V_STRIPE],
  cross: [D_STRIPE, DR_STRIPE],
  zigzag: [{ kind: 'polyline', points: [[0, 6], [4, 2], [8, 6]] }],
};

function assertPattern(pattern: string): ChartPatternName {
  if (!CHART_PATTERN_NAMES.includes(pattern as ChartPatternName)) {
    throw new Error(`graphics: unknown chart pattern ${JSON.stringify(pattern)}`);
  }
  return pattern as ChartPatternName;
}

/* Clip infinite line (p + t*dir) against [0, TILE]^2 via Liang-Barsky so SVG
   segments never rely on overflow outside the tile to look continuous. */
function clipLine(p: Point, dir: Point): Segment | null {
  let t0 = -Infinity;
  let t1 = Infinity;
  const bounds: Array<[number, number]> = [
    [-dir.x, p.x], [dir.x, TILE - p.x],
    [-dir.y, p.y], [dir.y, TILE - p.y],
  ];
  for (const [coef, num] of bounds) {
    if (Math.abs(coef) < 1e-9) { if (num < 0) return null; continue; }
    const r = num / coef;
    if (coef < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
  }
  if (t1 - t0 < 1e-6) return null;
  return { a: { x: p.x + t0 * dir.x, y: p.y + t0 * dir.y }, b: { x: p.x + t1 * dir.x, y: p.y + t1 * dir.y } };
}

const fmt = (n: number): string => String(Number(n.toFixed(4)));

function stripeSegments(spec: StripeSpec): Segment[] {
  const rad = spec.angle / DEG;
  const dir = { x: Math.cos(rad), y: Math.sin(rad) };
  const normal = { x: -dir.y, y: dir.x };
  /* Signed distance from tile centre along the stripe normal for a stop at
     spec.centre: gradient axis unit vector is (sin a, -cos a) = (-normal). */
  const sOffset = (HALF_TILE * (Math.abs(Math.sin(rad)) + Math.abs(Math.cos(rad)))) - spec.centre;
  const segments: Segment[] = [];
  for (let k = -4; k <= 4; k += 1) {
    const along = -sOffset + k * spec.period;
    const origin = { x: HALF_TILE + normal.x * along, y: HALF_TILE + normal.y * along };
    const seg = clipLine(origin, dir);
    if (seg) segments.push(seg);
  }
  return segments.sort((p, q) => (p.a.y - q.a.y) || (p.a.x - q.a.x));
}

function segmentPath(seg: Segment): string {
  return `M${fmt(seg.a.x)} ${fmt(seg.a.y)} L${fmt(seg.b.x)} ${fmt(seg.b.y)}`;
}

function layerSvg(layer: LayerSpec): { paths: string[]; circles: ChartPatternGeometry['circles'] } {
  if (layer.kind === 'stripes') return { paths: stripeSegments(layer).map(segmentPath), circles: [] };
  if (layer.kind === 'dots') return { paths: [], circles: layer.points.map(([cx, cy]) => ({ cx, cy, r: layer.r })) };
  const [first, ...rest] = layer.points;
  if (!first || rest.length === 0) return { paths: [], circles: [] };
  const d = `M${fmt(first[0])} ${fmt(first[1])} ${rest.map(([x, y]) => `L${fmt(x)} ${fmt(y)}`).join(' ')}`;
  return { paths: [d], circles: [] };
}

function bandCss(spec: StripeSpec): string {
  const halfW = 'calc(var(--border-width) / 2)';
  /* A band centred on the period boundary splits across the seam so every
     stop stays strictly increasing and the period never shifts. */
  if (spec.centre <= 0 || spec.centre >= spec.period) {
    const tail = `calc(${spec.period} * var(--graphics-unit) - var(--border-width) / 2)`;
    return `repeating-linear-gradient(${spec.angle}deg, ${INK} 0, ${INK} ${halfW}, transparent ${halfW}, transparent ${tail}, ${INK} ${tail}, ${INK} ${u(spec.period)})`;
  }
  const centre = Number(spec.centre.toFixed(6));
  const start = `calc(${centre} * var(--graphics-unit) - var(--border-width) / 2)`;
  const end = `calc(${centre} * var(--graphics-unit) + var(--border-width) / 2)`;
  return `repeating-linear-gradient(${spec.angle}deg, transparent 0, transparent ${start}, ${INK} ${start}, ${INK} ${end}, transparent ${end}, transparent ${u(spec.period)})`;
}

function dotCss(x: number, y: number, r: number): string {
  return `radial-gradient(circle at ${u(x)} ${u(y)}, ${INK} ${u(r)}, transparent ${u(r)})`;
}

/* Conic wedge angle for vector (dx, dy) in screen coordinates (y down):
   CSS 0deg points up, positive clockwise. */
function conicAngleDeg(dx: number, dy: number): number {
  return ((Math.atan2(dx, -dy) * DEG) % 360 + 360) % 360;
}

function polylineCss(layer: PolylineSpec): string {
  const images: string[] = [];
  for (let i = 1; i + 1 < layer.points.length; i += 1) {
    const [ax, ay] = layer.points[i] ?? [0, 0];
    const [px, py] = layer.points[i - 1] ?? [0, 0];
    const [nx, ny] = layer.points[i + 1] ?? [0, 0];
    const halfA = Math.atan2(CHART_PATTERN.stroke / 2, Math.hypot(ax - px, ay - py)) * DEG;
    const halfB = Math.atan2(CHART_PATTERN.stroke / 2, Math.hypot(ax - nx, ay - ny)) * DEG;
    const a1 = conicAngleDeg(px - ax, py - ay);
    const a2 = conicAngleDeg(nx - ax, ny - ay);
    const wedge = (centre: number, half: number): string =>
      `transparent ${fmt(centre - half)}deg, ${INK} ${fmt(centre - half)}deg ${fmt(centre + half)}deg, transparent ${fmt(centre + half)}deg`;
    const wedges = [{ a: a1, h: halfA }, { a: a2, h: halfB }].sort((p, q) => p.a - q.a);
    images.push(`conic-gradient(from 0deg at ${u(ax)} ${u(ay)}, transparent 0deg, ${wedges.map((w) => wedge(w.a, w.h)).join(', ')}, transparent 360deg)`);
    images.push(dotCss(ax, ay, CHART_PATTERN.stroke / 2));
  }
  return images.join(', ');
}

function layerCss(layer: LayerSpec): string {
  if (layer.kind === 'stripes') return bandCss(layer);
  if (layer.kind === 'dots') return layer.points.map(([x, y]) => dotCss(x, y, layer.r)).join(', ');
  return polylineCss(layer);
}

export function patternSvgGeometry(pattern: string): ChartPatternGeometry {
  const layers = SPECS[assertPattern(pattern)];
  const parts = layers.map(layerSvg);
  return {
    paths: parts.flatMap((part) => part.paths),
    circles: parts.flatMap((part) => part.circles),
  };
}

export function patternCssImage(pattern: string): string {
  return SPECS[assertPattern(pattern)].map(layerCss).join(', ');
}
