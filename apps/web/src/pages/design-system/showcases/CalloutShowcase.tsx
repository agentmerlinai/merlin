import { Callout } from '@merlin/ui';

const BLOCKS = [{ kind: 'p' as const, runs: ['The surface names the island; the app component map decides what it renders.'] }];

export const calloutShowcase = {
  id: 'callout',
  title: 'Callout',
  description:
    'An inline aside with a visible title and a tinted well. The surface recipe owns fill, border, and radius; variants tint only the role variables.',
  render: () => (
    <div className="ds-stack">
      <Callout variant="note" title="Note" blocks={BLOCKS} />
      <Callout variant="tip" title="Tip" blocks={BLOCKS} />
      <Callout variant="warning" title="Warning" blocks={BLOCKS} />
      <Callout variant="danger" title="Danger" blocks={BLOCKS} />
    </div>
  ),
};
