import { Button, Time, formatTimeText, resolveGroupTimeFormat } from '@merlin/ui';
import { CATALOG_DATE, type ProviderProfile } from '../../data/batch-catalog.ts';
import { estimateQueue, type EstimationInputs } from '../../data/batch-estimation.ts';
import { TIE_MARGIN, formatNumber } from '../../data/batch-workloads.ts';
import { DASH, int, pct, usd } from './calculator-format.ts';
import { Stat, Wrappable } from './calculator-fields.tsx';

type Estimate = ReturnType<typeof estimateQueue>;
type Costs = NonNullable<Estimate['costsPer1000']>;

const disk = (value: number | null): string =>
  value === null ? DASH : `${formatNumber(value, 1)} GiB`;

const perHour = (per1000: number, jobsPerHour: number): number => per1000 * jobsPerHour / 1000;

function PrimarySaving({ out, inputs }: { out: Estimate; inputs: EstimationInputs }) {
  const saved = out.feasible && out.expectedCostPer1000 !== null && out.liveExpectedCostPer1000 !== null
    ? `${usd(perHour(out.liveExpectedCostPer1000 - out.expectedCostPer1000, inputs.jobsPerHour))}/h · ${pct(out.savingVsLive, 1)}`
    : DASH;
  return (
    <div className="batch-calc-primary">
      <span className="batch-calc-primary-label">Expected saving vs live-only at {int(inputs.jobsPerHour)} runs/h</span>
      <span className="batch-calc-primary-value">{saved}</span>
    </div>
  );
}

function FeasibleStatus({ out, inputs, profile }: {
  out: Estimate;
  inputs: EstimationInputs;
  profile: ProviderProfile;
}) {
  const mode = inputs.mode === 'auto' ? 'Auto' : profile.tiers.find((tier) => tier.id === inputs.mode)?.label;
  const deadline = inputs.deadlineSeconds;
  return (
    <>
      {'Feasible — '}{mode}{' schedule · mean completion '}
      <Time seconds={out.meanCompletionSeconds ?? 0} />
      {' · peak RAM '}{formatNumber(out.peakRamGiB, 1)}{' / '}{int(inputs.machineRamGiB)}{' GiB · sizing snapshot disk '}{disk(out.sizingFrozenDiskGiB)}.
      {deadline === null ? null : <> Fits the <Time seconds={deadline} /> deadline.</>}
    </>
  );
}

function StatusLine({ out, inputs, profile }: {
  out: Estimate;
  inputs: EstimationInputs;
  profile: ProviderProfile;
}) {
  const liveNote = out.liveExpectedCostPer1000 === null ? ''
    : ` Live only would cost ${usd(perHour(out.liveExpectedCostPer1000, inputs.jobsPerHour))}/h at ${int(inputs.jobsPerHour)} runs/h. No saving claimed.`;
  return (
    <p className="batch-calc-status" role="status">
      {out.feasible
        ? <FeasibleStatus out={out} inputs={inputs} profile={profile} />
        : `Not feasible — ${out.reason ?? 'constraints not met'}.${liveNote}`}
    </p>
  );
}

type TradeRow = { name: string; ariaName: string; series: number; value: number };

/* Tradeoff bars are DOM, not SVG: a stretched SVG would distort the series
   pattern at wide widths, and Chart pattern ids mismatch across the SSR island
   boundary. Fill width is data; color and hatch read the closed series registry
   (1 diagonal, 2 diagonal-reverse, 3 dots) at constant screen size. */
