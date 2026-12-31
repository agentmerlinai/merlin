import { useMemo, useState } from 'react';
import {
  Badge, Button, Disclosure, Select, Slider, Surface, Table, Time,
  formatTimeModel, formatTimeText, resolveGroupTimeFormat,
  type GroupTimeFormat, type TimeUnit,
} from '@merlin/ui';
import {
  DEFAULT_LAB_INPUTS, LAB_PRESETS, LAB_PROFILES, runWireLab,
  type WireLabGate, type WireLabInputs, type WireLabPoolRow, type WireLabPresetId, type WireLabProfileId,
  type WireLabResult,
} from './wire-gap-lab-model';
import { DEFAULT_WIRE_MIN_MARGIN, WIRE_POOL_SWITCH_KAPPA } from '../../data/wire-router';
import { QScoreChart, SurvivalChart } from './wire-gap-lab-charts';
import { PoolHorizonChart } from './pool-horizon-chart';

const usd3 = (v: number): string => `$${v.toFixed(3)}`;
const usd4 = (v: number): string => `$${v.toFixed(4)}`;
const pct1 = (p: number): string => `${(p * 100).toFixed(1)}%`;

/* Pinned unit + digits match the slider step so dragging never switches unit. */
const sliderTime = (seconds: number, unit: TimeUnit, digits: number): { display: string; ariaText: string } => {
  const input = { kind: 'duration' as const, seconds, unit, digits };
  return { display: formatTimeText(input), ariaText: formatTimeModel(input).aria };
};

type Patch = (next: Partial<WireLabInputs>) => void;

