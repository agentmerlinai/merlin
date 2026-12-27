/* The one viewport matrix the runtime law and the browser suites share. A
   hand list is how a route or a size escapes the gate: the law sweeps every
   manifest route at every entry here, and the browser suites read the same set.
   Three representatives cover phone, tablet, and desktop; 390 and 1440 also
   carry the interactive and exposed-state probes. */
export const LAW_VIEWPORTS: ReadonlyArray<{ width: number; height: number }> = Object.freeze([
  Object.freeze({ width: 390, height: 844 }),
  Object.freeze({ width: 768, height: 1024 }),
  Object.freeze({ width: 1440, height: 900 }),
]);

/* Geometry and seam laws sample the same three representatives instead of
   every breakpoint boundary; the boundary ladder was 18 loads per route. */
export const BOUNDARY_VIEWPORTS: ReadonlyArray<readonly [number, number]> = Object.freeze(
  LAW_VIEWPORTS.map(({ width, height }) => [width, height] as const),
);
