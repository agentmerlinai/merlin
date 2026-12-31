import { Button, Table, type TableRow } from '@merlin/ui';
import type { WireConversationRow } from '../../data/wire-eval.ts';
import { Stat } from './calculator-fields.tsx';
import { DASH, int, pct, usd } from './calculator-format.ts';
import { ttlText, type WireCalculatorResult } from './wire-gap-calculator-model.ts';

type Selection = { out: WireCalculatorResult; selectedTurn: number; onSelectTurn: (turn: number) => void };
const usd4 = (value: number): string => `$${value.toFixed(4)}`;
const difference = (cost: number, reference: number) => {
  if (cost === reference) return 'Same cost';
  return `${usd4(Math.abs(cost - reference))} ${cost > reference ? 'more' : 'less'}`;
};

function SummaryStats({ out }: { out: WireCalculatorResult }) {
  const { result, strongestFixed } = out;
  return (
    <dl className="batch-calc-stats">
      <Stat label="Oxford total" value={usd4(result.totalCostUsd)} />
      <Stat label="Live-default total" value={usd4(result.liveDefaultCostUsd)} />
      <Stat label="Strongest fixed total" value={usd4(strongestFixed.totalCostUsd)} />
      <Stat label="Oxford vs strongest fixed" value={difference(result.totalCostUsd, strongestFixed.totalCostUsd)} />
      <Stat label="Turns" value={String(result.rows.length)} />
      <Stat label="Total queue wait" value={`${ttlText(result.waitSecTotal)} (${int(result.waitSecTotal)} s)`} />
    </dl>
  );
}

function SummaryNotes({ out }: { out: WireCalculatorResult }) {
  const { strongestFixed, conversation } = out;
  return (
    <>
      <p className="batch-calc-note">
        Strongest fixed: {strongestFixed.label} in {ttlText(strongestFixed.wallHours * 3600)}. This is the cheapest route and write policy after replay.
        All policies use isolated route caches and the same wait cap. Fixed policies fall back to Live if a wait exceeds the remaining budget.
      </p>
      <p className="batch-calc-note">
        {conversation.label}. The gap prior and request forecast pool both datasets. Unlike the leave-one-dataset-out benchmarks, this example is not a held-out test.
      </p>
    </>
  );
}

export function CalculatorSummary({ out, onReset }: { out: WireCalculatorResult; onReset: () => void }) {
  const { result } = out;
  const saved = result.liveDefaultCostUsd - result.totalCostUsd;
  return (
    <section className="batch-calc-outputs" aria-live="polite" aria-label="Oxford cost and queue wait">
      <div className="batch-calc-step-row">
        <h3 className="batch-calc-step">Simulated provider bill</h3>
        <Button type="button" variant="outline" size="sm" onClick={onReset}>Reset to defaults</Button>
      </div>
      <div className="batch-calc-primary">
        <span className="batch-calc-primary-label">{saved < 0 ? 'Extra cost' : 'Saving'} vs Live-default</span>
        <span className="batch-calc-primary-value">{`${pct(Math.abs(result.savingsVsLivePct) / 100)} · ${usd4(Math.abs(saved))}`}</span>
      </div>
      <SummaryStats out={out} />
      <SummaryNotes out={out} />
    </section>
  );
}

const moneyColumn = (label: string) => ({ label, align: 'end' as const });
const TURN_COLUMNS = [
  'Turn', 'Trigger', 'Chosen candidate', 'Cache activity', moneyColumn('Estimated now'),
  moneyColumn('Billed'), moneyColumn('Cumulative bill'), 'Elapsed time',
];

const cacheActivity = ({ readTokens, writeTokens, ordinaryTokens }: WireConversationRow): string => {
  if (!readTokens) return writeTokens ? 'Write only' : 'No read or write';
  if (writeTokens) return 'Partial read + write';
  return ordinaryTokens ? 'Partial read' : 'Full read';
};

function InspectButton({ row, selected, onSelect }: { row: WireConversationRow; selected: boolean; onSelect: () => void }) {
  return (
    <Button type="button" size="sm" variant="outline" aria-pressed={selected}
      aria-label={`Inspect turn ${row.turnIndex + 1}`} onClick={onSelect}>
      {row.turnIndex + 1}
    </Button>
  );
}

function TurnTable({ out, selectedTurn, onSelectTurn }: Selection) {
  const turns = out.result.rows;
  const start = turns[0].submittedMs;
  let total = 0, end = start;
  const rows: TableRow[] = turns.map((row, index) => {
    total += row.costNowUsd;
    end = Math.max(end, row.execEndMs);
    return {
      props: { 'data-wg-turn-row': String(row.turnIndex) },
      cells: [
        <InspectButton key="select" row={row} selected={selectedTurn === index} onSelect={() => { onSelectTurn(index); }} />,
        row.stepTrigger ?? DASH, out.labels[index][row.chosenIndex], cacheActivity(row),
        usd4(row.decisionCostNowUsd), usd4(row.costNowUsd), usd4(total), ttlText((end - start) / 1000),
      ],
    };
  });
  return <Table size="sm" label="Per-turn Oxford decisions and cost" columns={TURN_COLUMNS} rows={rows} />;
}

const Q_COLUMNS = ['Candidate', moneyColumn('Estimated now'), moneyColumn('Expected future cost'), moneyColumn('Switch penalty'), moneyColumn('Score')];

