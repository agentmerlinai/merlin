import { NestedItem, NestedList, NestedRow } from '@merlin/ui';

export const nestedListShowcase = {
  id: 'nested-list',
  title: 'NestedList',
  description:
    'One nesting geometry for links and outline rows. The nested group owns the step, the row owns the inset, and a guide never moves the text column.',
  render: () => (
    <div className="ds-stack">
      <NestedList label="Documentation sections">
        <NestedItem>
          <NestedRow asChild><a href="#overview">Design system</a></NestedRow>
          <NestedList label="Design system pages">
            <NestedItem>
              <NestedRow asChild><a href="#overview">Components</a></NestedRow>
              <NestedList label="Component sections" guide>
                <NestedItem><NestedRow asChild><a href="#props">Tokens</a></NestedRow></NestedItem>
                <NestedItem><NestedRow asChild><a href="#props">Layout</a></NestedRow></NestedItem>
              </NestedList>
            </NestedItem>
            <NestedItem>
              <NestedRow asChild><a href="#overview">Reference</a></NestedRow>
              <NestedList label="Reference sections" guide>
                <NestedItem><NestedRow asChild><a href="#props">Values</a></NestedRow></NestedItem>
                <NestedItem><NestedRow asChild><a href="#props">Rules</a></NestedRow></NestedItem>
              </NestedList>
            </NestedItem>
          </NestedList>
        </NestedItem>
        <NestedItem><NestedRow asChild><a href="#overview">Development process</a></NestedRow></NestedItem>
      </NestedList>
    </div>
  ),
};
