import { TabsDemo } from '../../../islands/tabs-demo/TabsDemo';

export const tabsShowcase = {
  id: 'tabs',
  title: 'Tabs',
  description:
    'One strip, four sides. The side is logical, the axis is declared, and the marker is reserved on every tab so selecting one repaints a colour and never moves the label. The panel is a slot; the caller owns the surface.',
  render: () => (
    <div data-island="tabs-demo">
      <TabsDemo />
    </div>
  ),
};
