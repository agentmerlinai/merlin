import { Chart, ChartBars, ChartColumns, ChartMarker, ChartPatternDefs, ChartSeries, chartDomain, roleLegend, useChartPattern, type ChartBarRow, type ChartColumnStep } from '@merlin/ui';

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
  { label: 'Live 30m', series: 1, value: 4.733, display: '$4.733' },
  { label: 'Batch 30m', series: 2, value: 6.137, display: '$6.137' },
  { label: 'Bg8h 30m', series: 3, value: 6.22, display: '$6.220' },
];
const domBarRows: ChartBarRow[] = domRows.map((row) => ({ id: row.label, label: row.label, value: row.value, display: row.display, series: row.series }));
/* Domain bounds sit on the nice tick grid around every value and zero, so
   ticks cover the data without extending past the track. */
const domDomainMax = chartDomain(domRows.map((row) => row.value)).max;

const columnSteps: ChartColumnStep[] = [
  { id: 'start', label: 'Start', kind: 'total', value: 8, display: '8' },
  { id: 'cut', label: 'Cut', kind: 'delta', value: -3, display: '-3' },
  { id: 'flat', label: 'Flat', kind: 'delta', value: 0, display: '0' },
  { id: 'end', label: 'End', kind: 'total', value: 5, display: '5' },
];
const columnDomain = chartDomain(columnSteps.map((step) => step.value));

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
      <Chart label="DOM bar list of three options: Live 30m $4.733, Batch 30m $6.137, Bg8h 30m $6.220.">
        <ChartBars rows={domBarRows} domainMax={domDomainMax} />
      </Chart>
      <Chart label="Signed columns of a cut of 3 from 8 to 5, with a flat step at 0." series={roleLegend(columnSteps)}>
        <ChartColumns steps={columnSteps} domain={columnDomain} formatTick={(value) => (value < 0 ? `-${String(-value)}` : String(value))} />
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
