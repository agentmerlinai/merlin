import { Disclosure, Table, type TableColumn } from '@merlin/ui';
import { Icon } from '../../../components/Icon';

const COLUMNS: TableColumn[] = ['Alternative', 'Why it is rejected', { label: 'See', align: 'end' }];

const ROWS = [
  ['Put provider logic in the host', 'The host would own wire formats, auth, and retries.', '§5'],
  ['One package per provider', 'Shared contracts drift and conformance tests diverge.', '§4.1'],
  ['A native or WASM core', 'Adds a build and deployment surface for every runtime.', '§14'],
];

const CONSTRAINTS: TableColumn[] = ['Constraint', 'What it forbids'];

const CONSTRAINT_ROWS = [
  ['One boundary', 'The host never owns a wire format.'],
  ['One contract', 'A provider adapts to the published surface, never the reverse.'],
  ['One test per invariant', 'An unclaimed rule is dead weight.'],
];

export const disclosureShowcase = {
  id: 'disclosure',
  title: 'Disclosure',
  description:
    'A native details element. The root is the surface, so an open body shares one boundary with its summary. The body is edge-to-edge; the table passes surface="none" and brings the inset. The label is the title, the meta is one tier down. The mark is drawn in CSS, so the icon kit never changes it.',
  render: () => (
    <div className="ds-stack">
      <Disclosure
        icon={<Icon name="shield-check" />}
        label="Rejected alternatives"
        meta={`${ROWS.length} rows`}
        defaultOpen
      >
        <Table label="Rejected alternatives showcase" surface="none" columns={COLUMNS} rows={ROWS} />
      </Disclosure>
      <Disclosure icon={<Icon name="wrench" />} label="Hard constraints" meta={`${CONSTRAINT_ROWS.length} rows`}>
        <Table
          label="Hard constraints showcase"
          surface="none"
          size="sm"
          columns={CONSTRAINTS}
          rows={CONSTRAINT_ROWS}
        />
      </Disclosure>
    </div>
  ),
};