function candidateMarkers(subIndex: number, row: WireConversationRow): string {
  const marks: string[] = [];
  if (subIndex === row.chosenSubIndex) marks.push('chosen');
  if (subIndex === row.rawBestSubIndex && row.gateOpened) marks.push('lowest score');
  return marks.length === 0 ? '' : ` · ${marks.join(' · ')}`;
}

const penalty = (row: WireConversationRow, index: number) =>
  row.candidatePoolIndices[index] === row.incumbentPool ? 0 : row.kappa * row.recreatePremiumUsd;

function CandidateTable({ row, labels }: { row: WireConversationRow; labels: readonly string[] }) {
  const rows: TableRow[] = row.allowedIndices.map((index, subIndex) => {
    const estimate = row.candidateCostNowUsd[index];
    const friction = penalty(row, index);
    const score = row.scores[subIndex];
    return {
      props: { 'data-wg-candidate-row': String(subIndex), 'data-chosen': subIndex === row.chosenSubIndex ? 'true' : undefined },
      cells: [
        `${labels[index]}${candidateMarkers(subIndex, row)}`,
        usd4(estimate), usd4(score - estimate - friction), usd4(friction), usd4(score),
      ],
    };
  });
  return <Table size="sm" label="Decision scores: current estimate, future forecast and switch penalty" columns={Q_COLUMNS} rows={rows} />;
}

function PoolLives({ row }: { row: WireConversationRow }) {
  const rows: TableRow[] = row.poolNames.map((name, index) => [name, ttlText(row.poolLivesAfterSec[index])]);
  return <Table size="sm" label="Estimated cache life at completion" columns={['Route pool', 'Longest estimated life left']} rows={rows} />;
}

function DecisionFacts({ row }: { row: WireConversationRow }) {
  return (
    <dl className="batch-calc-stats">
      <Stat label="Estimated turn cost" value={usd4(row.decisionCostNowUsd)} />
      <Stat label="Billed turn cost" value={usd4(row.costNowUsd)} />
      <Stat label="Effective κ (switch penalty)" value={row.kappa.toFixed(2)} />
      <Stat label="Switch penalty (not billed)" value={usd4(penalty(row, row.chosenIndex))} />
      <Stat label="Effective margin" value={pct(row.margin)} />
      <Stat label="Margin overrode lowest score" value={row.gateOpened ? 'Yes' : 'No'} />
      <Stat label="Probability this lineage ends" value={pct(row.terminalProb)} />
      <Stat label="Expiry risk if branch continues" value={pct(row.missProbAtLife)} />
    </dl>
  );
}

const tokens = (count: number) => count.toLocaleString('en-US', { maximumFractionDigits: 2 });
function CacheFacts({ row, suffixOnly }: { row: WireConversationRow; suffixOnly: boolean }) {
  const limited = suffixOnly && (row.chosenWriteId === '12h' || row.chosenStaticWriteId === '12h');
  return (
    <>
      <p className="batch-calc-fixed">
        {cacheActivity(row)} · input tokens: {tokens(row.readTokens)} read, {tokens(row.writeTokens)} written, {tokens(row.ordinaryTokens)} ordinary.
      </p>
      <p className="batch-calc-note">
        A read plus a write shows reuse and a new write on the same turn.{' '}
        {limited ? 'The replay limits a 12-hour suffix write to the reused prefix’s expiry.' : 'The replay assumes a suffix write renews the covered prefix.'}{' '}
        The longest remaining lifetime can apply to only part of the input. Expiry risk is P(pause ≥ remaining life after queue | branch continues); it does not predict a prefix match.
      </p>
      <PoolLives row={row} />
    </>
  );
}

function TurnInspector({ out, selectedTurn }: Pick<Selection, 'out' | 'selectedTurn'>) {
  const row = out.result.rows[selectedTurn], labels = out.labels[selectedTurn];
  const excluded = labels.filter((_, index) => !row.allowedIndices.includes(index));
  return (
    <section>
      <h3 className="batch-calc-subhead">{`Turn ${row.turnIndex + 1} decision inspector`}</h3>
      <p className="batch-calc-fixed">
        {`${row.stepTrigger ?? DASH} · prior pause ${ttlText(row.priorIdleGapSec)} · ${labels[row.chosenIndex]} · queue wait ${ttlText(row.queueWaitSec)}.`}
      </p>
      <DecisionFacts row={row} />
      <p className="batch-calc-note">Oxford estimates output before each decision. The bill uses recorded output. Neither the switch penalty nor the margin is billed. On a cold start the effective κ and margin are zero (no warm incumbent); later, the penalty is κ × the Live cold premium and the margin is a fraction of the Live turn cost.</p>
      <CandidateTable row={row} labels={labels} />
      {excluded.length ? <p className="batch-calc-note">Filtered by the session wait budget: {excluded.join(', ')}.</p> : null}
      <CacheFacts row={row} suffixOnly={out.suffixOnly} />
    </section>
  );
}

export function OutputBreakdown(props: Selection) {
  const { result } = props.out;
  return (
    <details className="batch-calc-details">
      <summary className="batch-calc-summary">
        Show the work: per-turn decisions &amp; chosen-turn inspector{' '}
        <span className="batch-calc-synopsis">{`${result.rows.length} turns · ${usd(result.totalCostUsd)} Oxford · ${usd(result.liveDefaultCostUsd)} Live-default`}</span>
      </summary>
      <p className="batch-calc-note">In submission order. Elapsed time includes pauses, queue waits and execution through the latest completion so far.</p>
      <TurnTable {...props} />
      <TurnInspector out={props.out} selectedTurn={props.selectedTurn} />
    </details>
  );
}
