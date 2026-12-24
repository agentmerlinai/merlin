/* Page-owned abstract charts for the deck preview. Copy and data are lorem
   placeholders; labels stay HTML so they read type tokens at every width. */

import type { ReactNode } from 'react';
import {
  Chart,
  ChartPatternDefs,
  ChartSeries,
  useChartPattern,
} from '@merlin/ui';

export type DeckChartKind = 'line' | 'bar' | 'pie';

const PLOT = 100;
const BAR_WIDTH = 12;
const PIE_CENTER = 60;
const PIE_RADIUS = 50;

const LINE = {
  label: 'Line graph of lorem series over four quarters: 22, 46, 38, and 68 percent.',
  x: ['Q1', 'Q2', 'Q3', 'Q4'],
  ticks: [0, 20, 40, 60, 80],
  values: [22, 46, 38, 68],
  max: 80,
} as const;

const BAR = {
  label: 'Bar chart of four lorem categories: 24, 58, 43, and 72 percent.',
  x: ['Lorem', 'Ipsum', 'Dolor', 'Sit'],
  ticks: [0, 20, 40, 60, 80],
  values: [24, 58, 43, 72],
  max: 80,
} as const;

const PIE = {
  label: 'Pie chart: lorem 45 percent, ipsum 35 percent, dolor 20 percent.',
  slices: [
    { label: 'Lorem', value: 45 },
    { label: 'Ipsum', value: 35 },
    { label: 'Dolor', value: 20 },
  ],
} as const satisfies { label: string; slices: ReadonlyArray<{ label: string; value: number }> };

function yOf(value: number, max: number): number {
  return PLOT - (value / max) * PLOT;
}

function xOf(index: number, count: number): number {
  return ((index + 0.5) / count) * PLOT;
}

function linePath(values: readonly number[], max: number): string {
  return values
    .map((value, index) => `${index === 0 ? 'M' : 'L'}${xOf(index, values.length)} ${yOf(value, max)}`)
    .join(' ');
}

function polar(angle: number): [number, number] {
  const radians = ((angle - 90) * Math.PI) / 180;
  return [PIE_CENTER + PIE_RADIUS * Math.cos(radians), PIE_CENTER + PIE_RADIUS * Math.sin(radians)];
}

function wedgePath(start: number, sweep: number): string {
  const [x0, y0] = polar(start);
  const [x1, y1] = polar(start + sweep);
  const large = sweep > 180 ? 1 : 0;
  return `M ${PIE_CENTER} ${PIE_CENTER} L ${x0} ${y0} A ${PIE_RADIUS} ${PIE_RADIUS} 0 ${large} 1 ${x1} ${y1} Z`;
}

function pieGeometry() {
  let start = 0;
  return PIE.slices.map((slice) => {
    const sweep = (slice.value / 100) * 360;
    const d = wedgePath(start, sweep);
    start += sweep;
    return { ...slice, d };
  });
}

const PIE_GEOMETRY = pieGeometry();
const PIE_SERIES = PIE.slices.map((slice, index) => ({
  label: slice.label,
  value: `${String(slice.value)}%`,
  series: index + 1,
}));

function ChartScene({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <Chart id={id} className="home-deck__chart" label={label} framed={false}>
      {children}
    </Chart>
  );
}

function TickLabels({ ticks, max }: { ticks: readonly number[]; max: number }) {
  return (
    <div className="home-deck__axis-y" aria-hidden="true">
      {[...ticks].reverse().map((tick) => (
        <span key={tick} className="home-deck__tick" style={{ top: `${yOf(tick, max)}%` }}>
          {tick}%
        </span>
      ))}
    </div>
  );
}

function Axes({ ticks, max }: { ticks: readonly number[]; max: number }) {
  const ys = ticks.map((tick) => yOf(tick, max));
  return (
    <g className="home-deck__axes">
      <path className="home-deck__axis-line" d="M0 0 V100 M0 100 H100" />
      {ys.map((y) => <path key={y} className="home-deck__axis-line" d={`M0 ${y} H3`} />)}
    </g>
  );
}

function XLabels({ labels }: { labels: readonly string[] }) {
  return (
    <div className="home-deck__axis-x" aria-hidden="true">
      {labels.map((label) => <span key={label}>{label}</span>)}
    </div>
  );
}

function CartesianChart(props: {
  id: string;
  label: string;
  x: readonly string[];
  ticks: readonly number[];
  max: number;
  children: ReactNode;
}) {
  return (
    <ChartScene id={props.id} label={props.label}>
      <div className="home-deck__chart-body home-deck__chart-body--cartesian">
        <TickLabels ticks={props.ticks} max={props.max} />
        <div className="home-deck__plot-column">
          <svg
            className="home-deck__plot"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            <Axes ticks={props.ticks} max={props.max} />
            {props.children}
          </svg>
          <XLabels labels={props.x} />
        </div>
      </div>
    </ChartScene>
  );
}

function LineChart() {
  const dots = LINE.values.map((value, index) => ({
    x: xOf(index, LINE.values.length),
    y: yOf(value, LINE.max),
  }));
  return (
    <CartesianChart id="home-deck-line" label={LINE.label} x={LINE.x} ticks={LINE.ticks} max={LINE.max}>
      <ChartSeries series={2}>
        <g className="home-deck__series">
          <path className="home-deck__series-line" d={linePath(LINE.values, LINE.max)} />
          {dots.map((dot) => (
            <path key={dot.x} className="home-deck__series-dot" d={`M${dot.x} ${dot.y} h0.01`} />
          ))}
        </g>
      </ChartSeries>
    </CartesianChart>
  );
}

function BarChart() {
  const bars = BAR.values.map((value, index) => ({
    x: xOf(index, BAR.values.length) - BAR_WIDTH / 2,
    y: yOf(value, BAR.max),
    height: PLOT - yOf(value, BAR.max),
  }));
  return (
    <CartesianChart id="home-deck-bar" label={BAR.label} x={BAR.x} ticks={BAR.ticks} max={BAR.max}>
      <ChartSeries series={1}>
        <g className="home-deck__series">
          {bars.map((bar) => (
            <rect key={bar.x} className="home-deck__bar" x={bar.x} y={bar.y} width={BAR_WIDTH} height={bar.height} />
          ))}
        </g>
      </ChartSeries>
    </CartesianChart>
  );
}

function PieSlice({ slice, index }: { slice: (typeof PIE_GEOMETRY)[number]; index: number }) {
  const pattern = useChartPattern(index + 1);
  return (
    <ChartSeries series={index + 1}>
      <path className="home-deck__slice" d={slice.d} />
      <path className="home-deck__slice-pattern" d={slice.d} fill={pattern} data-chart-pattern pointerEvents="none" />
    </ChartSeries>
  );
}

function PieChart() {
  return (
    <Chart id="home-deck-pie" className="home-deck__chart" label={PIE.label} series={PIE_SERIES} framed={false}>
      <div className="home-deck__chart-body home-deck__chart-body--pie">
        <svg className="home-deck__pie-svg" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
          <ChartPatternDefs />
          {PIE_GEOMETRY.map((slice, index) => (
            <PieSlice key={slice.label} slice={slice} index={index} />
          ))}
        </svg>
      </div>
    </Chart>
  );
}

export function DeckChart({ kind }: { kind: DeckChartKind }) {
  if (kind === 'line') return <LineChart />;
  if (kind === 'bar') return <BarChart />;
  return <PieChart />;
}
