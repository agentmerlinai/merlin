/* Shared route geometry checks. ELK owns routing; this module only simplifies
   composed port segments and asserts terminal clearance. */

import { DIAGRAM } from '@merlin/theme/diagram';

export type RoutePoint = [number, number];
export type RouteRect = { x: number; y: number; width: number; height: number };

/* No other wire may enter this zone in front of a terminal. */
const TERMINAL_LENGTH = DIAGRAM.connector.marker + DIAGRAM.connector.clearance;
const TERMINAL_HALF = TERMINAL_LENGTH / 2;
const EPSILON = 0.01;

const samePoint = (a: RoutePoint, b: RoutePoint): boolean =>
  a[0] === b[0] && a[1] === b[1];

const collinear = (a: RoutePoint, b: RoutePoint, c: RoutePoint): boolean =>
  (a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1]);

/* Drop duplicate stops and middle points on a straight run. */
export function simplifyPath(points: readonly RoutePoint[]): RoutePoint[] {
  const out: RoutePoint[] = [];
  for (const point of points) {
    const last = out.at(-1);
    if (last && samePoint(last, point)) continue;
    out.push([point[0], point[1]]);
    while (out.length >= 3) {
      const a = out.at(-3);
      const b = out.at(-2);
      const c = out.at(-1);
      if (!a || !b || !c || !collinear(a, b, c)) break;
      out.splice(-2, 1);
    }
  }
  return out;
}

function terminalRect(points: readonly RoutePoint[], atEnd: boolean): RouteRect | undefined {
  const endpoint = atEnd ? points.at(-1) : points[0];
  const neighbour = atEnd ? points.at(-2) : points[1];
  if (!endpoint || !neighbour) return undefined;
  const dx = Math.sign(endpoint[0] - neighbour[0]);
  const dy = Math.sign(endpoint[1] - neighbour[1]);
  const back: RoutePoint = [endpoint[0] - dx * TERMINAL_LENGTH, endpoint[1] - dy * TERMINAL_LENGTH];
  return {
    x: Math.min(endpoint[0], back[0]) - (dx === 0 ? TERMINAL_HALF : 0),
    y: Math.min(endpoint[1], back[1]) - (dy === 0 ? TERMINAL_HALF : 0),
    width: Math.abs(endpoint[0] - back[0]) + (dx === 0 ? 2 * TERMINAL_HALF : 0),
    height: Math.abs(endpoint[1] - back[1]) + (dy === 0 ? 2 * TERMINAL_HALF : 0),
  };
}

const segmentHitsRect = (a: RoutePoint, b: RoutePoint, rect: RouteRect): boolean =>
  Math.min(a[0], b[0]) < rect.x + rect.width && Math.max(a[0], b[0]) > rect.x
  && Math.min(a[1], b[1]) < rect.y + rect.height && Math.max(a[1], b[1]) > rect.y;

function collinearOverlapLength(
  a: RoutePoint, b: RoutePoint, c: RoutePoint, d: RoutePoint,
): number {
  const vertical = a[0] === b[0] && c[0] === d[0] && a[0] === c[0];
  const horizontal = a[1] === b[1] && c[1] === d[1] && a[1] === c[1];
  if (!vertical && !horizontal) return 0;
  const axis = vertical ? 1 : 0;
  const low = Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], d[axis]));
  const high = Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], d[axis]));
  return Math.max(0, high - low);
}

function crossPoint(
  a: RoutePoint, b: RoutePoint, c: RoutePoint, d: RoutePoint,
): RoutePoint | undefined {
  const aHorizontal = a[1] === b[1];
  const cHorizontal = c[1] === d[1];
  if (aHorizontal === cHorizontal) return undefined;
  const horizontal: [RoutePoint, RoutePoint] = aHorizontal ? [a, b] : [c, d];
  const vertical: [RoutePoint, RoutePoint] = aHorizontal ? [c, d] : [a, b];
  const y = horizontal[0][1];
  const x = vertical[0][0];
  const minX = Math.min(horizontal[0][0], horizontal[1][0]);
  const maxX = Math.max(horizontal[0][0], horizontal[1][0]);
  const minY = Math.min(vertical[0][1], vertical[1][1]);
  const maxY = Math.max(vertical[0][1], vertical[1][1]);
  return x > minX + EPSILON && x < maxX - EPSILON && y > minY + EPSILON && y < maxY - EPSILON
    ? [x, y]
    : undefined;
}

function terminalZones(points: readonly RoutePoint[], arrow: 'end' | 'both' | 'none'): RouteRect[] {
  if (arrow === 'none') return [];
  const zones: RouteRect[] = [];
  const end = terminalRect(points, true);
  if (end) zones.push(end);
  if (arrow === 'both') {
    const start = terminalRect(points, false);
    if (start) zones.push(start);
  }
  return zones;
}

/* A route is legal when no other wire shares one of its segments or enters the
   air in front of one of its terminals. */
export function routeClearanceProblems(
  edges: readonly { id: string; points: readonly RoutePoint[]; arrow: 'end' | 'both' | 'none' }[],
): string[] {
  const problems: string[] = [];
  const zones = new Map(edges.map((edge) => [edge.id, terminalZones(edge.points, edge.arrow)]));
  for (let left = 0; left < edges.length; left += 1) {
    for (let right = left + 1; right < edges.length; right += 1) {
      const a = edges[left];
      const b = edges[right];
      if (!a || !b) continue;
      const aZones = zones.get(a.id) ?? [];
      const bZones = zones.get(b.id) ?? [];
      for (let i = 1; i < a.points.length; i += 1) {
        const a1 = a.points[i - 1];
        const a2 = a.points[i];
        if (!a1 || !a2) continue;
        for (let j = 1; j < b.points.length; j += 1) {
          const b1 = b.points[j - 1];
          const b2 = b.points[j];
          if (!b1 || !b2) continue;
          if (collinearOverlapLength(a1, a2, b1, b2) > 0.5) {
            problems.push(`edges "${a.id}" and "${b.id}" share a segment`);
            continue;
          }
          const cross = crossPoint(a1, a2, b1, b2);
          const inZone = (zone: RouteRect, point: RoutePoint): boolean =>
            point[0] > zone.x && point[0] < zone.x + zone.width
            && point[1] > zone.y && point[1] < zone.y + zone.height;
          if (cross && (aZones.some((zone) => inZone(zone, cross))
            || bZones.some((zone) => inZone(zone, cross)))) {
            problems.push(`edge "${b.id}" crosses terminal clearance of "${a.id}"`);
            continue;
          }
          if (aZones.some((zone) => segmentHitsRect(b1, b2, zone))) {
            problems.push(`edge "${b.id}" enters terminal clearance of "${a.id}"`);
          }
          if (bZones.some((zone) => segmentHitsRect(a1, a2, zone))) {
            problems.push(`edge "${a.id}" enters terminal clearance of "${b.id}"`);
          }
        }
      }
    }
  }
  return [...new Set(problems)];
}
