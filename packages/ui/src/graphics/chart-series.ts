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

export type FavorableDirection = 'decrease' | 'increase';

export type ChartRole = 'total' | 'decrease' | 'increase' | 'zero';

export type ChartRoleStep = {
  readonly kind: 'total' | 'delta';
  readonly value: number;
};

/* Role slots read the leading categorical slots, the same palette a series
   chart uses. Meaning is chart-local: in-situ labels and axis position name
   its roles; a legend is optional when every mark is labelled in situ.
   Zero keeps the neutral ink; a favorable and an
   adverse delta take the next two chromatic slots. Slots 5..7 stay unused
   categorical headroom in the closed registry. */
export const CHART_ROLE_SERIES: Readonly<Record<ChartRole, number>> = Object.freeze({
  total: 1, decrease: 2, increase: 3, zero: 8,
});

export const CHART_ROLE_LABELS: Readonly<Record<ChartRole, string>> = Object.freeze({
  total: 'Total', decrease: 'Decrease', increase: 'Increase', zero: 'No change',
});

const CHART_ROLE_ORDER: readonly ChartRole[] = ['total', 'decrease', 'increase', 'zero'];

export function roleOf(kind: 'total' | 'delta', value: number): ChartRole {
  if (kind === 'total') return 'total';
  if (!Number.isFinite(value)) throw new Error(`chart: role value must be finite, got ${String(value)}`);
  if (value === 0) return 'zero';
  return value < 0 ? 'decrease' : 'increase';
}

export function roleSeries(role: ChartRole, favorable: FavorableDirection = 'decrease'): number {
  if (role === 'total' || role === 'zero') return CHART_ROLE_SERIES[role];
  const favorableRole: ChartRole = favorable === 'decrease' ? 'decrease' : 'increase';
  return CHART_ROLE_SERIES[role === favorableRole ? 'decrease' : 'increase'];
}

export type ChartLegendMark = 'point' | 'bar';

export type ChartRoleLegendItem = { label: string; series: number; mark: ChartLegendMark };

export function roleLegend(
  steps: readonly ChartRoleStep[],
  favorable: FavorableDirection = 'decrease',
): ChartRoleLegendItem[] {
  const present = new Set(steps.map((step) => roleOf(step.kind, step.value)));
  return CHART_ROLE_ORDER.filter((role) => present.has(role)).map((role) => ({
    label: CHART_ROLE_LABELS[role],
    series: roleSeries(role, favorable),
    mark: 'bar',
  }));
}
