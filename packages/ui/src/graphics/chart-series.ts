import type { GraphicsRoleConfig } from './roles.ts';

/* Ordered categorical series. The sequence is fixed: a chart never reorders or
   invents a series. Every entry carries a non-color channel so meaning survives
   a theme that collapses hues, greyscale print, and color-vision deficiency. */
export type ChartPatternName =
  | 'diagonal'
  | 'diagonal-reverse'
  | 'dots'
  | 'horizontal'
  | 'vertical'
  | 'grid'
  | 'cross'
  | 'zigzag';

export type ChartMarker = 'circle' | 'square' | 'diamond' | 'triangle' | 'plus' | 'ring' | 'bar' | 'star';
export type ChartLineStyle = 'solid' | 'short' | 'long' | 'dotted';

export type ChartSeriesConfig = GraphicsRoleConfig & {
  readonly index: number;
  readonly token: string;
  readonly pattern: ChartPatternName;
  readonly marker: ChartMarker;
  readonly line: ChartLineStyle;
};

export const CHART_SERIES_LIMIT = 8;

export const CHART_SERIES: readonly ChartSeriesConfig[] = Object.freeze([
  { index: 1, token: '--chart-series-1', pattern: 'diagonal', marker: 'circle', line: 'solid', channel: 'solid' },
  { index: 2, token: '--chart-series-2', pattern: 'diagonal-reverse', marker: 'square', line: 'short', channel: 'dashed' },
  { index: 3, token: '--chart-series-3', pattern: 'dots', marker: 'diamond', line: 'long', channel: 'dotted' },
  { index: 4, token: '--chart-series-4', pattern: 'horizontal', marker: 'triangle', line: 'solid', channel: 'solid' },
  { index: 5, token: '--chart-series-5', pattern: 'vertical', marker: 'plus', line: 'short', channel: 'dashed' },
  { index: 6, token: '--chart-series-6', pattern: 'grid', marker: 'ring', line: 'long', channel: 'dotted' },
  { index: 7, token: '--chart-series-7', pattern: 'cross', marker: 'bar', line: 'solid', channel: 'solid' },
  { index: 8, token: '--chart-series-8', pattern: 'zigzag', marker: 'star', line: 'short', channel: 'dashed' },
]);

export function chartSeriesOf(index: number): ChartSeriesConfig {
  if (!Number.isInteger(index) || index < 1 || index > CHART_SERIES_LIMIT) {
    throw new Error(`chart: series ${String(index)} is outside 1..${String(CHART_SERIES_LIMIT)}`);
  }
  const series = CHART_SERIES[index - 1];
  if (!series) throw new Error(`chart: missing series ${String(index)}`);
  return series;
}

export const chartPatternId = (prefix: string, index: number): string => `${prefix}-series-${String(chartSeriesOf(index).index)}`;
