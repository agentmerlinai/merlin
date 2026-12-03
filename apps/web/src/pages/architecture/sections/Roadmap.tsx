import { Badge, Card, DefinitionList, Table, type TableColumn } from '@merlin/ui';
import { Icon } from '../../../components/Icon';
import { architecture } from '../../../data/architecture';
import { repo } from '../../../data/project';
import { FlowSection } from '../components/FlowSection';

/* One glyph per lane letter. The rail, the milestone eyebrow, the lane card,
   and every PR row repeat it, so a letter reads the same everywhere without
   a second colour language. */
const MILESTONE_ICONS: Record<string, string> = {
  A: 'cube', B: 'database', C: 'plug', D: 'cpu', E: 'puzzle-piece',
  F: 'scroll', G: 'lightning', H: 'git-fork', I: 'shield-check',
};

/* One glyph per lane: a milestone that runs two lanes shows both, so the
   parallel structure is visible before the names. */
function MilestoneMark({ lanes }: { lanes: { letter: string }[] }) {
  return lanes.map((lane) => (
    <Icon key={lane.letter} name={MILESTONE_ICONS[lane.letter]} />
  ));
}

/* A spec id is the thread's link. Every row answers both directions: the ids it
   needs and the ids that close what it leaves. */
function SpecChip({ id }: { id: string }) {
  return <a className="arch-pr-chip" href={`#spec-${id}`}>{id}</a>;
}

/* The proof tag names the kind of evidence, not its volume: the budget number
   takes its own line under the tags. The PR cell holds two roles, and the
   proximity rule in `design-system.json` forbids squeezing them onto one line. */
function ProofTag({ kind, count }: { kind: string; count?: number }) {
  return <span className="arch-proof" data-proof={kind}>{kind}{count ? ` ×${count}` : null}</span>;
}

/* The spec keeps symbols in backticks. Rendering them as code keeps the check
   the same words a reviewer reads in the spec, with the symbols distinct. */
function InlineText({ text }: { text: string }) {
  return text.split('`').map((part, index) =>
    index % 2 === 1 ? <code key={index}>{part}</code> : part
  );
}

const PR_COLUMNS: TableColumn[] = [
  'PR',
  'Adds',
  'Needs',
  'Still missing',
  { label: 'Code', align: 'end' },
  { label: 'Tests', align: 'end' },
];

