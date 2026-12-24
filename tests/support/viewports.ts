import { DEFAULT_LAYOUT } from '../../packages/theme/layout.ts';

/* The one viewport matrix the runtime law and the browser suites share. A
   hand list is how a route or a size escapes the gate: the law sweeps every
   manifest route at every entry here, and the deck tests read the same set. */
export const LAW_VIEWPORTS: ReadonlyArray<{ width: number; height: number }> = Object.freeze([
  Object.freeze({ width: 320, height: 568 }),
  Object.freeze({ width: 360, height: 640 }),
  Object.freeze({ width: 375, height: 812 }),
  Object.freeze({ width: 390, height: 844 }),
  Object.freeze({ width: 768, height: 1024 }),
  Object.freeze({ width: 1440, height: 900 }),
]);

/* Layout geometry is a boundary law: derive the widths from the same
   breakpoint table layoutCss emits, not a second hand list. Each rung tests
   the pixel below, the rung itself, and the pixel above where room permits. */
const breakpointPx = (length: string): number => parseFloat(length) * (length.endsWith('px') ? 1 : 16);
const boundaryWidths = (): number[] => {
  const widths = new Set<number>([320, 375, 1440]);
  for (const length of Object.values(DEFAULT_LAYOUT.breakpoints)) {
    const px = Math.round(breakpointPx(length));
    widths.add(px - 1);
    widths.add(px);
    widths.add(px + 1);
  }
  return [...widths].filter((width) => width > 0).sort((a, b) => a - b);
};
const heightFor = (width: number): number => (width <= 480 ? 812 : width <= 768 ? 1024 : 900);
export const BOUNDARY_VIEWPORTS: ReadonlyArray<readonly [number, number]> = Object.freeze(
  boundaryWidths().map((width) => [width, heightFor(width)] as const),
);