function TradeoffChart({ out, inputs, profile }: {
  out: Estimate; inputs: EstimationInputs; profile: ProviderProfile;
}) {
  const scale = inputs.jobsPerHour / 1000;
  const selectedLabel = inputs.mode === 'auto' ? 'Auto' : profile.tiers.find((tier) => tier.id === inputs.mode)?.label;
  const rows: TradeRow[] = [
    { name: 'Live only', ariaName: 'Live only', series: 1, value: (out.liveExpectedCostPer1000 ?? 0) * scale },
    ...(inputs.mode === 'live' || out.expectedCostPer1000 === null || selectedLabel === undefined ? [] : [
      { name: selectedLabel, ariaName: `${selectedLabel} (selected plan)`, series: 2, value: out.expectedCostPer1000 * scale },
    ]),
    ...(out.batchExpectedCostPer1000 === null ? [] : [
      { name: 'Batch only*', ariaName: 'Batch only (unscreened)', series: 3, value: out.batchExpectedCostPer1000 * scale },
    ]),
  ];
  const max = Math.max(...rows.map((row) => row.value), 1);
  const label = `Cost per hour at ${int(inputs.jobsPerHour)} runs/h: ${rows.map((row) => `${row.ariaName} ${usd(row.value)}`).join(', ')}`;
  const caption = out.batchExpectedCostPer1000 === null
    ? 'Batch not offered for this model.'
    : '*Batch only: expected cost if every step used Batch (expiry/retry included); not screened for deadline or disk — may be infeasible.';
  return (
    <figure className="batch-calc-trade" role="img" aria-label={label}>
      {rows.map((row) => (
        <div key={row.series} className="batch-calc-trade-row">
          <span className="batch-calc-trade-name">{row.name}</span>
          <span className="batch-calc-trade-track">
            <span className={`chart-bar chart-bar--${row.series}`} data-chart-mark=""
              style={{ inlineSize: `${(row.value / max) * 100}%` }} />
          </span>
          <span className="batch-calc-trade-value">{usd(row.value)}</span>
        </div>
      ))}
      <figcaption className="batch-calc-breakdown">{caption}</figcaption>
    </figure>
  );
}

function QueueStats({ out }: { out: Estimate }) {
  const values = [out.meanCompletionSeconds, out.meanSlotWaitSeconds].filter((v): v is number => v !== null);
  const group = resolveGroupTimeFormat(values.length > 0 ? values : [0]);
  const completion = out.feasible && out.meanCompletionSeconds !== null
    ? <Time variant="readout" seconds={out.meanCompletionSeconds} unit={group.unit} digits={group.digits} />
    : DASH;
  return (
    <dl className="batch-calc-stats">
      <Stat label="Mean completion per workflow run" value={completion} />
      <Stat label="Offered load" value={`${formatNumber(out.offeredLoad, 1)} of ${int(out.fleetSlots)} slots`} />
      {out.shards > 1 ? <Stat label="Queue shards" value={`${int(out.shards)} pools`} /> : null}
      <Stat label="Utilisation" value={pct(out.utilization, 1)} />
      <Stat label="Mean slot wait per visit" value={out.meanSlotWaitSeconds === null ? DASH
        : <Time variant="readout" seconds={out.meanSlotWaitSeconds} unit={group.unit} digits={group.digits} />} />
      <Stat label="Expected failed turns per job" value={formatNumber(out.failureRate, 4)} />
      {out.fanoutChildren > 0 ? (
        <Stat label="Agents per run" value={`1 : ${out.fanoutChildren} (${out.familySize})`} />
      ) : null}
    </dl>
  );
}

function HostStats({ out, inputs }: { out: Estimate; inputs: EstimationInputs }) {
  return (
    <dl className="batch-calc-stats">
      <Stat label="Peak RAM" value={`${formatNumber(out.peakRamGiB, 1)} / ${int(inputs.machineRamGiB)} GiB`} />
      <Stat label="RAM saving vs live-only" value={out.feasible ? pct(out.ramSaving, 1) : DASH} />
      <Stat label="Typical snapshot disk (mean frozen)" value={disk(out.meanFrozenDiskGiB)} />
      <Stat label="Sizing snapshot disk (mean + 3√mean)" value={disk(out.sizingFrozenDiskGiB)} />
      {out.windowFrozenDiskGiB === null ? null : (
        <Stat label="Expiry-bound snapshot disk" value={disk(out.windowFrozenDiskGiB)} />
      )}
    </dl>
  );
}

