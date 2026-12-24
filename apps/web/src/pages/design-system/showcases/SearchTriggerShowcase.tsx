import { SearchTrigger } from '@merlin/ui';

export const searchTriggerShowcase = {
  id: 'search-trigger',
  title: 'SearchTrigger',
  description: 'A quiet search trigger in the header utility tier. It opens the palette; it never pretends to accept typing. The shortcut hint stays decorative.',
  render: () => (
    <div className="ds-row">
      <SearchTrigger shortcut="⌘K" />
      <SearchTrigger shortcut="Ctrl K" />
      <SearchTrigger disabled />
    </div>
  ),
};
