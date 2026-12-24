import { useContext, useId, type ReactNode } from 'react';
import { GRAPHICS } from '@merlin/theme/graphics';
import { ArtFrame } from '../../internal/ArtFrame';
import { CHART_SERIES, chartPatternId, chartSeriesOf, type ChartPatternName } from '../../graphics/chart-series';
import { ChartContext } from '../../graphics/chart-context';
import styles from './Chart.module.css';

/* L2 chart frame. One figure, one accessible name, one legend/key built from
   the closed series registry. The plot stays SVG/DOM in the caller; a chart
   never owns a page-local palette or an unlabeled color swatch. */
export type ChartLegendItem = {
  label: string;
  value?: string;
  series: number;
};

export type ChartProps = {
  /** Pattern-id prefix base. Pass a stable id when the chart is server-rendered
      inside an island, where a generated id can differ at hydration. */
  id?: string;
  label: string;
  caption?: string;
  series?: readonly ChartLegendItem[];
  footer?: ReactNode;
  className?: string;
  framed?: boolean;
  children: ReactNode;
};

const useChartPrefix = (): string => `chart-${useId().replaceAll(':', '')}`;

/* One series wraps a mark family and exposes its token as currentColor. */
export function ChartSeries({ series, children }: { series: number; children: ReactNode }) {
  const config = chartSeriesOf(series);
  const style = { color: `var(${config.token})` };
  return <g style={style}>{children}</g>;
}

function PatternShape({ pattern }: { pattern: ChartPatternName }) {
  switch (pattern) {
    case 'diagonal':
      return <path d="M0 8 L8 0 M-2 2 L2 -2 M6 10 L10 6" />;
    case 'diagonal-reverse':
      return <path d="M0 0 L8 8 M-2 6 L2 10 M6 -2 L10 2" />;
    case 'dots':
      return <><circle cx="2" cy="2" r="1" /><circle cx="6" cy="6" r="1" /></>;
    case 'horizontal':
      return <path d="M0 2 H8 M0 6 H8" />;
    case 'vertical':
      return <path d="M2 0 V8 M6 0 V8" />;
    case 'grid':
      return <path d="M0 2 H8 M0 6 H8 M2 0 V8 M6 0 V8" />;
    case 'cross':
      return <path d="M0 8 L8 0 M0 0 L8 8" />;
    default:
      return <path d="M0 6 L4 2 L8 6" />;
  }
}

function PatternDefs({ prefix }: { prefix: string }) {
  return (
    <defs>
      {CHART_SERIES.map((series) => (
        <pattern
          key={series.index}
          id={chartPatternId(prefix, series.index)}
          width={GRAPHICS.pattern.tile}
          height={GRAPHICS.pattern.tile}
          patternUnits="userSpaceOnUse"
          fill="none"
          stroke="var(--chart-separator)"
          strokeWidth={GRAPHICS.pattern.stroke}
        >
          <PatternShape pattern={series.pattern} />
        </pattern>
      ))}
    </defs>
  );
}

export function ChartPatternDefs() {
  const prefix = useContext(ChartContext);
  if (!prefix) throw new Error('chart: ChartPatternDefs must sit inside <Chart>');
  return <PatternDefs prefix={prefix} />;
}

function ChartSwatch({ series }: { series: number }) {
  const contextPrefix = useContext(ChartContext);
  const generated = useChartPrefix();
  const config = chartSeriesOf(series);
  const local = `${contextPrefix ?? generated}-swatch-${String(config.index)}`;
  return (
    <svg className={styles['swatch']} viewBox="0 0 16 16" aria-hidden="true" focusable="false" style={{ color: `var(${config.token})` }}>
      <PatternDefs prefix={local} />
      <rect width="16" height="16" fill="currentColor" />
      <rect width="16" height="16" fill={`url(#${chartPatternId(local, series)})`} data-chart-pattern />
    </svg>
  );
}

export function ChartLegend({ items }: { items: readonly ChartLegendItem[] }) {
  return (
    <ul className={styles['legend']}>
      {items.map((item) => (
        <li key={item.series} className={styles['legendItem']}>
          <ChartSwatch series={item.series} />
          <span className={styles['legendLabel']}>{item.label}</span>
          {item.value !== undefined ? <span className={styles['legendValue']}>{item.value}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function Chart({ id, label, caption, series, footer, className, framed = true, children }: ChartProps) {
  const generated = useChartPrefix();
  const prefix = id === undefined ? generated : `chart-${id}`;
  return (
    <ChartContext.Provider value={prefix}>
      <ArtFrame
        component="Chart"
        role="img"
        label={label}
        caption={caption}
        legend={series && series.length > 0 ? <ChartLegend items={series} /> : undefined}
        footer={footer}
        framed={framed}
        className={className}
        data-chart=""
      >
        <div className={styles['chart']}>{children}</div>
      </ArtFrame>
    </ChartContext.Provider>
  );
}
