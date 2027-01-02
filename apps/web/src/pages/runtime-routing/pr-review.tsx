import { useState } from 'react';
import {
  Button, Chart, ChartBars, ChartColumns, CHART_ROLE_LABELS, Table, chartDomain, roleOf,
  type ChartBarRow, type ChartColumnStep, type TableColumn, type TableRow,
} from '@merlin/ui';
import { profileById, tierById } from '../../data/batch-catalog.ts';
import { formatPercent, formatSignedUsd } from '../../data/batch-workloads.ts';
import { HUMAN_GAPS_SEC, ROLE_KEYS, type RoleKey } from '../../data/claude-code-scenario.ts';
import {
  ALL_LEVER_STATES, BRIDGE_VALUES, FACTORY_LEVERS, LANE_CADENCE, LANE_LABELS, LANE_SERIES,
  LEVER_LABELS, LEVER_ORDER, TTL_CASES, TUNED_LEVERS, bridgeBars, leverDelta, leverTargets, policyRun,
  type BaselineKey, type LeverId, type LeverState,
} from '../../data/pr-review-levers.ts';
import type { PolicyTarget } from '../../data/routing-policy.ts';
import { ChoiceRow, Stat } from './calculator-fields.tsx';

const BASELINE_OPTIONS = [
  { id: 'subscription', label: 'Subscription' },
  { id: 'apiKey', label: 'API key' },
] as const;
const BASELINE_LABELS: Record<BaselineKey, string> = { subscription: 'Subscription', apiKey: 'API key' };
const BASELINES: readonly BaselineKey[] = ['subscription', 'apiKey'];

const usd2 = (n: number): string => `$${n.toFixed(2)}`;
const usd4 = (n: number): string => `$${n.toFixed(4)}`;
const pairUsd = (n: number): string => `${usd2(n)} (${usd4(n)})`;

const isBaselineKey = (id: string): id is BaselineKey => id === 'subscription' || id === 'apiKey';

const shortTargetLabel = (target: PolicyTarget): string => {
  const profile = profileById(target.profile);
  const tierLabel = tierById(profile, target.tier).label;
  return `${profile.model} · ${tierLabel} · ${target.cache_write ?? 'default'} write`;
};

const mainPauseNote = (target: PolicyTarget): string => {
  const profile = profileById(target.profile);
  const write = tierById(profile, target.tier).cache.writes.find(item => item.id === target.cache_write);
  if (!write) return '';
  const outlasted = HUMAN_GAPS_SEC.filter(gap => gap > write.ttlSeconds).length;
  return `${String(outlasted)} of ${String(HUMAN_GAPS_SEC.length)} human pauses outlast this cache write`;
};

const enabledLabels = (levers: LeverState): string => {
  const active = LEVER_ORDER.filter(id => levers[id]).map(id => LEVER_LABELS[id]);
  return active.length === 0 ? 'factory defaults' : active.join(' + ');
};

/* One fixed domain for every lever state so bars stay comparable while an
   operator flips knobs; the nice-tick domain covers zero, so the last tick
   sits at the track end. */
const TRACE_DOMAIN_MAX = chartDomain(BASELINES.flatMap(baseline => ALL_LEVER_STATES.flatMap(levers =>
  ROLE_KEYS.map(role => policyRun(baseline, levers).roles[role].usd)))).max;
const BRIDGE_DOMAIN = chartDomain(BRIDGE_VALUES);
const dollarTick = (n: number): string => (n < 0 ? `-$${String(Math.abs(n))}` : `$${String(n)}`);

const traceRows = (baseline: BaselineKey, levers: LeverState): ChartBarRow[] => {
  const run = policyRun(baseline, levers);
  return ROLE_KEYS.map(role => ({
    id: role, label: LANE_LABELS[role], value: run.roles[role].usd,
    display: usd2(run.roles[role].usd), series: LANE_SERIES[role],
  }));
};