export function Roadmap() {
  return (
    <FlowSection
      id="roadmap"
      index="05 / 06"
      eyebrow="Roadmap"
      title={`${architecture.milestones.length} milestones, ${architecture.specCount} PRs`}
      icon="list-numbers"
    >
      {/* The kit owns the control's position: every strip is a native
          disclosure, closed until the reader asks for its checks. */}
      <p className="section-sub">
        Every PR names what it needs, what it adds, what it leaves, its proof:
        unit, protocol, property, or guard, and the checks that show it works.
        Each milestone pairs exit criteria with the proof mix of its PRs and
        hands the next one its entry needs; the last milestone is the release gate.
      </p>

      <ol className="arch-milestone-rail" aria-label="Milestones">
        {architecture.milestones.map((milestone) => (
          <li key={milestone.order}>
            <a href={`#milestone-${milestone.order}`}>
              <span className="arch-rail-num">
                <MilestoneMark lanes={milestone.lanes} />
                {String(milestone.order).padStart(2, '0')}
              </span>
              <span className="arch-rail-name">{milestone.name}</span>
              <span className="arch-rail-count">{milestone.specs.length} PRs</span>
            </a>
          </li>
        ))}
      </ol>

      {architecture.milestones.map((milestone) => {
        const gates = [
          {
            term: (
              <span className="arch-gate">
                <Icon name="download-simple" />
                Entry needs
              </span>
            ),
            detail: milestone.entryNeeds,
          },
          {
            term: (
              <span className="arch-gate">
                <Icon name="check-circle" />
                Exit criteria
              </span>
            ),
            detail: milestone.exit,
          },
          {
            term: (
              <span className="arch-gate">
                <Icon name="check" />
                Proof
              </span>
            ),
            detail: (
              <span className="arch-proof-mix">
                {milestone.proof.map(({ kind, count }) => (
                  <ProofTag kind={kind} count={count} key={kind} />
                ))}
                <span className="arch-proof-total">{milestone.checks} checks</span>
              </span>
            ),
          },
          ...(milestone.unlocks
            ? [{
                term: (
                  <span className="arch-gate">
                    <Icon name="arrow-right" />
                    Unlocks
                  </span>
                ),
                detail: (
                  <span className="arch-gate-next">
                    <a href={`#milestone-${milestone.unlocks.order}`}>
                      Milestone {milestone.unlocks.order}
                    </a>
                    <span>waits on</span>
                    <span className="arch-pr-chips">
                      {milestone.unlocks.ids.map((id) => (
                        <SpecChip id={id} key={id} />
                      ))}
                    </span>
                  </span>
                ),
              }]
            : []),
        ];
        const rows = milestone.specs.map((spec) => ({
          cells: [
            <span className="arch-rule" key="pr">
              <Icon name={MILESTONE_ICONS[spec.id[0]]} />
              <a className="arch-pr-link" href={repo.blob(spec.path)}>
                <span className="arch-pr-id">{spec.id}</span>
                <span className="arch-pr-title">{spec.title}</span>
              </a>
            </span>,
            <span className="arch-pr-adds" key="adds">
              <span className="arch-pr-concern">{spec.concern}</span>
              <span className="arch-pr-goal">{spec.goal}</span>
            </span>,
            <span className="arch-pr-chips" key="needs">
              {spec.needs.length > 0
                ? spec.needs.map((id) => <SpecChip id={id} key={id} />)
                : 'none'}
            </span>,
            <span className="arch-pr-next" key="next">
              <span className="arch-pr-gap">{spec.missing}</span>
              {spec.next.length > 0 ? (
                <span className="arch-pr-chips">
                  {spec.next.map((id) => <SpecChip id={id} key={id} />)}
                </span>
              ) : null}
            </span>,
            <span className="arch-pr-loc" key="code">{spec.code}</span>,
            <span className="arch-pr-proof" key="tests">
              <span className="arch-pr-proof-kinds">
                {spec.proof.map((kind) => <ProofTag kind={kind} key={kind} />)}
              </span>
              <span className="arch-pr-loc arch-pr-budget">{spec.tests}</span>
            </span>,
          ],
          props: { 'data-spec': spec.id, id: `spec-${spec.id}` },
          expand: {
            id: `checks-${spec.id}`,
            /* The claim names the count; the kit places it at the strip's
               first line, so cause and effect share one reading position. */
            label: `Checks · ${spec.checks.length}`,
            content: (
              <div className="arch-check-list">
                <ul>{spec.checks.map((check) => <li key={check}><InlineText text={check} /></li>)}</ul>
              </div>
            ),
          },
        }));

        return (
          <Card
            className="arch-milestone"
            data-milestone={milestone.order}
            id={`milestone-${milestone.order}`}
            key={milestone.order}
          >
            <Card.Header
              className="arch-milestone-head"
              eyebrow={(
                <>
                  <MilestoneMark lanes={milestone.lanes} />
                  <span className="arch-milestone-order">Milestone {milestone.order} of {architecture.milestones.length}</span>
                </>
              )}
              title={milestone.name}
              titleSize="xl"
              actions={(
                <>
                  <Badge variant="primary">{milestone.specs.length} PRs</Badge>
                  <Badge>{milestone.code.toLocaleString('en-US')} code</Badge>
                  <Badge>{milestone.tests.toLocaleString('en-US')} tests</Badge>
                </>
              )}
            />

            <DefinitionList
              items={gates}
              label={`Milestone ${milestone.order} gates`}
              rule="both"
              minColumn="34ch"
            />

            {milestone.lanes.length > 1 ? (
              <div className="arch-lanes">
                {milestone.lanes.map((lane) => (
                  <Card surface="well" className="arch-lane" key={lane.letter}>
                    <Card.Header
                      icon={<Icon name={MILESTONE_ICONS[lane.letter]} />}
                      title={lane.name}
                      titleAs="h4"
                      titleSize="sm"
                      actions={<Badge>{lane.specs.length} PRs</Badge>}
                    />
                    <p>{lane.note}</p>
                  </Card>
                ))}
              </div>
            ) : (
              <p className="arch-lane-note">
                <strong>{milestone.lanes[0].name}</strong> · {milestone.lanes[0].note}
              </p>
            )}

            <Table
              label={`Milestone ${milestone.order} pull requests`}
              columns={PR_COLUMNS}
              rows={rows}
            />
          </Card>
        );
      })}
    </FlowSection>
  );
}
