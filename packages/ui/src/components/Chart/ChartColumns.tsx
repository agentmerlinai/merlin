import type { CSSProperties } from 'react';
import { GRAPHICS } from '@merlin/theme/graphics';
import {
  chartTicks,
  signedBarExtent,
  slotSpan,
  thinBand,
  valueShare,
  type ChartDomain,
} from '../../graphics/chart-scale';
import { roleOf, roleSeries, type FavorableDirection } from '../../graphics/chart-series';
import { ChartBarMark } from './ChartBars';
import styles from './Chart.module.css';

/* Vertical signed columns on one caller-owned domain. Every column anchors on
   the zero axis: totals and increases grow up, decreases grow down below the
   zero line, and a zero delta paints a flat tick on the axis rather than a
   minimum slab. Slot geometry is single-sourced in chart-scale (slotSpan/
   signedBarExtent), so columns, value labels, and categories share edges by
   construction. Paint direction comes from the kit role map: the caller never
   assigns a series to a step. */
export type ChartColumnStep = {
  id: string;
  label: string;
  kind: 'total' | 'delta';
  value: number;
  active?: boolean;
  display: string;
};

export type ChartColumnsProps = {
  steps: readonly ChartColumnStep[];
  domain: ChartDomain;
  formatTick?: (value: number) => string;
  favorable?: FavorableDirection;
};

const MIN_MARK_SHARE = GRAPHICS.chart.minMark / GRAPHICS.chart.plotBlock;
const sharePct = (value: number, domain: ChartDomain): string => String(valueShare(value, domain) * 100);

const extentOf = (step: ChartColumnStep, domain: ChartDomain) =>
  signedBarExtent(step.value, domain, MIN_MARK_SHARE);

const columnStyle = (step: ChartColumnStep, index: number, count: number, domain: ChartDomain): CSSProperties => {
  const span = slotSpan(index, count, GRAPHICS.chart.brickShare);
  const base = { left: `${span.left}%`, inlineSize: `${span.width}%` };
  const extent = extentOf(step, domain);
  if (extent.zero) return { ...base, bottom: `${sharePct(0, domain)}%` };
  return {
    ...base,
    bottom: `${sharePct(extent.low, domain)}%`,
    height: `${String(valueShare(extent.high, domain) * 100 - valueShare(extent.low, domain) * 100)}%`,
  };
};

/* The label clears the painted edge of the same bar: above a rising bar and
   below a falling bar, so negative values label under the zero axis. */
const valueStyle = (step: ChartColumnStep, index: number, count: number, domain: ChartDomain): CSSProperties => {
  const extent = extentOf(step, domain);
  const centre = slotSpan(index, count, GRAPHICS.chart.brickShare).centre;
  if (step.value < 0) {
    return { left: `${centre}%`, bottom: `calc(${sharePct(extent.low, domain)}% - var(--graphics-gap-tight))` };
  }
  return { left: `${centre}%`, bottom: `calc(${sharePct(extent.high, domain)}% + var(--graphics-gap-tight))` };
};

function Column({ step, index, count, domain, favorable }: {
  step: ChartColumnStep;
  index: number;
  count: number;
  domain: ChartDomain;
  favorable: FavorableDirection;
}) {
  const extent = extentOf(step, domain);
  const series = roleSeries(roleOf(step.kind, step.value), favorable);
  const band = { kind: step.kind, from: 0, to: step.value };
  if (extent.zero) {
    return (
      <ChartBarMark
        series={series}
        active={step.active ?? false}
        className={styles['columnZeroTick'] ?? ''}
        style={columnStyle(step, index, count, domain)}
        band={band}
      />
    );
  }
  const thin = thinBand(valueShare(extent.high, domain) - valueShare(extent.low, domain), GRAPHICS.chart.plotBlock);
  const classes = [styles['columnBar'] ?? '', thin ? styles['barThin'] ?? '' : ''].filter(Boolean).join(' ');
  return (
    <ChartBarMark
      series={series}
      active={step.active ?? false}
      className={classes}
      style={columnStyle(step, index, count, domain)}
      band={band}
    />
  );
}

