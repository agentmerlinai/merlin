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
