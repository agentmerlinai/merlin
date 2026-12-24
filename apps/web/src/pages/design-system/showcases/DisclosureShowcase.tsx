import { Disclosure, Icon, Prose, Table, type TableColumn } from '@merlin/ui';

const COLUMNS: TableColumn[] = ['Alternative', 'Why it is rejected', { label: 'See', align: 'end' }];

const ROWS = [
  ['Raw CSS in a page', 'It forks the value and the guard.', 'Tokens'],
  ['A freeform canvas', 'It cannot prove the page.', 'Catalog'],
  ['A second component vocabulary', 'The catalog is the only vocabulary.', 'Kit'],
];

const CONSTRAINTS: TableColumn[] = ['Constraint', 'What it forbids'];

const CONSTRAINT_ROWS = [
  ['One vocabulary', 'A page cannot invent a component.'],
  ['One owner per value', 'A page cannot re-hue the product.'],
  ['One review unit', 'A human approves a rendered section.'],
];

export const disclosureShowcase = {
  id: 'disclosure',
  title: 'Disclosure',
  description:
    'A native details element. The root is the surface, so an open body shares one boundary with its summary. Body content aligns on the summary inset axis; Table and CodeBlock stay flush and own their inset. The label is the title, the meta is one tier down. The mark is drawn in CSS, so the icon kit never changes it.',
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
      <Disclosure
        icon={<Icon name="coins" />}
        label="Modelled savings"
        meta="1 paragraph"
        defaultOpen
      >
        <Prose
          blocks={[
            {
              kind: 'p',
              runs: [
                'The estimate subtracts cached input, batched output, and retry overhead from the list price, so the modelled saving stays conservative.',
              ],
            },
          ]}
        />
      </Disclosure>
    </div>
  ),
};
