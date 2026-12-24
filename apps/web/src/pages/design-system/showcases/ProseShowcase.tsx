import { Prose, type Block } from '@merlin/ui';

const BLOCKS: Block[] = [
  { kind: 'p', runs: ['The agent writes a typed surface, not JSX. The compiler reads the page before it renders a section.'] },
  { kind: 'h3', text: 'One pass, every issue' },
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- `link` is a catalog run key; the rule mistakes it for String.prototype.link.
  { kind: 'ul', items: [['A layer returns every issue it finds.'], ['The agent repairs in one pass.'], [{ link: { href: '#', text: 'Open the law ladder' } }, ' when a rule is unclear.']] },
  { kind: 'quote', runs: ['A page can be valid JSON and still not be yours.'] },
];

export const proseShowcase = {
  id: 'prose',
  title: 'Prose',
  description:
    'A closed block grammar: paragraph, h3, list, and quote, with inline text, code, and links. No HTML and no heading above h3, so the page outline stays the header’s job.',
  render: () => <Prose blocks={BLOCKS} />,
};