function ColumnValue({ step, index, count, domain }: {
  step: ChartColumnStep;
  index: number;
  count: number;
  domain: ChartDomain;
}) {
  const classes = [styles['columnValue'] ?? '', step.value < 0 ? styles['columnValueDown'] ?? '' : ''].filter(Boolean).join(' ');
  return (
    <span
      className={classes}
      style={valueStyle(step, index, count, domain)}
      data-type-part="value"
      data-chart-value-label=""
      data-active={step.active ? '' : undefined}
      aria-hidden="true"
    >
      {step.display}
    </span>
  );
}

function ColumnGridlines({ ticks, domain }: { ticks: readonly number[]; domain: ChartDomain }) {
  return (
    <>
      {ticks.filter((tick) => tick !== 0).map((tick) => (
        <span
          key={tick}
          className={styles['columnGridline'] ?? ''}
          data-chart-gridline=""
          data-chart-tick-value={String(tick)}
          style={{ bottom: `${sharePct(tick, domain)}%` }}
          aria-hidden="true"
        />
      ))}
    </>
  );
}

function ColumnTick({ tick, domain, formatTick }: {
  tick: number;
  domain: ChartDomain;
  formatTick: (value: number) => string;
}) {
  const fraction = valueShare(tick, domain);
  return (
    <span
      className={styles['columnGutterTick'] ?? ''}
      data-chart-tick=""
      data-chart-tick-value={tick}
      style={{ top: `clamp(0px, calc(${String((1 - fraction) * 100)}% - var(--graphics-chart-tick-block) / 2), calc(100% - var(--graphics-chart-tick-block)))` }}
    >
      {formatTick(tick)}
    </span>
  );
}

function ColumnTicks({ ticks, domain, formatTick }: {
  ticks: readonly number[];
  domain: ChartDomain;
  formatTick: (value: number) => string;
}) {
  return (
    <div className={styles['columnGutter'] ?? ''} aria-hidden="true">
      {ticks.map((tick) => <ColumnTick key={tick} tick={tick} domain={domain} formatTick={formatTick} />)}
    </div>
  );
}

function ColumnPlot({ steps, ticks, domain, favorable }: {
  steps: readonly ChartColumnStep[];
  ticks: readonly number[];
  domain: ChartDomain;
  favorable: FavorableDirection;
}) {
  const count = steps.length;
  return (
    <div
      className={styles['columnPlot'] ?? ''}
      data-chart-plot=""
      data-chart-orientation="vertical"
      data-chart-domain-min={domain.min}
      data-chart-domain-max={domain.max}
    >
      <span className={styles['columnAxis'] ?? ''} style={{ bottom: `${sharePct(0, domain)}%` }} aria-hidden="true" />
      <ColumnGridlines ticks={ticks} domain={domain} />
      {steps.map((step, index) => (
        <Column key={step.id} step={step} index={index} count={count} domain={domain} favorable={favorable} />
      ))}
      {steps.map((step, index) => (
        <ColumnValue key={step.id} step={step} index={index} count={count} domain={domain} />
      ))}
    </div>
  );
}

function ColumnCats({ steps }: { steps: readonly ChartColumnStep[] }) {
  return (
    <div className={styles['columnCats'] ?? ''}>
      {steps.map((step) => (
        <span key={step.id} className={styles['columnCat'] ?? ''} data-type-part="category" data-chart-category="" data-active={step.active ? '' : undefined}>{step.label}</span>
      ))}
    </div>
  );
}

export function ChartColumns({ steps, domain, formatTick, favorable = 'decrease' }: ChartColumnsProps) {
  const ticks = chartTicks(domain);
  const format = formatTick ?? ((value: number): string => String(value));
  return (
    <div className={styles['columns'] ?? ''}>
      <div className={styles['columnBody'] ?? ''}>
        <ColumnTicks ticks={ticks} domain={domain} formatTick={format} />
        <div className={styles['columnStage'] ?? ''}>
          <ColumnPlot steps={steps} ticks={ticks} domain={domain} favorable={favorable} />
        </div>
      </div>
      <ColumnCats steps={steps} />
    </div>
  );
}
