import { DIAGRAM } from '@merlin/theme/diagram';

type Point = readonly [number, number];

const round = (value: number): number => Math.round(value * 100) / 100;

/* The arrowhead and its air own the terminal run: the wave must stay flat long
   enough that a crest neither collides with the head nor tilts its direction.
   The reserve is the same terminal length the router leaves at a port. */
const TERMINAL = DIAGRAM.connector.marker + DIAGRAM.connector.clearance;

/* A taper flattens both ends of a segment so the wave never tilts an
   arrowhead or opens a gap at an elbow. */
function taperAt(distance: number, length: number): number {
  const tail = Math.min(TERMINAL, length * 0.25);
  const edge = Math.min(distance, length - distance);
  const span = Math.max(DIAGRAM.wave.taper * (length - 2 * tail), 0.01);
  const ramp = Math.min(1, Math.max(0, (edge - tail) / span));
  return ramp * ramp * (3 - 2 * ramp);
}

function segmentSamples(a: Point, b: Point): Point[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length < 0.01) return [b];
  const cycles = Math.max(1, Math.round(length / DIAGRAM.wave.wavelength));
  const amplitude = Math.min(DIAGRAM.wave.amplitude, length * DIAGRAM.wave.amplitudeRatio);
  const steps = cycles * DIAGRAM.wave.samples;
  const nx = -dy / length;
  const ny = dx / length;
  const points: Point[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const distance = t * length;
    const offset = amplitude * taperAt(distance, length) * Math.sin(2 * Math.PI * cycles * t);
    points.push([round(a[0] + dx * t + nx * offset), round(a[1] + dy * t + ny * offset)]);
  }
  return points;
}

/* Pull the route back along its final direction so a base-anchored head can
   span the last marker length with the stroke ending behind its base. */
function trimTail(vertices: Point[], amount: number): Point[] {
  const out = [...vertices];
  let left = amount;
  while (left > 0 && out.length > 1) {
    const tip = out[out.length - 1] as Point;
    const previous = out[out.length - 2] as Point;
    const dx = tip[0] - previous[0];
    const dy = tip[1] - previous[1];
    const length = Math.hypot(dx, dy);
    if (length <= left) {
      out.pop();
      left -= length;
      continue;
    }
    const t = (length - left) / length;
    out[out.length - 1] = [round(previous[0] + dx * t), round(previous[1] + dy * t)];
    left = 0;
  }
  return out;
}

export type WaveTrim = { start?: number; end?: number };

function trimRoute(vertices: Point[], trim: WaveTrim): Point[] {
  const tail = trimTail(vertices, trim.end ?? 0);
  return trimTail([...tail].reverse(), trim.start ?? 0).reverse();
}

/* A curly segment is a dense sine with a proportional smoothstep taper, so a
   short run keeps its curls instead of compressing them into spikes between
   flat tails. Two cycles at illustration scale read as a rounded crossing. */
function curlySamples(a: Point, b: Point): Point[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length < 0.01) return [b];
  const cycles = Math.max(2, Math.round(length / 18));
  const amplitude = Math.min(DIAGRAM.wave.amplitude, length * DIAGRAM.wave.amplitudeRatio);
  const steps = cycles * 16;
  const span = length * 0.25;
  const nx = -dy / length;
  const ny = dx / length;
  const points: Point[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const edge = Math.min(t * length, length * (1 - t));
    const ramp = Math.min(1, Math.max(0, edge / span));
    const offset = amplitude * (ramp * ramp * (3 - 2 * ramp)) * Math.sin(2 * Math.PI * cycles * t);
    points.push([round(a[0] + dx * t + nx * offset), round(a[1] + dy * t + ny * offset)]);
  }
  return points;
}

/* Catmull-Rom to cubic Bezier: dense samples become one rounded stroke, so
   no facet survives at display scale. Endpoints duplicate to hold tangents. */
function cubicThrough(samples: readonly Point[]): string {
  const at = (index: number): Point => samples[Math.min(Math.max(index, 0), samples.length - 1)] as Point;
  const parts: string[] = [`M ${at(0)[0]} ${at(0)[1]}`];
  for (let index = 0; index < samples.length - 1; index += 1) {
    const p0 = at(index - 1);
    const p1 = at(index);
    const p2 = at(index + 1);
    const p3 = at(index + 2);
    const c1: Point = [round(p1[0] + (p2[0] - p0[0]) / 6), round(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2: Point = [round(p2[0] - (p3[0] - p1[0]) / 6), round(p2[1] - (p3[1] - p1[1]) / 6)];
    parts.push(`C ${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${p2[0]} ${p2[1]}`);
  }
  return parts.join(' ');
}

/* The curly path is the smooth sibling of the wavy path: same route and
   trims, cubic curves instead of a sampled polyline. */
export function curlyPath(points: readonly number[][], trim: WaveTrim = {}): string {
  const route = points.map(([x, y]) => [x, y] as Point);
  const vertices = trimRoute(route, trim);
  if (vertices.length < 2) return '';
  const samples: Point[] = [vertices[0] as Point];
  for (let index = 1; index < vertices.length; index += 1) {
    const previous = vertices[index - 1] as Point;
    const current = vertices[index] as Point;
    samples.push(...curlySamples(previous, current).slice(1));
  }
  return cubicThrough(samples);
}

/* The wavy path is a sampled M/L polyline so the painted-route probes read it
   like every other edge, and arrow markers keep the end direction. */
export function wavePath(points: readonly number[][], trim: WaveTrim = {}): string {
  const route = points.map(([x, y]) => [x, y] as Point);
  const vertices = trimRoute(route, trim);
  if (vertices.length < 2) return '';
  const samples: Point[] = [vertices[0] as Point];
  for (let index = 1; index < vertices.length; index += 1) {
    const previous = vertices[index - 1] as Point;
    const current = vertices[index] as Point;
    samples.push(...segmentSamples(previous, current).slice(1));
  }
  return samples.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
}
