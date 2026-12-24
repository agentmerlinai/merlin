/* The promise the design system makes to an agent. Authored copy only: this
   module names no route, component, or value, so it cannot become a second
   registry. The hero, the problem act, and the close read it, so the thesis
   cannot say three different things. */

export type PillarId = 'designed' | 'owned' | 'proven';

export type Pillar = {
  id: PillarId;
  label: string;
  line: string;
};

export const PILLARS: Pillar[] = [
  {
    id: 'designed',
    label: 'Designed',
    line: 'Every knob is a named axis with a validator and a documented value set.',
  },
  {
    id: 'owned',
    label: 'One owner',
    line: 'Every value has one owning registry. The sheet, the contracts, and the pages are outputs.',
  },
  {
    id: 'proven',
    label: 'Proven',
    line: 'The build parses the source and fails on drift: sync tests, contract gates, resolved claims.',
  },
];
