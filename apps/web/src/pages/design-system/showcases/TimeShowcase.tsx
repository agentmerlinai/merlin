import { Table, Time, resolveGroupTimeFormat, type TableColumn } from '@merlin/ui';

const MEAN_FORMAT = resolveGroupTimeFormat([120, 300, 600]);

const WAIT_COLUMNS: TableColumn[] = [
  'Pool',
  { label: 'Mean wait', align: 'end' },
  { label: 'p95 (min)', align: 'end' },
];

const WAIT_ROWS = [
  ['Interactive', 120, 7.5],
  ['Batch', 300, 12.25],
  ['Backfill', 600, 25],
] as const;

/* One showcase groups by reading context: sentence flow inherits the voice,
   aligned columns share one unit from the group and pin the header unit. */
export const timeShowcase = {
  id: 'time',
  title: 'Time',
  description:
    'Durations, signed deltas, and calendar dates. Inline values inherit the surrounding type; readouts align in columns under the time style.',
  render: () => (
    <div className="ds-stack">
      <p>
        A warm write stays valid for <Time seconds={300} /> and a hybrid prompt for <Time seconds={95} />;
        moving a prefix from cold to warm saves <Time kind="delta" seconds={-45} /> (or costs{' '}
        <Time kind="delta" seconds={30} /> on a miss). Catalog measured on <Time kind="instant" iso="2026-12-23" />;
        latest snapshot <Time kind="instant" iso="2026-12-24T14:05:00Z" />.
      </p>
      <p>
        Auto units pick the largest fitting magnitude (<Time seconds={45} />, <Time seconds={95} />); a pinned unit
        keeps precision explicit (<Time seconds={90} unit="s" digits={1} />,{' '}
        <Time seconds={0.25} unit="ms" digits={0} />).
      </p>
      <Table
        label="Pool queue waits"
        columns={WAIT_COLUMNS}
        rows={WAIT_ROWS.map(([pool, mean, p95]) => [
          pool,
          <Time key="mean" variant="readout" seconds={mean} unit={MEAN_FORMAT.unit} digits={MEAN_FORMAT.digits} />,
          <Time key="p95" variant="readout" seconds={p95 * 60} unit="min" digits={2} unitDisplay="none" />,
        ])}
      />
    </div>
  ),
};
