import { Disclosure, Table } from '@merlin/ui';
import type { Part, Prop } from '../../docs/model';
import { manifestFor } from './catalog';

/* The prop contract is generated from the TypeScript implementation, so a
   renamed or added prop reaches the page without a hand edit. The root props
   and the parts are separate sections: a reader scans the surface first, then
   opens the one part they need. */

const variantNote = (variants: Record<string, string[]> = {}) =>
  Object.entries(variants).map(([group, values]) => `${group}: ${values.join(' · ')}`).join(' — ');

const displayProp = (prop: Prop) => `${prop.name}${prop.optional ? '?' : ''}`;

function PropsTable({ label, props }: { label: string; props: Prop[] }) {
  if (props.length === 0) return <p className="ds-note">No props.</p>;
  return (
    <Table
      label={label}
      size="sm"
      surface="none"
      columns={['Prop', 'Type']}
      rows={props.map((prop) => [
        <code className="ds-token-name">{displayProp(prop)}</code>,
        <code>{prop.type}</code>,
      ])}
    />
  );
}

export function RootProps({ id }: { id: string }) {
  const component = manifestFor(id);
  const variants = variantNote(component.variants);
  return (
    <div className="ds-props">
      {variants ? <p className="ds-note">{variants}</p> : null}
      <PropsTable label={`${id} props`} props={component.props} />
    </div>
  );
}

function PartBlock({ id, part }: { id: string; part: Part }) {
  return (
    <Disclosure label={part.name} meta={variantNote(part.variants) || undefined}>
      <PropsTable label={`${id} ${part.name} props`} props={part.props} />
    </Disclosure>
  );
}

export function Parts({ id }: { id: string }) {
  const { parts } = manifestFor(id);
  if (parts.length === 0) return <p className="ds-note">No parts.</p>;
  return (
    <div className="ds-parts">
      {parts.map((part) => <PartBlock id={id} part={part} key={part.name} />)}
    </div>
  );
}
