import { Select } from '@merlin/ui';

export const selectShowcase = {
  id: 'select',
  title: 'Select',
  description: 'A labelled native select with a visible focus ring. The label is part of the component.',
  render: () => (
    <div className="ds-form">
      <Select label="Workspace name" defaultValue="research">
        <option value="research">Acme research</option>
        <option value="operations">Acme operations</option>
      </Select>
      <Select label="Repository" defaultValue="merlin-ops">
        <option value="merlin-ops">acme/merlin-ops</option>
        <option value="merlin-docs">acme/merlin-docs</option>
      </Select>
      <Select label="Disabled" defaultValue="read-only" disabled>
        <option value="read-only">Read only</option>
        <option value="archived">Archived</option>
      </Select>
    </div>
  ),
};