function ScenarioButtons({ inputs, onPatch, onPreset, onReset }: {
  inputs: WireLabInputs; onPatch: Patch; onPreset: (id: WireLabPresetId) => void; onReset: () => void;
}) {
  return (
    <>
      <div className="wg-lab-toolbar">
        <span className="wg-lab-eyebrow">Scenario preset</span>
        <Button type="button" size="sm" variant="outline" onClick={onReset}>Reset lab</Button>
      </div>
      <div role="group" aria-label="Scenario preset" className="batch-calc-presets">
        {LAB_PRESETS.map((preset) => (
          <Button key={preset.id} type="button" size="sm" variant="outline"
            aria-pressed={inputs.presetId === preset.id} onClick={() => { onPreset(preset.id); }}>
            {preset.label}
          </Button>
        ))}
      </div>
      <div className="wg-lab-fields">
        <Select id="wg-lab-profile" label="Model profile" value={inputs.profileId}
          onChange={(e) => { onPatch({ profileId: e.target.value as WireLabProfileId }); }}>
          {LAB_PROFILES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
        <div role="group" aria-label="Request trigger type" className="wg-lab-trigger-group">
          <span className="wg-lab-eyebrow">Request trigger</span>
          <div className="batch-calc-presets">
            {(['tool', 'user'] as const).map((trigger) => (
              <Button key={trigger} type="button" size="sm" variant="outline"
                aria-pressed={inputs.trigger === trigger} onClick={() => { onPatch({ trigger }); }}>
                {trigger === 'tool' ? 'Tool / agent step' : 'User message'}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function ContextSliders({ inputs, onPatch }: { inputs: WireLabInputs; onPatch: Patch }) {
  const s = (key: keyof WireLabInputs, value: number) => { onPatch({ [key]: value }); };
  return (
    <div className="wg-lab-fields">
      <Slider id="wg-lab-prior-gap" label="Last pause before this request" min={0} max={10_800} step={15}
        value={inputs.priorIdleGapSec} {...sliderTime(inputs.priorIdleGapSec, 's', 0)}
        onChange={(v) => { s('priorIdleGapSec', v); }} />
      <Slider id="wg-lab-warm-age" label="Time live pool has sat idle" min={0} max={10_800} step={60}
        value={inputs.warmAgeSec} {...sliderTime(inputs.warmAgeSec, 'min', 0)}
        onChange={(v) => { s('warmAgeSec', v); }} />
      <Slider id="wg-lab-batch-wait" label="Batch queue wait" min={600} max={10_800} step={300}
        value={inputs.batchWaitSec} {...sliderTime(inputs.batchWaitSec, 'min', 0)}
        onChange={(v) => { s('batchWaitSec', v); }} />
      <Slider id="wg-lab-kappa" label="Switch penalty κ (experiment)" min={0} max={1} step={0.05}
        value={inputs.kappa} display={inputs.kappa.toFixed(2)}
        onChange={(v) => { s('kappa', v); }} />
    </div>
  );
}

function AdvancedControls({ inputs, onPatch }: { inputs: WireLabInputs; onPatch: Patch }) {
  const s = (key: keyof WireLabInputs, value: number) => { onPatch({ [key]: value }); };
  return (
    <Disclosure label="Advanced: typical pause pace, token counts and switch margin" meta="advanced context inputs">
      <div className="wg-lab-fields">
        <Slider id="wg-lab-cadence" label="Typical recent pause (median of last 8)" min={5} max={3_600} step={5}
          value={inputs.cadenceMedianSec} {...sliderTime(inputs.cadenceMedianSec, 's', 0)}
          onChange={(v) => { s('cadenceMedianSec', v); }} />
        <Slider id="wg-lab-input-tokens" label="Input tokens" min={8_192} max={400_000} step={4_096}
          value={inputs.inputTokens} display={inputs.inputTokens.toLocaleString('en-US')}
          onChange={(v) => { s('inputTokens', v); }} />
        <Slider id="wg-lab-output-tokens" label="Output tokens" min={128} max={8_192} step={128}
          value={inputs.outputTokens} display={inputs.outputTokens.toLocaleString('en-US')}
          onChange={(v) => { s('outputTokens', v); }} />
        <Slider id="wg-lab-margin" label="Extra switch margin (fraction of one baseline turn cost)" min={0} max={0.2} step={0.005}
          value={inputs.margin} display={inputs.margin.toFixed(3)}
          onChange={(v) => { s('margin', v); }} />
      </div>
    </Disclosure>
  );
}

/* Context sliders imply a non-cold cache history unless patch says otherwise. */
const mergeInputsPatch = (prev: WireLabInputs, patch: Partial<WireLabInputs>): WireLabInputs => {
  const touchesContext = patch.warmAgeSec !== undefined || patch.priorIdleGapSec !== undefined || patch.cadenceMedianSec !== undefined;
  const coldStart = patch.coldStart ?? (touchesContext ? false : prev.coldStart);
  return { ...prev, ...patch, coldStart };
};

const gateOutcomeText = (gate: WireLabGate): string => {
  if (gate.overrodeRawBest) return `STAY on the current pool — rival ${gate.rawBestLabel} did not clear the bar, so Merlin runs ${gate.refLabel}`;
  if (gate.switchedPool) return 'SWITCH pools — the cheaper option beat our current pool by more than the switch bar';
  return 'STAY on the current pool — no rival pool cleared the bar';
};

function VerdictPanel({ result }: { result: WireLabResult }) {
  const { gate } = result;
  const text = [
    `Decision: ${gate.chosenLabel} (expected cost Q = ${usd3(gate.chosenScoreUsd)}). Lowest Q overall is ${gate.rawBestLabel} (${usd3(gate.rawBestScoreUsd)}); best option on the current pool (ref) is ${gate.refLabel} (${usd3(gate.refScoreUsd)}).`,
    `To switch pools, Q must drop below ${usd4(gate.gateScoreUsd)} — that is ref's Q minus the ${usd4(gate.marginUsd)} margin (${gate.margin.toFixed(3)} × ${usd4(gate.turnCostUsd)} one-turn baseline cost). Outcome: ${gateOutcomeText(gate)}.`,
    `Switch charge per pool hop = κ × cold-cache rebuild premium = ${gate.kappa.toFixed(2)} × ${usd4(gate.recreatePremiumUsd)} = ${usd4(gate.hopSwitchChargeUsd)}. It is already included in the Q totals above.`,
  ].join(' ');
  return (
    <section className="wg-lab-verdict" aria-live="polite">
      <div className="wg-lab-badges">
        <Badge variant={gate.switchedPool ? 'accent' : 'primary'}>
          {gate.switchedPool ? 'Switch pool' : 'Stay on current pool'}
        </Badge>
        {gate.overrodeRawBest ? <Badge variant="warning">Margin blocked switch</Badge> : null}
      </div>
      <p className="wg-lab-chosen" data-wg-chosen>{gate.chosenLabel}</p>
      <p className="wg-lab-body">Pool-switch κ = <span data-wg-kappa>{gate.kappa.toFixed(2)}</span></p>
      <p className="wg-lab-body" data-wg-verdict>{text}</p>
    </section>
  );
}

function PoolLane({ row, group }: { row: WireLabPoolRow; group: GroupTimeFormat }) {
  return (
    <Surface surface="well" className="wg-lab-pool" data-wg-pool={row.name}>
      <div className="wg-lab-badges">
        {row.isIncumbent ? <Badge variant="primary">Current pool</Badge> : null}
        {row.isChosenPool ? <Badge variant="accent">Chosen pool</Badge> : null}
      </div>
      <p className="wg-lab-pool-title">{row.label}</p>
      <p className="wg-lab-code">{row.name}</p>
      <dl className="wg-lab-pool-stats">
        <div><dt>Cache life after this turn (R_p)</dt><dd><Time variant="readout" seconds={Math.max(0, row.lifeAfterSec)} unit={group.unit} digits={group.digits} /></dd></div>
        <div><dt>Reference queue wait (chosen turn)</dt><dd><Time variant="readout" seconds={Math.max(0, row.queueWaitSec)} unit={group.unit} digits={group.digits} /></dd></div>
        <div><dt>Life left at read (t = max(0, R_p − wait))</dt><dd><Time variant="readout" seconds={Math.max(0, row.netLifeSec)} unit={group.unit} digits={group.digits} /></dd></div>
        <div><dt>Miss chance m = P(G &gt; t)</dt><dd data-wg-pool-miss={row.name}>{pct1(row.missProb)}</dd></div>
      </dl>
    </Surface>
  );
}

const Q_COLUMNS = [
  { label: 'Candidate' }, { label: 'Pool' }, { label: 'Now $', align: 'end' as const },
  { label: 'Switch $', align: 'end' as const }, { label: 'Future (μ) $', align: 'end' as const },
  { label: 'Total Q $', align: 'end' as const },
];

function ScoreTable({ result }: { result: WireLabResult }) {
  const rows = result.scoreRows.map((row) => ({
    props: { 'data-wg-candidate-row': '', 'data-chosen': row.isChosen ? 'true' : undefined },
    cells: [
      `${row.label}${row.isChosen ? ' ◀ chosen' : ''}${row.isRef ? ' · current-pool best' : ''}`,
      row.poolLabel,
      usd4(row.costNowUsd),
      usd4(row.switchNowUsd),
      usd4(row.rolloutUsd),
      usd4(row.totalQUsd),
    ],
  }));
  return <Table size="sm" label="Expected cost per option (USD): turn now + switch charge + rollout" columns={Q_COLUMNS} rows={rows} />;
}

function TraceRunBlock({ run }: { run: WireLabResult['trace'][number] }) {
  const rows = run.rows.map((row) => ({
    props: { 'data-wg-trace-row': String(row.turn) },
    cells: [
      String(row.turn), row.chosenLabel,
      `${row.poolName}${row.switchedPool ? ' (hop)' : ''}`,
      usd4(row.costNowUsd), usd4(row.cumulativeCostUsd),
    ],
  }));
  return (
    <div className="wg-lab-trace-run" data-wg-trace={String(run.kappa)}>
      <p className="wg-lab-body">
        {run.label} · total 6-turn cost: <strong data-wg-trace-total>{usd4(run.totalCostUsd)}</strong>
      </p>
      <Table size="sm" label={`6-turn committed trace at ${run.label}`} columns={['Turn', 'Candidate', 'Pool (pool id)', 'Turn cost $', 'Running total $']} rows={rows} />
    </div>
  );
}

export function WireGapLab() {
  const [inputs, setInputs] = useState<WireLabInputs>(DEFAULT_LAB_INPUTS);
  const result = useMemo(() => runWireLab(inputs), [inputs]);
  const onPatch: Patch = (patch) => { setInputs((prev) => mergeInputsPatch(prev, patch)); };
  const onPreset = (id: WireLabPresetId) => {
    const preset = LAB_PRESETS.find((p) => p.id === id);
    if (preset) setInputs((prev) => mergeInputsPatch(prev, { ...preset.patch, presetId: id }));
  };
  const chosenPool = result.poolRows.find((p) => p.isChosenPool) ?? result.poolRows[0];
  const markerLife = Math.max(1, Math.min(43_200, chosenPool.netLifeSec));
  const poolGroup = resolveGroupTimeFormat(result.poolRows.flatMap((row) => [
    Math.max(0, row.lifeAfterSec), Math.max(0, row.queueWaitSec), Math.max(0, row.netLifeSec),
  ]));
  const meanGapGroup = resolveGroupTimeFormat([Math.max(0, result.meanGapSec)]);
  return (
    <div className="wg-lab">
      <div className="wg-lab-fields-group">
        <ScenarioButtons inputs={inputs} onPatch={onPatch} onPreset={onPreset} onReset={() => { setInputs(DEFAULT_LAB_INPUTS); }} />
        <ContextSliders inputs={inputs} onPatch={onPatch} />
        <AdvancedControls inputs={inputs} onPatch={onPatch} />
        <p className="wg-lab-note">{`Presets set the scenario sliders and keep your κ and margin values; Reset lab restores κ = ${WIRE_POOL_SWITCH_KAPPA.toFixed(2)} and margin = ${DEFAULT_WIRE_MIN_MARGIN}. Clock setup: the live cache pool was warmed once and left idle for the slider time, except the Cold start preset which starts on an empty cache with no observed pauses (engine drops κ and margin to 0 on cold start).`}</p>
      </div>
      <VerdictPanel result={result} />
      <section className="wg-lab-section">
        <h3 className="wg-lab-subhead">Cache pool states after the chosen turn</h3>
        <p className="wg-lab-note">Remaining life R_p of the longest-lived cache entry in each pool when this turn finishes. To compare every pool on one common clock, the cards apply the chosen turn&apos;s reference queue wait <Time seconds={Math.max(0, chosenPool.queueWaitSec)} /> to every pool rather than each pool&apos;s own route queue wait, so usable life at read time is t = max(0, R_p − reference wait). Miss chance m = P(G &gt; t) is how often the next pause lasts longer than t.</p>
        <PoolHorizonChart rows={result.poolRows} />
        <div className="wg-lab-pool-grid">
          {result.poolRows.map((row) => <PoolLane key={row.name} row={row} group={poolGroup} />)}
        </div>
      </section>
      <section className="wg-lab-section">
        <h3 className="wg-lab-subhead">What each option costs (total Q)</h3>
        <QScoreChart rows={result.scoreRows} />
        <ScoreTable result={result} />
      </section>
      <section className="wg-lab-section">
        <h3 className="wg-lab-subhead">Chance of a cold cache (miss chance m(t))</h3>
        <SurvivalChart points={result.survival} markerLifeSec={markerLife} markerMissProb={result.decision.missProbAtLife(markerLife)} />
        <dl className="batch-calc-stats">
          <div className="batch-calc-stat"><dt>Expected pause E[G]</dt><dd><Time variant="readout" seconds={Math.max(0, result.meanGapSec)} unit={meanGapGroup.unit} digits={meanGapGroup.digits} /></dd></div>
          <div className="batch-calc-stat"><dt>Exit hazard after this turn (turn-band h_0)</dt><dd>{pct1(result.terminalProb)}</dd></div>
          <div className="batch-calc-stat"><dt>Pause bands (last gap / pace)</dt><dd>{result.decision.features.priorGapBand} / {result.decision.features.cadenceBand}</dd></div>
        </dl>
      </section>
      <section className="wg-lab-section">
        <h3 className="wg-lab-subhead">Playing the next 6 turns forward: your κ vs κ = 0</h3>
        <p className="wg-lab-note">Both runs re-decide from scratch every turn and commit only that turn&apos;s choice, stepping through modelled future pauses set to fixed multiples of typical pause length (a deterministic illustration, not a benchmark replay). The incumbent pool carries over from each committed turn.</p>
        {result.trace.map((run) => <TraceRunBlock key={run.label} run={run} />)}
      </section>
    </div>
  );
}

export default WireGapLab;
