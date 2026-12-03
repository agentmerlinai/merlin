import { Table, type TableColumn } from '@merlin/ui';

const COLUMNS: TableColumn[] = [
  'Layer',
  'Owns',
  { label: 'Changes when' },
];

const ROWS = [
  ['Provider', 'Identity and auth', 'A vendor or account model changes'],
  ['API adapter', 'Wire protocol', 'A provider quirk changes'],
  ['Client kernel', 'Cross-cutting policy', 'A kernel rule changes'],
  {
    cells: ['Evidence', 'Its own strip', 'A reviewer asks for the checks'],
    expand: {
      id: 'table-expand',
      label: 'Checks · 3',
      /* Open in the specimen: the review surface must show the reveal, and the
         specimen is inert, so no second control set goes live. */
      defaultOpen: true,
      content: (
        <ul>
          <li>One row per contract.</li>
          <li>The strip is a native disclosure.</li>
          <li>The content slot animates its height.</li>
        </ul>
      ),
    },
  },
];

export const tableShowcase = {
  id: 'table',
  title: 'Table',
  description:
    'A real table on a wide screen, a stack of named cards on a narrow one. The column name travels with each cell. A row may own a detail strip; the control is the strip\u2019s first line, so it can never sit in a distant column.',
  render: () => <Table label="Table showcase" columns={COLUMNS} rows={ROWS} />,
};
