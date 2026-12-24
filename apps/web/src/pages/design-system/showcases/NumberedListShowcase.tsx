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
          'The surface imports the catalog. The catalog never imports a surface.',
          'The kit owns components. A page owns composition.',
          'Every value has one owner. A page writes no CSS.',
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
      {/* `mark` signs one step: the product's own turn replaces its ordinal
          with the brand mark, so the step reads as part of the list. */}
      <NumberedList
        label="NumberedList with a signed step"
        mark={2}
        items={['Write the spec.', 'Present it as the product renders it.']}
      />
    </>
  ),
};
