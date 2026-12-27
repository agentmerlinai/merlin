import { Pager } from '@merlin/ui';
import { siteHref } from '../../../data/site';

export const pagerShowcase = {
  id: 'pager',
  title: 'Pager',
  description:
    'A reading order closes with two doors. Surface lifts each door; the destination name carries the hierarchy.',
  render: () => (
    <div className="ds-stack">
      <Pager
        label="Example pager"
        previous={{ label: 'Components', href: siteHref('/design-system/components/') }}
        next={{ label: 'Design', href: siteHref('/design-system/') }}
      />
      <Pager
        label="Example pager with one door"
        next={{ label: 'Design', href: siteHref('/design-system/') }}
      />
    </div>
  ),
};
