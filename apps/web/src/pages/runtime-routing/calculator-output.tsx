import { Button, Table, formatTimeText, type TableRow } from '@merlin/ui';
import { DASH, pct, usd } from './calculator-format.ts';
import { Stat } from './calculator-fields.tsx';
import type { Slice } from './calculator-types.ts';
import { poolLabel, ttlText, type WireCalculatorResult } from './wire-gap-calculator-model.ts';
import type { WireConversationRow } from '../../data/wire-eval.ts';

const usd4 = (value: number): string => `$${value.toFixed(4)}`;

const cumulativeCosts = (rows: readonly WireConversationRow[]): number[] => {
  let total = 0;
  return rows.map((row) => { total += row.costNowUsd; return total; });
};

const summaryNote = (out: WireCalculatorResult): string =>
  `${out.conversation.label} replayed through the shared wire-gap simulator. Live-default is the same conversation with every turn forced to Live.`;

export function CalculatorSummary({ out, onReset }: {
  out: WireCalculatorResult;
  onReset: () => void;
}) {
  const { result } = out;
  const savedUsd = result.liveDefaultCostUsd - result.totalCostUsd;
  return (
    <section className="batch-calc-outputs" aria-live="polite" aria-label="Wire-gap saving and queue wait">
      <div className="batch-calc-step-row">
        <h3 className="batch-calc-step">3 · What wire-gap saves on this conversation</h3>
        <Button type="button" variant="outline" size="sm" onClick={onReset}>Reset to defaults</Button>
      </div>
      <div className="batch-calc-primary">
        <span className="batch-calc-primary-label">Expected saving vs live-only</span>
        <span className="batch-calc-primary-value">{`${pct(result.savingsVsLivePct / 100, 1)} · ${usd4(savedUsd)}`}</span>
      </div>
      <dl className="batch-calc-stats">
        <Stat label="Wire-gap total" value={usd4(result.totalCostUsd)} />
        <Stat label="Live-default total" value={usd4(result.liveDefaultCostUsd)} />
        <Stat label="Saving vs live" value={pct(result.savingsVsLivePct / 100, 1)} />
        <Stat label="Turns" value={String(result.rows.length)} />
        <Stat label="Total queue wait" value={`${ttlText(result.waitSecTotal)} (${Math.round(result.waitSecTotal).toLocaleString('en-US')} s)`} />
      </dl>
      <p className="batch-calc-note">{summaryNote(out)}</p>
    </section>
  );
}

const TURN_COLUMNS = [
  'Turn', 'Trigger', 'Chosen candidate', 'Pool', 'Switched', { label: 'Turn cost $', align: 'end' as const },
  { label: 'Cumulative $', align: 'end' as const },
];

function TurnTable({ out, selectedTurn, onSelectTurn }: {
  out: WireCalculatorResult;
  selectedTurn: number;
  onSelectTurn: (turn: number) => void;
}) {
  const cumulative = cumulativeCosts(out.result.rows);
  const rows: TableRow[] = out.result.rows.map((row, index) => {
    const chosenLabel = out.labels[index]?.[row.chosenIndex] ?? row.chosenLabelRoute;
    return {
      props: { 'data-wg-turn-row': String(row.turnIndex) },
      cells: [
        <Button key="select" type="button" size="sm" variant="outline"
          aria-pressed={selectedTurn === index}
          aria-label={`Inspect turn ${row.turnIndex + 1}`}
          onClick={() => { onSelectTurn(index); }}>
          {row.turnIndex + 1}
        </Button>,
        row.stepTrigger ?? DASH,
        chosenLabel,
        poolLabel(row.poolNames[row.poolIndex] ?? ''),
        row.switchedPool ? 'Yes' : 'No',
        usd4(row.costNowUsd),
        usd4(cumulative[index] ?? 0),
      ],
    };
  });
  return <Table size="sm" label="Per-turn wire-gap decisions and cost" columns={TURN_COLUMNS} rows={rows} />;
}

const Q_COLUMNS = [
  { label: 'Candidate' }, { label: 'Pool' }, { label: 'Cost now $', align: 'end' as const },
  { label: 'Switch $', align: 'end' as const }, { label: 'Rollout $', align: 'end' as const },
  { label: 'Total Q $', align: 'end' as const },
];

function candidateMarkers(subIndex: number, row: WireConversationRow): string {
  const marks: string[] = [];
  if (subIndex === row.chosenSubIndex) marks.push('◀ chosen');
  if (subIndex === row.rawBestSubIndex) marks.push('raw best');
  if (subIndex === row.refSubIndex) marks.push('ref');
  return marks.length === 0 ? '' : ` · ${marks.join(' · ')}`;
}

