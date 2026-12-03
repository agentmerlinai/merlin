import { Card, DefinitionList, NumberedList } from '@merlin/ui';
import { Icon } from '../../../components/Icon';
import { architecture } from '../../../data/architecture';
import { FlowSection } from '../components/FlowSection';

const ANATOMY_NOTE: Record<string, string> = {
  Goal: 'The outcome the PR must make true.',
  'Contract added': 'The symbols and behaviour a later PR may rely on.',
  Rules: 'The invariants the implementation must preserve.',
  Tests: 'The checks the suite proves, shown under each PR.',
  'Out of scope': 'The work another PR owns, named so the boundary stays sharp.',
};

const anatomy = architecture.specTemplate.map((name) => ({
  term: name,
  detail: ANATOMY_NOTE[name] ?? '',
}));

const specs = architecture.milestones.flatMap((milestone) => milestone.specs);
const largest = specs.reduce((current, spec) => (spec.loc > current.loc ? spec : current));

const envelope = [
  { term: 'Specs', detail: architecture.specCount },
  { term: 'Code', detail: architecture.codeTotal.toLocaleString('en-US') },
  { term: 'Tests', detail: architecture.testTotal.toLocaleString('en-US') },
  { term: 'Test share', detail: `${architecture.testShare}%` },
  { term: 'Average', detail: `${architecture.averageLoc} lines` },
  {
    term: 'Largest PR',
    detail: `${largest.id} at ${largest.loc} lines · ${largest.code} code / ${largest.tests} tests`,
  },
];

export function Agreement() {
  return (
    <FlowSection id="agreement" index="06 / 06" eyebrow="Delivery" title="How a PR lands" icon="check-circle">
      <p className="section-sub">
        One contract per PR, one green build, no forward dependency. The spec is the
        review surface.
      </p>

      <NumberedList items={architecture.prRules} label="Pull request rules" />

      <Card className="arch-budget">
        <Card.Header icon={<Icon name="scroll" />} title="One published envelope" titleSize="lg" />
        <p>
          The ledger makes the size of the work reviewable before the first line is
          written.
        </p>
        <DefinitionList
          items={envelope}
          label="Published envelope"
          variant="metric"
          rule="top"
          minColumn="18ch"
        />
      </Card>

      <Card surface="well" className="arch-anatomy">
        <Card.Header icon={<Icon name="file-text" />} title="Spec anatomy" titleSize="lg" />
        <DefinitionList items={anatomy} label="Spec anatomy" minColumn="16ch" />
      </Card>
    </FlowSection>
  );
}
