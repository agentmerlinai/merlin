/* Pool-life horizon chart (V4): one shared absolute domain across pools so
   bar lengths compare honestly, L2 Chart legend + DOM pattern bars for marks,
   and an HTML tick row (never SVG text) aligned to the same domain. */
import { Badge, Chart, Time, resolveGroupTimeFormat, type GroupTimeFormat, type TimeUnit } from '@merlin/ui';
import type { WireLabPoolRow } from './wire-gap-lab-model';

const DOMAIN_LADDER_SECONDS = [60, 300, 600, 900, 1_800, 3_600, 7_200, 10_800, 21_600, 43_200] as const;

/* Smallest ladder rung >= peak across every pool; beyond the ladder, round up
   to the next 12 h multiple so domain D stays positive and ticks stay whole. */
export function horizonDomainSeconds(rows: readonly WireLabPoolRow[]): number {
  const peak = Math.max(0, ...rows.flatMap((row) => [Math.max(0, row.lifeAfterSec), Math.max(0, row.queueWaitSec)]));
  const rung = DOMAIN_LADDER_SECONDS.find((step) => step >= peak);
  return rung ?? Math.ceil(peak / 43_200) * 43_200;
}

export type LabTimeTick = { seconds: number; pct: number; unit: TimeUnit; digits: number };

/* Shared HTML tick row for lab time axes: identical CSS positions labels on the
   exact mark coordinates; data-edge pins first/last inside the axis bounds. */
export function LabTickAxis({ ticks }: { ticks: readonly LabTimeTick[] }) {
  const last = ticks.length - 1;
  return (
    <div className="wg-lab-tick-axis">
      {ticks.map((tick, index) => (
        <span
          key={tick.seconds}
          className="wg-lab-tick"
          data-edge={index === 0 ? 'start' : index === last ? 'end' : undefined}
          style={{ insetInlineStart: `${tick.pct}%` }}
        >
          <Time variant="readout" seconds={tick.seconds} unit={tick.unit} digits={tick.digits} />
        </span>
      ))}
    </div>
  );
}

/* Four exact ticks [0, D/3, 2D/3, D]: every ladder rung divided by 3 is a
   whole second; pinned unit keeps all four labels exact and aligned. */
function horizonTicks(domain: number): readonly LabTimeTick[] {
  const unit: TimeUnit = domain <= 900 ? 's' : domain < 10_800 ? 'min' : 'h';
  return [0, 1, 2, 3].map((step) => {
    const seconds = (domain * step) / 3;
    return { seconds, pct: (step / 3) * 100, unit, digits: 0 };
  });
}

type HorizonSegment = { series: 1 | 2 | 3; seconds: number };

/* series1 + series2 = R_p always; series3 extends bar to queue wait w when w > R_p. */
function horizonSegments(lifeSec: number, waitSec: number): readonly HorizonSegment[] {
  const life = Math.max(0, lifeSec);
  const wait = Math.max(0, waitSec);
  const segments: readonly HorizonSegment[] = [
    { series: 1, seconds: Math.max(0, life - wait) },
    { series: 2, seconds: Math.min(life, wait) },
    { series: 3, seconds: Math.max(0, wait - life) },
  ];
  return segments.filter((segment) => segment.seconds > 0);
}

const HORIZON_LEGEND = [
  { label: 'Life left at read', series: 1 },
  { label: 'Life used while queued', series: 2 },
  { label: 'Queue overshoot beyond life', series: 3 },
] as const;

function HorizonTrack({ lifeSec, waitSec, domain }: { lifeSec: number; waitSec: number; domain: number }) {
  return (
    <div className="wg-lab-horizon-track" aria-hidden="true">
      {horizonSegments(lifeSec, waitSec).map((segment) => (
        <span
          key={segment.series}
          className={`chart-bar chart-bar--${segment.series}`}
          data-chart-mark=""
          style={{ inlineSize: `${(segment.seconds / domain) * 100}%` }}
        />
      ))}
    </div>
  );
}

function HorizonRow({ row, domain, group }: { row: WireLabPoolRow; domain: number; group: GroupTimeFormat }) {
  return (
    <div className="wg-lab-horizon-row">
      <div className="wg-lab-horizon-rowhead">
        <span className="wg-lab-pool-title">{row.label}</span>
        {row.netLifeSec <= 0 ? <Badge variant="warning">Cold at read</Badge> : null}
        <span className="wg-lab-horizon-life">
          R_p <Time variant="readout" seconds={Math.max(0, row.lifeAfterSec)} unit={group.unit} digits={group.digits} />
        </span>
      </div>
      <HorizonTrack lifeSec={row.lifeAfterSec} waitSec={row.queueWaitSec} domain={domain} />
    </div>
  );
}

export function PoolHorizonChart({ rows }: { rows: readonly WireLabPoolRow[] }) {
  const domain = horizonDomainSeconds(rows);
  const group = resolveGroupTimeFormat(rows.map((row) => Math.max(0, row.lifeAfterSec)));
  return (
    <Chart
      id="wg-lab-pool-horizons"
      label="Pool cache-life horizon chart on one shared absolute time scale from zero to the axis maximum. Bars left to right show usable life left at read, cache life consumed during queue wait, and queue overshoot beyond cache life. A Cold at read badge marks pools with no usable life left. Exact values are listed in the pool cards below."
      caption="Pool life versus queue wait on one shared time scale"
      series={HORIZON_LEGEND}
      footer={
        <p className="wg-lab-note">
          Every pool bar shares one 0 to <Time seconds={domain} /> scale; bars never rescale per pool. When life runs out during the queue wait, the pool is cold at read.
        </p>
      }
    >
      <div className="wg-lab-horizon-rows">
        {rows.map((row) => <HorizonRow key={row.name} row={row} domain={domain} group={group} />)}
        <LabTickAxis ticks={horizonTicks(domain)} />
      </div>
    </Chart>
  );
}