function CandidateTable({ row, labels }: { row: WireConversationRow; labels: readonly string[] }) {
  const rows: TableRow[] = row.allowedIndices.map((candidateIndex, subIndex) => {
    const poolIndex = row.candidatePoolIndices[candidateIndex] ?? 0;
    const costNowUsd = row.candidateCostNowUsd[candidateIndex] ?? 0;
    const switchNowUsd = poolIndex === row.incumbentPool ? 0 : row.kappa * row.recreatePremiumUsd;
    const totalQUsd = row.scores[subIndex] ?? 0;
    const rolloutUsd = totalQUsd - costNowUsd - switchNowUsd;
    const label = labels[candidateIndex] ?? row.candidateRoutes[candidateIndex] ?? '';
    return {
      props: { 'data-wg-candidate-row': String(subIndex), 'data-chosen': subIndex === row.chosenSubIndex ? 'true' : undefined },
      cells: [
        `${label}${candidateMarkers(subIndex, row)}`,
        poolLabel(row.poolNames[poolIndex] ?? ''),
        usd4(costNowUsd),
        usd4(switchNowUsd),
        usd4(rolloutUsd),
        usd4(totalQUsd),
      ],
    };
  });
  return <Table size="sm" label="Expected cost per candidate (USD): turn now + switch charge + rollout" columns={Q_COLUMNS} rows={rows} />;
}

function exclusionsNote(row: WireConversationRow, labels: readonly string[]): string | null {
  if (row.allowedIndices.length >= row.candidates.length) return null;
  const allowed = new Set(row.allowedIndices);
  const excluded = row.candidates
    .map((_, index) => (allowed.has(index) ? null : labels[index] ?? row.candidateRoutes[index] ?? `candidate ${index + 1}`))
    .filter((label): label is string => label !== null);
  return `Filtered by the session wait budget: ${excluded.join(', ')}.`;
}

function PoolLives({ row }: { row: WireConversationRow }) {
  const rows: TableRow[] = row.poolNames.map((name, poolIndex) => [
    poolLabel(name),
    ttlText(row.poolLivesAfterSec[poolIndex] ?? 0),
  ]);
  return <Table size="sm" label="Cache pool life after this turn" columns={['Pool', 'Life after this turn']} rows={rows} />;
}

function GateFacts({ row }: { row: WireConversationRow }) {
  return (
    <dl className="batch-calc-stats">
      <Stat label="Effective κ (switch penalty)" value={row.kappa.toFixed(2)} />
      <Stat label="Effective margin" value={row.margin.toFixed(3)} />
      <Stat label="Cold-cache rebuild premium" value={usd4(row.recreatePremiumUsd)} />
      <Stat label="Margin gate overrode raw best" value={row.gateOpened ? 'Yes' : 'No'} />
      <Stat label="Terminal probability after turn" value={pct(row.terminalProb, 1)} />
      <Stat label="Cache miss probability at read" value={pct(row.missProbAtLife, 1)} />
    </dl>
  );
}

function TurnInspector({ out, selectedTurn }: { out: WireCalculatorResult; selectedTurn: number }) {
  const row = out.result.rows[selectedTurn];
  const labels = out.labels[selectedTurn] ?? [];
  if (!row) return null;
  const excluded = exclusionsNote(row, labels);
  return (
    <section>
      <h3 className="batch-calc-subhead">{`Turn ${row.turnIndex + 1} decision inspector`}</h3>
      <p className="batch-calc-fixed">
        {`Trigger ${row.stepTrigger ?? DASH} · prior pause ${formatTimeText({ kind: 'duration', seconds: Math.max(0, row.priorIdleGapSec) })} · chosen ${labels[row.chosenIndex] ?? row.chosenLabelRoute} · queue wait ${formatTimeText({ kind: 'duration', seconds: Math.max(0, row.queueWaitSec) })}.`}
      </p>
      <GateFacts row={row} />
      <CandidateTable row={row} labels={labels} />
      {excluded ? <p className="batch-calc-note">{excluded}</p> : null}
      <PoolLives row={row} />
    </section>
  );
}

export function OutputBreakdown({ out, selectedTurn, onSelectTurn }: {
  out: WireCalculatorResult;
  selectedTurn: number;
  onSelectTurn: (turn: number) => void;
}) {
  const { result } = out;
  return (
    <details className="batch-calc-details">
      <summary className="batch-calc-summary">
        Show the work: per-turn decisions &amp; chosen-turn inspector{' '}
        <span className="batch-calc-synopsis">{`${result.rows.length} turns · ${usd(result.totalCostUsd)} wire-gap · ${usd(result.liveDefaultCostUsd)} live-default`}</span>
      </summary>
      <TurnTable out={out} selectedTurn={selectedTurn} onSelectTurn={onSelectTurn} />
      <TurnInspector out={out} selectedTurn={selectedTurn} />
    </details>
  );
}
