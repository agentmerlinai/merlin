/* Chart bodies for the wire-gap lab. Bar marks use the shared chart-bar series
   classes (pattern overlay from closed series registry, CostCut precedent) and
   HTML text labels outside any SVG. Curve plot uses ChartSeries strokes with
   graphics tokens and HTML axis legend — SVG carries no text nodes so measured
   contrast probes sample only real backdrop layers. */
import { Chart, ChartMarker, ChartPatternDefs, ChartSeries, Time, type TimeUnit } from '@merlin/ui';
import type { WireLabScoreRow } from './wire-gap-lab-model';
import { LabTickAxis } from './pool-horizon-chart';

export function QScoreChart({ rows }: { rows: readonly WireLabScoreRow[] }) {
  const maxQ = Math.max(1e-6, ...rows.map((r) => r.totalQUsd));
  const summary = rows.map((r) => `${r.label} Q $${r.totalQUsd.toFixed(3)}`).join('; ');
  return (
    <div id="wg-lab-q-scores">
      <Chart
        id="wg-lab-q-scores"
        label={`Stacked expected-cost Q by candidate (now + pool-switch charge + rollout). ${summary}.`}
        footer={
          <p className="wg-lab-note">
            Each bar stacks expected dollars: turn cost now + pool-switch charge (κ × cold-cache rebuild premium) + cost of future turns under the shared playbook. ◀ marks the chosen option; exact numbers are in the table below.
          </p>
        }
        series={[
          { label: 'Turn cost now', series: 1 },
          { label: 'Switch charge', series: 2 },
          { label: 'Future turns (μ)', series: 3 },
        ]}
      >
        <div className="wg-lab-q-rows">
          {rows.map((row) => (
            <div key={row.candidateIndex} className="wg-lab-q-row">
              <span className="wg-lab-q-name">{row.shortLabel}{row.isChosen ? ' ◀' : ''}</span>
              <span className="wg-lab-q-track" aria-hidden="true">
                <span className="chart-bar chart-bar--1" data-chart-mark="" style={{ inlineSize: `${(Math.max(0, row.costNowUsd) / maxQ) * 100}%` }} />
                <span className="chart-bar chart-bar--2" data-chart-mark="" style={{ inlineSize: `${(Math.max(0, row.switchNowUsd) / maxQ) * 100}%` }} />
                <span className="chart-bar chart-bar--3" data-chart-mark="" style={{ inlineSize: `${(Math.max(0, row.rolloutUsd) / maxQ) * 100}%` }} />
              </span>
              <span className="wg-lab-q-value">${row.totalQUsd.toFixed(3)}</span>
            </div>
          ))}
        </div>
      </Chart>
    </div>
  );
}

const S_VIEW_W = 656;
const S_VIEW_H = 216;
const S_LEFT = 16;
const S_SPAN = 624;
const S_TOP = 16;
const S_BOTTOM = 196;
const X_MAX_LOG = Math.log10(43_200);

const xOf = (tSec: number): number =>
  S_LEFT + (Math.log10(Math.max(1, Math.min(43_200, tSec))) / X_MAX_LOG) * S_SPAN;
const yOf = (p: number): number => S_BOTTOM - Math.min(1, Math.max(0, p)) * (S_BOTTOM - S_TOP);

const X_TICKS = [1, 60, 300, 3_600, 43_200] as const;
/* Pinned unit per tick yields exact `1 s`, `1 min`, `5 min`, `1 h`, `12 h`. */
const xTickUnit = (tSec: number): TimeUnit => (tSec < 60 ? 's' : tSec < 3_600 ? 'min' : 'h');
const X_TICK_LABELS = X_TICKS.map((seconds) => ({
  seconds, pct: (xOf(seconds) / S_VIEW_W) * 100, unit: xTickUnit(seconds), digits: 0,
}));

export function SurvivalChart({ points, markerLifeSec, markerMissProb }: {
  points: readonly { tSec: number; missProb: number }[];
  markerLifeSec: number;
  markerMissProb: number;
}) {
  const d = points.map((pt, i) => `${i === 0 ? 'M' : 'L'}${xOf(pt.tSec).toFixed(2)} ${yOf(pt.missProb).toFixed(2)}`).join(' ');
  const mx = xOf(markerLifeSec);
  const my = yOf(markerMissProb);
  return (
    <div id="wg-lab-survival">
      <Chart
        id="wg-lab-survival"
        label="Learned cache-miss probability P(G > t) as a function of remaining pool life after queue wait, logarithmic remaining-life axis from 1 second to 12 hours, miss probability from 0 to 100 percent."
        footer={
          <>
            <p className="wg-lab-note">
              Logarithmic remaining-life axis from <Time seconds={1} /> to <Time seconds={43_200} />. Vertical axis: miss chance from 0% (bottom) to 100% (top).
            </p>
            <p className="wg-lab-note">The curve shows m(t) = P(G &gt; t), the chance a pause outlasts cache life t for the current request (pause-band model on a warm lineage; trigger-marginal on cold start). Longer cache life always means lower miss chance. The square marks the chosen pool&apos;s usable life t when read (clamped to 1s–12h on this axis); its height on the curve is the pool&apos;s miss chance.</p>
          </>
        }
        series={[
          { label: 'Miss chance m(t)', series: 1 },
          { label: 'Chosen pool life t', series: 2 },
        ]}
      >
        <svg viewBox={`0 0 ${S_VIEW_W} ${S_VIEW_H}`} className="wg-lab-chart-svg" role="presentation" aria-hidden="true" focusable="false">
          <ChartPatternDefs />
          <g style={{ color: 'var(--text-secondary)' }}>
            <path d={`M${S_LEFT} ${S_TOP} V${S_BOTTOM} H${S_LEFT + S_SPAN}`} fill="none" stroke="currentColor" style={{ strokeWidth: 'var(--graphics-stroke-hair)' }} />
            {X_TICKS.map((t) => (
              <line key={t} x1={xOf(t)} x2={xOf(t)} y1={S_BOTTOM} y2={S_BOTTOM + 6} stroke="currentColor" style={{ strokeWidth: 'var(--graphics-stroke-hair)' }} />
            ))}
          </g>
          <ChartSeries series={1}>
            <path d={d} fill="none" stroke="currentColor" style={{ strokeWidth: 'var(--graphics-stroke-regular)' }} />
          </ChartSeries>
          <ChartSeries series={2}>
            <line x1={mx} x2={mx} y1={my} y2={S_BOTTOM} stroke="currentColor" style={{ strokeDasharray: 'var(--graphics-dash-short)', strokeWidth: 'var(--graphics-stroke-hair)' }} />
          </ChartSeries>
          <ChartMarker series={2} x={mx} y={my} />
        </svg>
        <LabTickAxis ticks={X_TICK_LABELS} />
      </Chart>
    </div>
  );
}
