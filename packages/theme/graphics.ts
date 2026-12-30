/* Shared drawing geometry for diagrams, charts, figures, and illustrations.
   One reading-scale unit keeps strokes, markers, dashes, and separators
   coherent across every graphics surface. Diagram-specific layout numbers
   derive from this source; components consume the generated custom properties. */

export const GRAPHICS = Object.freeze({
  /* Body text is 1rem at the default type scale; dividing by 16 makes one
     reading unit one pixel there and lets every drawing follow the type scale. */
  unit: 'calc(var(--font-size-body) / 16)',
  stroke: Object.freeze({
    hair: 'var(--border-width)',
    regular: 'calc(var(--border-width) * 2)',
    heavy: 'calc(var(--border-width) * 3)',
    separator: 'calc(var(--border-width) * 2)',
    /* Invisible hover width for a route. Paint stays hairline; the pointer
       target is wide enough to acquire without swallowing a parallel route. */
    hit: 'calc(8 * var(--graphics-unit))',
  }),
  dash: Object.freeze({
    short: 'calc(4 * var(--graphics-unit)) calc(4 * var(--graphics-unit))',
    long: 'calc(8 * var(--graphics-unit)) calc(6 * var(--graphics-unit))',
    dotted: 'calc(1 * var(--graphics-unit)) calc(4 * var(--graphics-unit))',
  }),
  pattern: Object.freeze({
    tile: 8,
    stroke: 1,
  }),
  gap: Object.freeze({
    tight: 2,
    base: 4,
    wide: 8,
  }),
  /* Rungs stay legible inside long-viewBox plots where chart units scale
     down; larger rungs overpower lines at screen size. */
  marker: Object.freeze({
    sm: 3,
    md: 5,
    lg: 8,
  }),
  shadow: Object.freeze({ gutter: 20 }),
} satisfies {
  unit: string;
  stroke: Record<'hair' | 'regular' | 'heavy' | 'separator' | 'hit', string>;
  dash: Record<'short' | 'long' | 'dotted', string>;
  pattern: { tile: number; stroke: number };
  gap: Record<'tight' | 'base' | 'wide', number>;
  marker: Record<'sm' | 'md' | 'lg', number>;
  shadow: { gutter: number };
});

const u = (value: number): string => `calc(${value} * var(--graphics-unit))`;

export function graphicsVars(): Record<string, string> {
  return {
    '--graphics-unit': GRAPHICS.unit,
    '--graphics-stroke-hair': GRAPHICS.stroke.hair,
    '--graphics-stroke-regular': GRAPHICS.stroke.regular,
    '--graphics-stroke-heavy': GRAPHICS.stroke.heavy,
    '--graphics-stroke-separator': GRAPHICS.stroke.separator,
    '--graphics-stroke-hit': GRAPHICS.stroke.hit,
    '--graphics-dash-short': GRAPHICS.dash.short,
    '--graphics-dash-long': GRAPHICS.dash.long,
    '--graphics-dash-dotted': GRAPHICS.dash.dotted,
    '--graphics-gap-tight': u(GRAPHICS.gap.tight),
    '--graphics-gap': u(GRAPHICS.gap.base),
    '--graphics-gap-wide': u(GRAPHICS.gap.wide),
    '--graphics-marker-sm': u(GRAPHICS.marker.sm),
    '--graphics-marker': u(GRAPHICS.marker.md),
    '--graphics-marker-lg': u(GRAPHICS.marker.lg),
    '--graphics-shadow-gutter': `${GRAPHICS.shadow.gutter}px`,
  };
}
