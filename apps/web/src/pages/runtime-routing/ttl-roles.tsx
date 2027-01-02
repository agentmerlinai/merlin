import { useState } from 'react';
import { Button, Table, type TableColumn, type TableRow } from '@merlin/ui';
import { formatSignedPercent, formatSignedUsd } from '../../data/batch-workloads.ts';
import { HUMAN_GAPS_SEC, ROLE_KEYS, type RoleKey } from '../../data/claude-code-scenario.ts';
import { LANE_LABELS, TTL_CASES } from '../../data/pr-review-levers.ts';
import {
  TUNED_TTL_STATE, roleTtlSeconds, ttlRun,
  type TtlChoice, type TtlRoleState,
} from '../../data/ttl-roles.ts';
import { Stat } from './calculator-fields.tsx';

const usd2 = (n: number): string => `$${n.toFixed(2)}`;
const usd4 = (n: number): string => `$${n.toFixed(4)}`;
const pairUsd = (n: number): string => `${usd2(n)} (${usd4(n)})`;
const CHOICES: readonly TtlChoice[] = ['5m', '1h'];
const TUNED_RUN = ttlRun(TUNED_TTL_STATE);

const COLUMNS: TableColumn[] = [
  'Role',
  'Write TTL',
  { label: '5m bill', align: 'end' },
  { label: '1h bill', align: 'end' },
  { label: '1h vs 5m', align: 'end' },
  { label: 'Δ vs tuned', align: 'end' },
];

function ChoiceButtons({ role, value, onChange }: {
  role: RoleKey; value: TtlChoice; onChange: (choice: TtlChoice) => void;
}) {
  return (
    <div role="group" aria-label={`${LANE_LABELS[role]} cache TTL`} className="ttl-roles-toggle">
      {CHOICES.map(choice => (
        <Button key={choice} type="button" size="sm" variant="outline" className="ttl-roles-choice"
          aria-pressed={value === choice} onClick={() => { onChange(choice); }}>
          {choice}
        </Button>
      ))}
    </div>
  );
}

function RoleTable({ state, onChoice }: {
  state: TtlRoleState; onChoice: (role: RoleKey, choice: TtlChoice) => void;
}) {
  const run = ttlRun(state);
  const rows: TableRow[] = ROLE_KEYS.map(role => {
    const roleCase = TTL_CASES.roles[role];
    const liveDelta = run.roles[role].usd - roleCase.chosenBillUsd;
    return {
      cells: [
        LANE_LABELS[role],
        <ChoiceButtons key={role} role={role} value={state[role]} onChange={choice => { onChoice(role, choice); }} />,
        usd4(roleCase.fiveMinUsd),
        usd4(roleCase.oneHourUsd),
        `${formatSignedUsd(roleCase.oneHourDeltaUsd, 4)} (${formatSignedPercent(roleCase.oneHourDeltaShare)})`,
        formatSignedUsd(liveDelta, 4),
      ],
    };
  });
  return (
    <Table className="ttl-roles-table" size="sm" surface="none"
      label="Cache TTL role bills at tuned targets" columns={COLUMNS} rows={rows} />
  );
}

function TtlStats({ total }: { total: number }) {
  const tuned = TUNED_RUN.total;
  const delta = total - tuned;
  return (
    <dl className="grid pr-walk-stats">
      <Stat className="pr-walk-stat" data-layout-span="bento-third" label="Policy bill now" value={pairUsd(total)} />
      <Stat className="pr-walk-stat" data-layout-span="bento-third" label="Tuned bill" value={pairUsd(tuned)} />
      <Stat className="pr-walk-stat" data-layout-span="bento-third" label="Change vs tuned"
        value={`${formatSignedUsd(delta)} (${formatSignedPercent(delta / tuned)})`} />
    </dl>
  );
}

function TtlNotes({ mainChoice }: { mainChoice: TtlChoice }) {
  const outlasted = HUMAN_GAPS_SEC.filter(gap => gap > roleTtlSeconds('main', mainChoice)).length;
  return (
    <div className="ttl-roles-notes">
      <p className="pr-walk-note">
        {`Main loop: ${String(outlasted)} of ${String(HUMAN_GAPS_SEC.length)} human pauses outlast the ${mainChoice} write.`}
      </p>
      <p className="pr-walk-note">
        {`Review waves: 1h costs ${usd4(TTL_CASES.reviewInsurance.premiumUsd)} over 5m as queue-jitter insurance; 5m assumes every job starts within 5m of the wave’s first job.`}
      </p>
    </div>
  );
}

export function TtlRolesPanel() {
  const [state, setState] = useState<TtlRoleState>(() => ({ ...TUNED_TTL_STATE }));
  const choose = (role: RoleKey, choice: TtlChoice): void => {
    setState(current => ({ ...current, [role]: choice }));
  };
  const total = ttlRun(state).total;
  return (
    <div className="ttl-roles">
      <TtlStats total={total} />
      <RoleTable state={state} onChoice={choose} />
      <TtlNotes mainChoice={state.main} />
    </div>
  );
}

export default TtlRolesPanel;
