import { Card, Disclosure, NumberedList, Table } from '@merlin/ui';
import { Icon } from '../../../components/Icon';
import { architecture } from '../../../data/architecture';
import { FlowSection } from '../components/FlowSection';
import { constraintRows, invariantRows, rejectedRows } from '../components/concernKinds';

export function Considerations() {
  return (
    <FlowSection
      id="considerations"
      index="04 / 06"
      eyebrow="Trade-offs"
      title="What shaped the design"
      icon="puzzle-piece"
    >
      <p className="section-sub">
        {architecture.principles.length} principles settle the recurring arguments. The
        forces and runtimes below show where they came from.
      </p>

      <div className="arch-principles">
        {architecture.principles.map((principle, index) => (
          <Card className="arch-principle" key={principle}>
            <Card.Index>{String(index + 1).padStart(2, '0')}</Card.Index>
            <p>{principle}</p>
          </Card>
        ))}
      </div>

      <div className="arch-table-block">
        <h3 className="arch-h3"><Icon name="arrows-horizontal" />Forces and trade-offs</h3>
        <Table
          label="Forces and trade-offs"
          columns={architecture.forces.columns}
          rows={architecture.forces.rows}
        />
      </div>

      <div className="arch-table-block">
        <h3 className="arch-h3"><Icon name="monitor" />Runtimes the package must hold</h3>
        <Table
          label="Runtime matrix"
          columns={architecture.runtimeMatrix.columns}
          rows={architecture.runtimeMatrix.rows}
        />
      </div>

      <Disclosure
        icon={<Icon name="shield-check" />}
        label={`${architecture.invariants.rows.length} invariants`}
        meta="each maps to a named test"
      >
        <Table
          surface="none"
          label="Invariants"
          columns={architecture.invariants.columns}
          rows={invariantRows(architecture.invariants.rows)}
        />
      </Disclosure>

      <Disclosure
        icon={<Icon name="arrow-u-up-left" />}
        label={`${architecture.rejected.rows.length} rejected alternatives`}
      >
        <Table
          surface="none"
          label="Rejected alternatives"
          columns={architecture.rejected.columns}
          rows={rejectedRows(architecture.rejected.rows)}
        />
      </Disclosure>

      <Disclosure
        icon={<Icon name="wrench" />}
        label={`${architecture.constraints.rows.length} hard constraints`}
      >
        <Table
          surface="none"
          label="Constraints"
          columns={architecture.constraints.columns}
          rows={constraintRows(architecture.constraints.rows)}
        />
      </Disclosure>

      <h3 className="arch-h3"><Icon name="check-circle" />How the package is tested</h3>
      <NumberedList items={architecture.testing} label="How the package is tested" />
    </FlowSection>
  );
}
