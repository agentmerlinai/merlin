import { NumberedList } from '@merlin/ui';

export const numberedListShowcase = {
  id: 'numbered-list',
  title: 'NumberedList',
  description:
    'A rule list with a code index and one hairline per row. The index repeats the order, so it is hidden from assistive technology.',
  render: () => (
    <>
      <NumberedList
        label="Dependency rules"
        items={[
          'The host imports one package. The package never imports the host.',
          'Identity and protocol change on separate schedules.',
          'Policy lives in the kernel, not in an adapter.',
        ]}
      />
      {/* `start` is the list's own number: the visible index repeats the
          native order, so a list that continues another list states where it
          resumes. */}
      <NumberedList
        label="NumberedList from four"
        start={4}
        items={['Resume the count.', 'Keep the native order.', 'Hide the index from assistive technology.']}
      />
    </>
  ),
};