function CostRows({ costs, profile }: { costs: Costs; profile: ProviderProfile }) {
  const storageApplicable = costs.storage > 0 || profile.tiers.some((tier) =>
    tier.cache.storageUsdPerMillionTokenHour !== undefined);
  const feeApplicable = costs.fee > 0 || profile.id.startsWith('openrouter');
  return (
    <>
      <Stat label="API ordinary input" value={usd(costs.ordinary)} />
      <Stat label="API cache read" value={usd(costs.cacheRead)} />
      <Stat label="API cache write" value={usd(costs.cacheWrite)} />
      <Stat label="API output" value={usd(costs.output)} />
      {storageApplicable ? <Stat label="API cache storage" value={usd(costs.storage)} /> : null}
      {feeApplicable ? <Stat label="API fees" value={usd(costs.fee)} /> : null}
      <Stat label="Local snapshot" value={usd(costs.snapshot)} />
      {costs.holding > 0 ? <Stat label="Local hold (slot through wait)" value={usd(costs.holding)} /> : null}
    </>
  );
}

const smallUsd = (value: number): string => `$${value.toFixed(5)}`;

function BreakEvenStats({ out }: { out: Estimate }) {
  if (out.breakEvenSnapshotPerAttemptUsd === null || out.batchApiSavingPer1000 === null) return null;
  const snapshotSwamps = out.snapshotCostPerAttemptUsd > out.breakEvenSnapshotPerAttemptUsd;
  return (
    <>
      <dl className="batch-calc-stats">
        <Stat label="Snapshot cost per freeze (derived)" value={smallUsd(out.snapshotCostPerAttemptUsd)} />
        <Stat label="Break-even snapshot per turn" value={smallUsd(out.breakEvenSnapshotPerAttemptUsd)} />
        <Stat label="Batch API saving per 1,000" value={usd(out.batchApiSavingPer1000)} />
      </dl>
      {snapshotSwamps ? (
        <p className="batch-calc-note">Snapshot cost per freeze exceeds the break-even ceiling: all-batch loses on local cost alone, so Auto keeps frozen turns live or held. Lower the snapshot size or host/disk rates to flip this.</p>
      ) : null}
    </>
  );
}

function CostBreakdownBlock({ out, profile }: { out: Estimate; profile: ProviderProfile }) {
  const costs = out.costsPer1000;
  if (!out.feasible || costs === null) return null;
  return (
    <div>
      <h3 className="batch-calc-subhead">Expected cost breakdown per 1,000 runs</h3>
      <dl className="batch-calc-stats">
        <CostRows costs={costs} profile={profile} />
      </dl>
      <BreakEvenStats out={out} />
    </div>
  );
}

function routeSummary(routes: Estimate['routes']): string {
  const counts = new Map<string, number>();
  for (const route of routes) counts.set(route.tierLabel, (counts.get(route.tierLabel) ?? 0) + 1);
  return [...counts.entries()].map(([label, count]) => `${count} ${label}`).join(' · ');
}

function RouteRows({ routes }: { routes: Estimate['routes'] }) {
  return (
    <>
      {routes.map((route, index) => (
        <span key={`${route.id}-${index}`}>
          {route.label} → {route.tierLabel} · <Wrappable text={route.endpoint} />
        </span>
      ))}
    </>
  );
}

function RouteSchedule({ out, inputs, profile }: {
  out: Estimate;
  inputs: EstimationInputs;
  profile: ProviderProfile;
}) {
  const offered = inputs.mode === 'auto' || profile.tiers.some((tier) => tier.id === inputs.mode);
  if (!offered || out.routes.length === 0) return null;
  return (
    <>
      <h3 className="batch-calc-subhead">Scheduled routes &amp; endpoints</h3>
      <div className="batch-calc-routes">
        <span>{inputs.mode === 'auto' ? `Auto route counts: ${routeSummary(out.routes)}` : `Forced route: ${inputs.mode}`}</span>
        {inputs.mode === 'auto' ? (
          <span>Auto keeps live when a discounted tier is not at least {pct(TIE_MARGIN, 0)} cheaper. A discounted turn may hold its slot resident through the wait instead of freezing when that is cheaper.</span>
        ) : null}
        <RouteRows routes={out.routes} />
      </div>
    </>
  );
}