const traceLabel = (baseline: BaselineKey, levers: LeverState, rows: readonly ChartBarRow[]): string => {
  const run = policyRun(baseline, levers);
  const lanes = rows.map(row => `${row.label} ${row.display}`).join(', ');
  return `${BASELINE_LABELS[baseline]} policy with ${enabledLabels(levers)}: four role lanes at ${pairUsd(run.total)} total. Lanes: ${lanes}.`;
};

type BridgeStep = ChartColumnStep & { totalUsd: number; applied: boolean };

/* Off levers paint a zero tick labelled "off"; applied zero deltas read $0.00
   and carry active emphasis so the two states never blur. */
const bridgeSteps = (baseline: BaselineKey, levers: LeverState): BridgeStep[] =>
  bridgeBars(baseline, levers).map(bar => ({
    id: bar.id, label: bar.label, kind: bar.kind,
    value: bar.kind === 'total' ? bar.totalUsd : bar.deltaUsd,
    active: bar.applied ?? false,
    display: bar.kind === 'total' ? usd2(bar.totalUsd) : bar.applied ? formatSignedUsd(bar.deltaUsd) : 'off',
    totalUsd: bar.totalUsd, applied: bar.applied ?? false,
  }));

const bridgeStepPhrase = (step: BridgeStep): string =>
  step.kind === 'delta' && !step.applied
    ? `Off ${step.label} (bill ${usd2(step.totalUsd)})`
    : `${CHART_ROLE_LABELS[roleOf(step.kind, step.value)]} ${step.label} ${step.display} (bill ${usd2(step.totalUsd)})`;

const bridgeLabel = (baseline: BaselineKey, levers: LeverState, steps: readonly BridgeStep[]): string => {
  const baseTotal = policyRun(baseline, FACTORY_LEVERS).total;
  const endTotal = policyRun(baseline, levers).total;
  const bars = steps.map(bridgeStepPhrase).join(', ');
  return `${BASELINE_LABELS[baseline]} cost bridge from ${usd2(baseTotal)} to ${usd2(endTotal)}, saving ${usd2(baseTotal - endTotal)}. Bars: ${bars}.`;
};

const LANE_SUMMARY_COLUMNS: TableColumn[] = ['Lane', 'Target', 'Cadence'];

/* The lane ledger composes the kit Table to show the targets the current lever
   set resolves to, so knobs and rows share one state. */
function LaneSummaryTable({ baseline, levers }: { baseline: BaselineKey; levers: LeverState }) {
  const targets = leverTargets(baseline, levers);
  const rows: TableRow[] = ROLE_KEYS.map(role => ({
    cells: [LANE_LABELS[role], shortTargetLabel(targets[role]), LANE_CADENCE[role]],
  }));
  return (
    <>
      <Table className="pr-walk-lane-table" size="sm" surface="none" label="Walkthrough lane summary" columns={LANE_SUMMARY_COLUMNS} rows={rows} />
      <p className="pr-walk-note">{`Main loop: ${mainPauseNote(targets.main)}`}</p>
    </>
  );
}

function TracePanel({ baseline, levers }: { baseline: BaselineKey; levers: LeverState }) {
  const rows = traceRows(baseline, levers);
  return (
    /* The wrapper owns the visual-witness anchor: the Chart id is a pattern
       prefix, never a DOM id, so the page names the section itself. */
    <div id="pr-review-trace">
    <Chart id="pr-review-trace" label={traceLabel(baseline, levers, rows)}
      footer={<LaneSummaryTable baseline={baseline} levers={levers} />}>
      <ChartBars rows={rows} domainMax={TRACE_DOMAIN_MAX} />
    </Chart>
    </div>
  );
}

function BridgePanel({ baseline, levers }: { baseline: BaselineKey; levers: LeverState }) {
  const steps = bridgeSteps(baseline, levers);
  return (
    <Chart id="pr-review-bridge" label={bridgeLabel(baseline, levers, steps)}
      caption="factory defaults → current policy · lower is cheaper">
      <ChartColumns steps={steps} domain={BRIDGE_DOMAIN} formatTick={dollarTick} />
    </Chart>
  );
}

