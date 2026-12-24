import { Chart, ChartPatternDefs, ChartSeries, useChartPattern } from '@merlin/ui';

const bars = [
  { label: 'Lorem', value: 45, series: 1 },
  { label: 'Ipsum', value: 35, series: 2 },
  { label: 'Dolor', value: 20, series: 3 },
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
    <Chart
      label="Bar chart of three lorem categories: 45, 35, and 20 percent."
      series={bars.map((bar) => ({ label: bar.label, value: `${String(bar.value)}%`, series: bar.series }))}
    >
      <svg viewBox="0 0 320 130" role="presentation" aria-hidden="true" focusable="false">
        <ChartPatternDefs />
        {bars.map((bar, index) => <Bar key={bar.label} x={24 + index * 100} value={bar.value} series={bar.series} />)}
      </svg>
    </Chart>
  ),
};
