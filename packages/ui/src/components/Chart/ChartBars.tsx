import type { CSSProperties } from 'react';
import { chartSeriesOf } from '../../graphics/chart-series';
import { valueShare } from '../../graphics/chart-scale';
import styles from './Chart.module.css';

export type ChartBarMarkBand = {
  kind: 'total' | 'delta';
  from: number;
  to: number;
};

export type ChartBarMarkProps = {
  series: number;
  /** Share of the track width for a horizontal bar. Vertical columns own
      their slot and value geometry in `style`, so they omit `share`. */
  share?: number;
  active?: boolean;
  className?: string;
  style?: CSSProperties;
  band?: ChartBarMarkBand;
};

/* One series paint for DOM bars. The registry owns the token and pattern
   channel; a caller style spreads last so a vertical column can own its slot
   and value box while horizontal bars keep the share-derived inline size.
   `data-chart-active` is a label only: every mark keeps the same hairline
   ring. */
export function ChartBarMark({ series, share, active = false, className, style, band }: ChartBarMarkProps) {
  if (share !== undefined && (!Number.isFinite(share) || share < 0 || share > 1)) {
    throw new Error(`chart: bar share must be in 0..1, got ${String(share)}`);
  }
  const config = chartSeriesOf(series);
  const classes = [styles['barMark'] ?? '', className ?? ''].filter(Boolean).join(' ');
  const size: CSSProperties = share === undefined ? {} : { inlineSize: `${String(share * 100)}%` };
  return (
    <span
      className={classes}
      style={{ ...size, backgroundColor: `var(${config.token})`, ...style }}
      data-chart-mark=""
      {...(band === undefined ? {} : {
        'data-chart-band-kind': band.kind,
        'data-chart-from': String(band.from),
        'data-chart-to': String(band.to),
      })}
      {...(active ? { 'data-chart-active': '' } : {})}
      aria-hidden="true"
    >
      <span
        className={styles['barFill'] ?? ''}
        data-chart-fill=""
        style={{ backgroundImage: `var(--graphics-pattern-${config.pattern})` }}
      />
    </span>
  );
}

export type ChartBarRow = {
  id: string;
  label: string;
  value: number;
  display: string;
  series: number;
  active?: boolean;
};

function BarsRow({ row, domainMax }: {
  row: ChartBarRow;
  domainMax: number;
}) {
  return (
    <li className={styles['barsRow'] ?? ''}>
      <span className={styles['barsName'] ?? ''} data-type-part="category" data-chart-category="" data-active={row.active ? '' : undefined}>
        {/* The hidden semibold copy locks the label track to the active
            weight, so highlighting a row moves no bar. */}
        <span className={styles['barsNameText'] ?? ''}>{row.label}</span>
        <span className={styles['barsNameSizer'] ?? ''} aria-hidden="true">{row.label}</span>
      </span>
      <span className={styles['barsTrack'] ?? ''}>
        <ChartBarMark series={row.series} share={valueShare(row.value, { min: 0, max: domainMax })} active={row.active ?? false} />
      </span>
      <span className={styles['barsValue'] ?? ''} data-type-part="value" data-chart-value-label="">{row.display}</span>
    </li>
  );
}

export type ChartBarsProps = {
  rows: readonly ChartBarRow[];
  domainMax: number;
};

/* Directly labelled horizontal bars on one shared domain. In-situ values and
   category labels replace the value-axis tick and gridline scaffold. */
export function ChartBars({ rows, domainMax }: ChartBarsProps) {
  return (
    <ul
      className={styles['bars'] ?? ''}
      data-chart-plot=""
      data-chart-orientation="horizontal"
      data-chart-domain-min="0"
      data-chart-domain-max={domainMax}
    >
      {rows.map((row) => <BarsRow key={row.id} row={row} domainMax={domainMax} />)}
    </ul>
  );
}