function LeverControls({ baseline, levers, onLevers, onToggle }: {
  baseline: BaselineKey; levers: LeverState;
  onLevers: (levers: LeverState) => void; onToggle: (id: LeverId) => void;
}) {
  return (
    <>
      <div role="group" aria-label="Policy presets">
        <span className="batch-calc-fixed">Policy presets</span>
        <div className="batch-calc-presets">
          <Button type="button" size="sm" variant="outline" onClick={() => { onLevers(FACTORY_LEVERS); }}>Factory defaults</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => { onLevers(TUNED_LEVERS); }}>Tuned policy</Button>
        </div>
      </div>
      <div role="group" aria-label="Policy levers">
        <span className="batch-calc-fixed">Policy levers</span>
        <div className="pr-walk-levers">
          {LEVER_ORDER.map(id => (
            <Button key={id} type="button" size="sm" variant="outline" className="pr-walk-lever"
              aria-pressed={levers[id]} onClick={() => { onToggle(id); }}>
              <span className="pr-walk-lever-label">{LEVER_LABELS[id]}</span>
              <span className="pr-walk-lever-delta">{formatSignedUsd(leverDelta(baseline, levers, id))}</span>
            </Button>
          ))}
        </div>
      </div>
    </>
  );
}

function WalkthroughControls({ baseline, levers, onBaseline, onLevers, onToggle }: {
  baseline: BaselineKey; levers: LeverState;
  onBaseline: (value: BaselineKey) => void;
  onLevers: (levers: LeverState) => void;
  onToggle: (id: LeverId) => void;
}) {
  return (
    <>
      <ChoiceRow label="Default billing mode" options={BASELINE_OPTIONS} value={baseline}
        onSelect={(id) => { if (isBaselineKey(id)) onBaseline(id); }} />
      <LeverControls baseline={baseline} levers={levers} onLevers={onLevers} onToggle={onToggle} />
    </>
  );
}

function WalkthroughStats({ baseline, levers }: { baseline: BaselineKey; levers: LeverState }) {
  const run = policyRun(baseline, levers);
  const base = policyRun(baseline, FACTORY_LEVERS);
  return (
    <dl className="grid pr-walk-stats">
      <Stat className="pr-walk-stat" data-layout-span="bento-third" label="Policy bill now" value={pairUsd(run.total)} />
      <Stat className="pr-walk-stat" data-layout-span="bento-third" label="Baseline bill" value={pairUsd(base.total)} />
      <Stat className="pr-walk-stat" data-layout-span="bento-third" label="Saved vs baseline" value={`${usd2(base.total - run.total)} (${formatPercent(1 - run.total / base.total, 1)})`} />
    </dl>
  );
}

export function PrReviewWalkthrough() {
  const [baseline, setBaseline] = useState<BaselineKey>('subscription');
  const [levers, setLevers] = useState<LeverState>(FACTORY_LEVERS);
  const toggleLever = (id: LeverId): void => {
    setLevers(current => ({ ...current, [id]: !current[id] }));
  };
  return (
    <div className="pr-walk">
      <WalkthroughControls baseline={baseline} levers={levers}
        onBaseline={setBaseline} onLevers={setLevers} onToggle={toggleLever} />
      <WalkthroughStats baseline={baseline} levers={levers} />
      <TracePanel baseline={baseline} levers={levers} />
      <BridgePanel baseline={baseline} levers={levers} />
      <p className="batch-calc-note">Levers compose in fixed order: Model fit → Cache TTL → Batch review → Provider what-if. Provider what-if is a sensitivity, off in the tuned policy.</p>
      <p className="batch-calc-note">{`Cache TTL changes only the main loop. Subscription defaults already write main at 1h, so the lever shows $0 there; API-key defaults start main at 5m, and moving it to 1h recovers ${usd2(Math.abs(TTL_CASES.roles.main.oneHourDeltaUsd))} lost to long human pauses.`}</p>
    </div>
  );
}

export default PrReviewWalkthrough;
