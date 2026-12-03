import { Card, Disclosure, NumberedList, Table } from '@merlin/ui';
import { Icon } from '../../../components/Icon';
import { architecture } from '../../../data/architecture';
import { binaryCell } from '../components/BinaryValue';
import { FlowSection } from '../components/FlowSection';

/* The diagram names the three objects inside the package (§5); the layer
   table below is the canonical responsibility list. */
const kernelPlates = [
  { name: 'ModelCatalog', note: 'identity and data' },
  { name: 'Provider', note: 'auth and defaults' },
  { name: 'AdapterRegistry', note: 'one protocol each' },
];

export function Layers() {
  return (
    <FlowSection
      id="architecture"
      index="02 / 06"
      eyebrow="Layers"
      title="Three layers, one kernel"
      icon="cube"
    >
      <p className="section-sub">
        The host talks to one package. Inside it, identity, protocol, and policy each
        change on their own schedule.
      </p>

      <div className="arch-diagram">
        <Card className="arch-node">
          <Card.Header eyebrow={<><Icon name="plug" />Host</>} title="Host ports" />
          <p>secrets · storage · transport · clock · observer</p>
        </Card>
        <div className="arch-diagram-arrow" aria-hidden="true">
          <Icon name="arrow-right" />
        </div>
        <Card surface="well" className="arch-core">
          <p className="eyebrow"><Icon name="cube" className="icon" />{architecture.packageName}</p>
          <div className="arch-plates">
            {kernelPlates.map((plate) => (
              <div className="surface-plate arch-plate" key={plate.name}>
                <strong>{plate.name}</strong>
                <span>{plate.note}</span>
              </div>
            ))}
          </div>
          <p className="surface-plate arch-band">
            auth · cache · price · retry · validation · observe
          </p>
        </Card>
        <div className="arch-diagram-arrow" aria-hidden="true">
          <Icon name="arrow-right" />
        </div>
        <Card surface="well" className="arch-node arch-node--right">
          <Card.Header eyebrow={<><Icon name="hard-drive" />Outside</>} title="Provider APIs / local runtimes" />
          <div className="arch-plates">
            <span className="surface-plate arch-plate">Hosted APIs</span>
            <span className="surface-plate arch-plate">Local runtimes</span>
          </div>
        </Card>
      </div>

      <div className="arch-table-block">
        <h3 className="arch-h3"><Icon name="frame-corners" />Layer responsibilities</h3>
        <Table
          label="Layer responsibilities"
          columns={architecture.layers.columns}
          rows={architecture.layers.rows}
        />
      </div>

      <h3 className="arch-h3"><Icon name="list-numbers" />Dependency rules</h3>
      <NumberedList items={architecture.dependencyRules} label="Dependency rules" />

      <div className="arch-table-block">
        <h3 className="arch-h3"><Icon name="puzzle-piece" />Model kinds</h3>
        <Table
          label="Model kinds"
          columns={architecture.kinds.columns}
          rows={architecture.kinds.rows.map((row) => row.map(binaryCell))}
        />
      </div>

      <div className="arch-table-block">
        <h3 className="arch-h3"><Icon name="database" />Three caches, three owners</h3>
        <Table
          label="Caches and their owners"
          columns={architecture.caches.columns}
          rows={architecture.caches.rows.map((row) => row.map(binaryCell))}
        />
      </div>

      <Disclosure
        icon={<Icon name="folder-simple" />}
        label="Package layout"
        meta={`${architecture.packageLayout.rows.length} paths`}
      >
        <Table
          surface="none"
          label="Package layout"
          columns={architecture.packageLayout.columns}
          rows={architecture.packageLayout.rows}
        />
      </Disclosure>
    </FlowSection>
  );
}
