import { DefinitionList } from '@merlin/ui';

export const definitionListShowcase = {
  id: 'definition-list',
  title: 'DefinitionList',
  description:
    'Terms and values in an auto-fitting grid. Metrics use the heading face; terms use the code face.',
  render: () => (
    <div className="ds-stack">
      <DefinitionList
        label="Published envelope"
        variant="metric"
        rule="top"
        minColumn="18ch"
        items={[
          { term: 'Specs', detail: '12' },
          { term: 'Code', detail: '640' },
          { term: 'Tests', detail: '520' },
          { term: 'Test share', detail: '45%' },
        ]}
      />
      <DefinitionList
        label="Spec anatomy"
        minColumn="24ch"
        items={[
          { term: 'Goal', detail: 'The outcome the PR must make true.' },
          { term: 'Contract added', detail: 'The symbols a later PR may rely on.' },
          { term: 'Rules', detail: 'The invariants the implementation must preserve.' },
        ]}
      />
    </div>
  ),
};
