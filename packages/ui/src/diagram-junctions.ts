/* Control junctions are connector trees, not bars: ELK places the zero-size
   junction point and the compiler derives the trunk, spine, and branch legs. */

import type { RoutePoint } from './diagram-routing.ts';

export const horizontalFlow = (direction: 'RIGHT' | 'DOWN' | 'LEFT' | 'UP'): boolean =>
  direction === 'RIGHT' || direction === 'LEFT';

/* One spine crosses the branch row at the junction's flow coordinate. Include
   the junction itself so a misaligned trunk still lands on the line. */
export function junctionSpine(
  center: RoutePoint,
  docks: readonly RoutePoint[],
  horizontal: boolean,
): RoutePoint[] {
  const axis = horizontal ? 1 : 0;
  const values = [center[axis], ...docks.map((dock) => dock[axis])];
  const low = Math.min(...values);
  const high = Math.max(...values);
  if (high - low < 0.01) return [];
  return horizontal
    ? [[center[0], low], [center[0], high]]
    : [[low, center[1]], [high, center[1]]];
}

/* A leg runs on the flow axis from the spine to the tile contour. Joins read
   inward, so their legs are the same segment reversed. */
export function junctionLeg(
  dock: RoutePoint,
  spineFlow: number,
  horizontal: boolean,
  inward: boolean,
): RoutePoint[] {
  const spinePoint: RoutePoint = horizontal
    ? [spineFlow, dock[1]]
    : [dock[0], spineFlow];
  return inward ? [dock, spinePoint] : [spinePoint, dock];
}
