import { DefinitionList, Icon } from '@merlin/ui';

export const definitionListShowcase = {
  id: 'definition-list',
  title: 'DefinitionList',
  description:
    'Terms and values in an auto-fitting grid. Metrics use the heading face; terms use the code face; field rows read as a ledger.',
  render: () => (
    <div className="ds-stack">
      <DefinitionList
        label="The three layers"
        variant="metric"
        rule="top"
        minColumn="18ch"
        items={[
          { term: 'Tokens', detail: 'Values and roles' },
          { term: 'Kit', detail: 'Components and layouts' },
          { term: 'Surface', detail: 'The page tree and content' },
        ]}
      />
      <DefinitionList
        label="Surface anatomy"
        minColumn="24ch"
        items={[
          { term: 'Goal', detail: 'The outcome the page must make true.' },
          { term: 'Composition', detail: 'The typed tree the agent writes.' },
          { term: 'Guard', detail: 'The law the build runs before review.' },
        ]}
      />
      <DefinitionList
        label="Spec fields"
        variant="field"
        items={[
          { term: 'Adds', detail: 'the value and behaviors it delivers, not the files it touches', icon: <Icon name="puzzle-piece" /> },
          { term: 'Acceptance', detail: 'a command or a number decides it, not a judgment call', icon: <Icon name="check-circle" /> },
        ]}
      />
    </div>
  ),
};
