import { Chart, ChartMarker, ChartPatternDefs, ChartSeries, useChartPattern } from '@merlin/ui';

const bars = [
  { label: 'Lorem', value: 45, series: 1 },
  { label: 'Ipsum', value: 35, series: 2 },
  { label: 'Dolor', value: 20, series: 3 },
];

const LINE_SERIES = [
  { series: 1, d: 'M30 90 L160 50 L290 75', points: [[30, 90], [160, 50], [290, 75]] },
  { series: 2, d: 'M30 100 L160 70 L290 70', points: [[30, 100], [160, 70], [290, 70]] },
];

const domRows = [
  { label: 'Live 30m', series: 1, width: 100, value: '$4.733' },
  { label: 'Batch 30m', series: 2, width: 74, value: '$6.137' },
  { label: 'Bg8h 30m', series: 3, width: 61, value: '$6.220' },
];

function Bar({ x, value, series }: { x: number; value: number; series: number }) {
  const pattern = useChartPattern(series);
  const height = value * 1.4;
  return (
    <ChartSeries series={series}>
      <rect x={x} y={110 - height} width="54" height={height} rx="4" fill="currentColor" />
      <rect x={x} y={110 - height} width="54" height={height} rx="4" style={{ fill: pattern }} data-chart-pattern pointerEvents="none" />
    </ChartSeries>
  );
}

export const chartShowcase = {
  id: 'chart',
  title: 'Chart',
  description:
    'One chart figure with a fixed series registry, pattern and marker channels, a text legend, and shared graphics geometry. Plots stay SVG/DOM and read the one chart palette.',
  render: () => (
    <div className="ds-chart-variants">
      <Chart
        label="Bar chart of three lorem categories: 45, 35, and 20 percent."
        series={bars.map((bar) => ({ label: bar.label, value: `${String(bar.value)}%`, series: bar.series }))}
      >
        <svg viewBox="0 0 320 130" role="presentation" aria-hidden="true" focusable="false">
          <ChartPatternDefs />
          {bars.map((bar, index) => <Bar key={bar.label} x={24 + index * 100} value={bar.value} series={bar.series} />)}
        </svg>
      </Chart>
      <Chart
        label="DOM bar list of three options: Live 30m $4.733, Batch 30m $6.137, Bg8h 30m $6.220."
        series={domRows.map((row) => ({ label: row.label, value: row.value, series: row.series }))}
      >
        <div className="ds-chart-bars">
          {domRows.map((row) => (
            <div key={row.label} className="ds-chart-bar-row">
              <span className="ds-chart-bar-name">{row.label}</span>
              <span className="ds-chart-bar-track">
                <span className={`chart-bar chart-bar--${String(row.series)}`} data-chart-mark=""
                  style={{ inlineSize: `${String(row.width)}%` }} />
              </span>
              <span className="ds-chart-bar-value">{row.value}</span>
            </div>
          ))}
        </div>
      </Chart>
      <Chart
        label="Line chart of two series at three steps. Alpha rises from 3 to 6 then drops to 4; Beta rises from 2 to 5 and holds. Circle and square markers name each series."
        series={[
          { label: 'Alpha', series: 1 },
          { label: 'Beta', series: 2 },
        ]}
      >
        <svg viewBox="0 0 320 130" role="presentation" aria-hidden="true" focusable="false">
          <ChartPatternDefs />
          {LINE_SERIES.map((line) => (
            <ChartSeries key={line.series} series={line.series}>
              <path d={line.d} fill="none" stroke="currentColor"
                style={{ strokeWidth: 'var(--graphics-stroke-regular)', strokeDasharray: line.series === 2 ? 'var(--graphics-dash-short)' : undefined }} />
            </ChartSeries>
          ))}
          {LINE_SERIES.flatMap((line) => line.points.map(([x, y]) => (
            <ChartMarker key={`${String(line.series)}-${String(x)}`} series={line.series} x={x} y={y} size="md" />
          )))}
        </svg>
      </Chart>
    </div>
  ),
};
