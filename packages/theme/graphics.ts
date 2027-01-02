/* Shared drawing geometry for diagrams, charts, figures, and illustrations.
   One reading-scale unit keeps strokes, markers, dashes, and separators
   coherent across every graphics surface. Diagram-specific layout numbers
   derive from this source; components consume the generated custom properties. */

import { CHART_PATTERN, CHART_PATTERN_NAMES, patternCssImage } from './chart-pattern.ts';

export { patternCssImage, patternSvgGeometry } from './chart-pattern.ts';
export type { ChartPatternGeometry } from './chart-pattern.ts';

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
  pattern: CHART_PATTERN,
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
  /* Chart geometry single source: plot block and label band, brick width
     share, minimum inline track, and gutter/track/tick sizes. CSS reads the
     generated custom properties rather than literal unit multiples. */
  chart: Object.freeze({
    plotBlock: 96,
    labelBand: 24,
    minMark: 3,
    brickShare: 0.8,
    plotMinInline: 260,
    gutter: 32,
    trackBlock: 24,
    tickBlock: 16,
    /* Reserved value-label column in horizontal bars: a state change swaps the
       number, never the track width. */
    valueInline: 56,
  }),
  /* Illustration geometry single source. Steps repeat across the sheet;
     named values are single-use geometry with no existing rung. */
  illustration: Object.freeze({
    u12: 12,
    u16: 16,
    u24: 24,
    u28: 28,
    u48: 48,
    icon: 20,
    iconHero: 22,
    medallionHero: 30,
    linkLane: 72,
    horizon: 80,
    arrowHalf: 6,
    arrowHeight: 10,
  }),
} satisfies {
  unit: string;
  stroke: Record<'hair' | 'regular' | 'heavy' | 'separator' | 'hit', string>;
  dash: Record<'short' | 'long' | 'dotted', string>;
  pattern: { tile: number; stroke: number; pitch: number };
  gap: Record<'tight' | 'base' | 'wide', number>;
  marker: Record<'sm' | 'md' | 'lg', number>;
  shadow: { gutter: number };
  chart: {
    plotBlock: number;
    labelBand: number;
    minMark: number;
    brickShare: number;
    plotMinInline: number;
    gutter: number;
    trackBlock: number;
    tickBlock: number;
    valueInline: number;
  };
  illustration: {
    u12: number;
    u16: number;
    u24: number;
    u28: number;
    u48: number;
    icon: number;
    iconHero: number;
    medallionHero: number;
    linkLane: number;
    horizon: number;
    arrowHalf: number;
    arrowHeight: number;
  };
});

const u = (value: number): string => `calc(${value} * var(--graphics-unit))`;

function baseVars(): Record<string, string> {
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
  };
}

function scaleVars(): Record<string, string> {
  return {
    '--graphics-gap-tight': u(GRAPHICS.gap.tight),
    '--graphics-gap': u(GRAPHICS.gap.base),
    '--graphics-gap-wide': u(GRAPHICS.gap.wide),
    '--graphics-marker-sm': u(GRAPHICS.marker.sm),
    '--graphics-marker': u(GRAPHICS.marker.md),
    '--graphics-marker-lg': u(GRAPHICS.marker.lg),
    '--graphics-shadow-gutter': `${GRAPHICS.shadow.gutter}px`,
  };
}

function patternImageVars(): Record<string, string> {
  return Object.fromEntries(
    CHART_PATTERN_NAMES.map((name) => [`--graphics-pattern-${name}`, patternCssImage(name)]),
  );
}

function patternChartVars(): Record<string, string> {
  const { chart, pattern } = GRAPHICS;
  return {
    '--graphics-pattern-ink': 'var(--chart-pattern-ink)',
    '--graphics-pattern-pitch': u(pattern.pitch),
    '--graphics-pattern-tile': u(pattern.tile),
    '--graphics-chart-plot-block': u(chart.plotBlock),
    '--graphics-chart-label-band': u(chart.labelBand),
    '--graphics-chart-min-mark': u(chart.minMark),
    '--graphics-chart-plot-min-inline': u(chart.plotMinInline),
    '--graphics-chart-gutter': u(chart.gutter),
    '--graphics-chart-track-block': u(chart.trackBlock),
    '--graphics-chart-tick-block': u(chart.tickBlock),
    '--graphics-chart-value-inline': u(chart.valueInline),
    ...patternImageVars(),
  };
}

function illustrationVars(): Record<string, string> {
  const g = GRAPHICS.illustration;
  return {
    '--graphics-illustration-u12': u(g.u12),
    '--graphics-illustration-u16': u(g.u16),
    '--graphics-illustration-u24': u(g.u24),
    '--graphics-illustration-u28': u(g.u28),
    '--graphics-illustration-u48': u(g.u48),
    '--graphics-illustration-icon': u(g.icon),
    '--graphics-illustration-icon-hero': u(g.iconHero),
    '--graphics-illustration-medallion-hero': u(g.medallionHero),
    '--graphics-illustration-link-lane': u(g.linkLane),
    '--graphics-illustration-horizon': u(g.horizon),
    '--graphics-illustration-arrow-half': u(g.arrowHalf),
    '--graphics-illustration-arrow-height': u(g.arrowHeight),
  };
}

export function graphicsVars(): Record<string, string> {
  return { ...baseVars(), ...scaleVars(), ...patternChartVars(), ...illustrationVars() };
}
