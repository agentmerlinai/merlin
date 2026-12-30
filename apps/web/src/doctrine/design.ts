import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import type { NestedElement } from '@merlin/surface/source';
import { defineTopic, topicList } from '@merlin/docs/topic';
import { MILESTONE_FIELDS, MICRO_FIELDS, sheet, sheetGrid } from '../pages/process/sheets.ts';
import { proseBlocks, section, width } from './helpers.ts';
import { timeRun } from '../surfaces/inline';

export const DESIGN_SECTIONS = [
  { id: 'chain', label: 'The chain' },
  { id: 'sheets', label: 'The sheets' },
] as const;

const STEPS: SurfaceComponentProps['NumberedList']['items'] = [
  'A human writes the intent of the desired change — behavioral change, architecture change, refactor, and so on — with the outcome they want and the motivation behind it.',
  'The agent refines the intent against the current code, project history, and industry best practices through the code-and-history search index (ChunkHound, used here as infrastructure), and writes the high-level spec: the behavioral change, the architectural change, the motivation behind the scope, and acceptance criteria written as tests. If a criterion needs a judgment call, it is not quantitative yet.',
  'The agent grills the spec as a standalone design and uses the web-research index (ChunkHound, used here as infrastructure) to test claims against cited sources: name every gap, contradiction, and untestable claim; repair them; repeat until a hard pass finds nothing. Keep it under 2–3k tokens. This grill may reshape the spec; it is separate from the later execution grill against the live tree.',
  'The agent splits it into milestones. Each milestone is a self-contained unit of coherence, never an artificial cut. The milestone spec states every field it must carry, including what it defers and what it depends on.',
  'The agent splits each milestone into micro specs: one spec, one PR. Each spec states what it adds, removes, and defers, what it depends on, and how it will be tested. Estimate the diff before writing it: under 1k LOC, preferably under 500 — code and tests counted, moved files counted as moves, not edits.',
  'Present the chain to the team: the big picture, each milestone, then the PRs inside it. Humans review, resolve gaps, and approve the chain at this design checkpoint. Execution cannot start before approval.',
];

const chain = (): NestedElement =>
  section(
    'chain',
    '01 · The chain',
    'From one intent to a testable chain.',
    'A human writes the intent in step 1. An agent refines and splits it in steps 2–5. In step 6, humans review and approve it before execution.',
    [
      width('chain-wide', [
        {
          id: 'chain-diagram',
          type: 'Diagram',
          props: { id: 'process-chain' },
          children: [],
        },
      ]),
      {
        id: 'chain-steps',
        type: 'NumberedList',
        props: { label: 'The design steps', items: STEPS, mark: STEPS.length },
        children: [],
      },
    ],
  );

const sheets = (): NestedElement =>
  section(
    'sheets',
    '02 · The sheets',
    'Two artifacts, one unit each.',
    'Each artifact lists its required fields, in reading order. The last row is the gate it must pass.',
    [
      sheetGrid('sheets-list', [
        sheet('design-milestone', 'Milestone spec', { label: 'coherent unit' }, 'Milestone spec — must state', MILESTONE_FIELDS),
        sheet('design-micro', 'Micro spec', { label: 'one PR' }, 'Micro spec — must state', MICRO_FIELDS),
      ]),
      {
        id: 'sheets-handoff',
        type: 'NumberedList',
        props: {
          label: 'From preparation to approval',
          items: [
            'Human intent: a human states the desired change and its motivation.',
            'Agent preparation: refine the intent against code and best practices, grill it with cited web sources, then prepare milestone and micro specs.',
            'Human checkpoint: present the chain, resolve gaps, and approve it before execution.',
          ],
        },
        children: [],
      },
      proseBlocks('sheets-close', [
        {
          kind: 'quote',
          runs: [
            'Quantitative means runnable. ',
            { code: 'the typecheck exits 0' },
            ', ',
            { code: 'zero contrast pairs below 4.5:1' },
            ', ',
            'p95 under ', timeRun(0.2, { unit: 'ms', digits: 0 }),
            ' — each one is a check, not an opinion.',
          ],
        },
      ]),
    ],
  );

export const designTopics = topicList([
  defineTopic({
    id: 'process/design/chain',
    kind: 'procedure',
    owner: 'process',
    status: 'stable',
    title: 'The design chain',
    page: '/process/design/',
    source: 'apps/web/src/doctrine/design.ts',
    render: chain,
  }),
  defineTopic({
    id: 'process/design/sheets',
    kind: 'procedure',
    owner: 'process',
    status: 'stable',
    title: 'The design sheets',
    page: '/process/design/',
    source: 'apps/web/src/doctrine/design.ts',
    render: sheets,
  }),
]);
