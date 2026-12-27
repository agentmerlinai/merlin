import { InlineCode } from '@merlin/ui';

export const inlineCodeShowcase = {
  id: 'inline-code',
  title: 'InlineCode',
  description: 'One copyable literal inside prose, a table cell, or a label. No syntax colour and no second recipe.',
  render: () => (
    <div className="ds-stack">
      <p>
        The router reads <InlineCode>agent_cache_warmth</InlineCode> and prices the next call from it.
      </p>
      <p>
        Resume reinstantiates the VM from <InlineCode>/var/lib/merlin/snapshots</InlineCode> on the same host.
      </p>
    </div>
  ),
};
