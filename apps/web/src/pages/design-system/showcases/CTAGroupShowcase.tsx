import { CTAGroup, Icon } from '@merlin/ui';

export const ctaGroupShowcase = {
  id: 'cta-group',
  title: 'CTAGroup',
  description:
    'One primary action and one optional secondary link. A surface never renders two primary actions; navigation stays a link.',
  render: () => (
    <CTAGroup
      primary={{ label: 'Read the thesis', href: '#', icon: <Icon name="arrow-right" /> }}
      secondary={{ label: 'See the architecture', href: '#' }}
    />
  ),
};
