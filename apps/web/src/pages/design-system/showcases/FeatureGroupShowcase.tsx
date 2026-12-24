import { FeatureGroup, Icon } from '@merlin/ui';

export const featureGroupShowcase = {
  id: 'feature-group',
  title: 'FeatureGroup',
  description:
    'Two to six parallel claims under one subject. A list, not one card per claim: the claims share one reading order and one surface.',
  render: () => (
    <FeatureGroup
      label="What the compiler enforces"
      presentation="ruled"
      items={[
        { title: 'Intent first', body: 'The agent writes a typed surface before it renders a section.', icon: <Icon name="list-numbers" /> },
        { title: 'Law, not taste', body: 'Catalog, composition, tokens, page, and ports are gates.', icon: <Icon name="shield-check" /> },
        { title: 'One tree', body: 'The same components render live and static.', icon: <Icon name="git-branch" /> },
      ]}
    />
  ),
};
