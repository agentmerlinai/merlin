/* Boundary ports connect a group's inner layout to its parent layout. One
   port law serves both runs: the inner run places it on an open content side,
   the parent run consumes the same coordinate as a fixed port. */

export type PortSide = 'left' | 'right' | 'top' | 'bottom';

export type PortDemand = {
  readonly id: string;
  readonly edgeId: string;
  readonly end: 'source' | 'target';
  readonly side: PortSide;
  readonly innerNode: string;
};

export type PortGeometry = PortDemand & {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/* The side a group exposes for routing. A title closes the top strip and meta
   closes the bottom strip; lateral sides always hold content rows. */
const openSides = (group: { title?: string; meta?: string }): PortSide[] => {
  const sides: PortSide[] = ['left', 'right'];
  if (group.title === undefined) sides.push('top');
  if (group.meta === undefined) sides.push('bottom');
  return sides;
};

const flowSides = (direction: 'RIGHT' | 'DOWN' | 'LEFT' | 'UP'): {
  out: PortSide;
  in: PortSide;
} => {
  if (direction === 'RIGHT') return { out: 'right', in: 'left' };
  if (direction === 'LEFT') return { out: 'left', in: 'right' };
  if (direction === 'DOWN') return { out: 'bottom', in: 'top' };
  return { out: 'top', in: 'bottom' };
};

export const flowSideFor = (
  direction: 'RIGHT' | 'DOWN' | 'LEFT' | 'UP',
  end: 'source' | 'target',
): PortSide => {
  const flow = flowSides(direction);
  return end === 'source' ? flow.out : flow.in;
};

/* A boundary port docks on the band's own flow side for the end so the inner
   tile leg stays short. Closed chrome sides fall back to the lateral side that
   matches the end, never a fixed side that forces a row-width U-turn. */
export const portSideFor = (
  groupDirection: 'RIGHT' | 'DOWN' | 'LEFT' | 'UP',
  group: { title?: string; meta?: string },
  end: 'source' | 'target',
): PortSide => {
  const preferred = flowSideFor(groupDirection, end);
  if (openSides(group).includes(preferred)) return preferred;
  if (groupDirection === 'RIGHT') return 'right';
  if (groupDirection === 'LEFT') return 'left';
  return end === 'source' ? 'right' : 'left';
};

export const elkSide = (side: PortSide): string => {
  if (side === 'left') return 'WEST';
  if (side === 'right') return 'EAST';
  if (side === 'top') return 'NORTH';
  return 'SOUTH';
};