const notesText = (inputs: EstimationInputs, profile: ProviderProfile): string => {
  const cacheNote = inputs.cacheMode === 'measured'
    ? 'Cache reads use measured live/waiting shares from the trace or your sliders; no share is assumed, no TTL decay applied to observed hits.'
    : 'Estimated mode uses prefix/read shares fitted on actual traffic with survival by age; no evidence means no hits.';
  const feeNote = profile.id.startsWith('openrouter') ? ' OpenRouter fees apply to API token cost only.' : '';
  const clockNote = profile.clock === undefined
    ? ''
    : ` Off-peak share is token spend at ${profile.clock.offPeakMultiplier}×.`;
  return `Steady-load averages; waits rise near 100% utilisation. ${cacheNote} A run fails if any turn exhausts retries. Saving % changes with load only when host limits force a different route mix; price per run is otherwise constant. Snapshot cost is derived from freeze/restore time, the assumed host slot rate, and snapshot disk write/storage; hold-resident turns pay slot time through the wait instead. Costs are estimates, not quotes; catalog pinned ${CATALOG_DATE}.${feeNote}${clockNote}`;
};

function Notes({ inputs, profile }: { inputs: EstimationInputs; profile: ProviderProfile }) {
  return <p className="batch-calc-note">{notesText(inputs, profile)}</p>;
}

function breakdownSynopsis(out: Estimate, jobsPerHour: number): string {
  return out.feasible && out.expectedCostPer1000 !== null && out.meanCompletionSeconds !== null
    ? `${formatTimeText({ kind: 'duration', seconds: out.meanCompletionSeconds })} · ${usd(perHour(out.expectedCostPer1000, jobsPerHour))}/h at ${int(jobsPerHour)} runs/h`
    : `Not feasible — ${out.reason ?? 'constraints not met'}`;
}

export function CalculatorSummary({ out, inputs, profile, onReset }: {
  out: Estimate;
  inputs: EstimationInputs;
  profile: ProviderProfile;
  onReset: () => void;
}) {
  return (
    <section className="batch-calc-outputs" aria-live="polite" aria-label="Estimated saving and feasibility">
      <div className="batch-calc-step-row">
        <h3 className="batch-calc-step">3 · What waiting buys you</h3>
        <Button type="button" variant="outline" size="sm" onClick={onReset}>Reset to defaults</Button>
      </div>
      <PrimarySaving out={out} inputs={inputs} />
      {out.liveExpectedCostPer1000 === null ? null : <TradeoffChart out={out} inputs={inputs} profile={profile} />}
      <StatusLine out={out} inputs={inputs} profile={profile} />
    </section>
  );
}

export function OutputBreakdown({ out, inputs, profile, composition }: {
  out: Estimate;
  inputs: EstimationInputs;
  profile: ProviderProfile;
  composition: string;
}) {
  return (
    <details className="batch-calc-details">
      <summary className="batch-calc-summary">
        Show the work: queue, host, costs &amp; routes{' '}
        <span className="batch-calc-synopsis">{breakdownSynopsis(out, inputs.jobsPerHour)}</span>
      </summary>
      <QueueStats out={out} />
      <HostStats out={out} inputs={inputs} />
      {out.feasible ? <CostBreakdownBlock out={out} profile={profile} /> : null}
      <RouteSchedule out={out} inputs={inputs} profile={profile} />
      <p className="batch-calc-fixed">{composition}</p>
      <Notes inputs={inputs} profile={profile} />
    </details>
  );
}
