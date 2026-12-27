import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import type { NestedElement } from '@merlin/surface/source';
import { defineTopic, topicList } from '@merlin/docs/topic';
import { REPORT_GATE_FIELDS, SPEC_GATE_FIELDS, sheet, sheetGrid } from '../pages/process/sheets.ts';
import { prose, section, width } from './helpers.ts';

export const EXECUTION_SECTIONS = [
  { id: 'loop', label: 'The loop' },
  { id: 'gates', label: 'The gates' },
] as const;

const STEPS: SurfaceComponentProps['NumberedList']['items'] = [
  'Pick a micro spec to turn into a PR.',
  'Check the agreed micro spec against the latest main with the code-search index (ChunkHound, used here as infrastructure) and git history. Unlike the design grill, this grill corrects code drift, not the design. Repeat until stable; make only minimal corrections, keep the length the same, and leave the rest untouched. At this HITL checkpoint, a human confirms the spec matches the live tree.',
  'Create a worktree for the new PR. Set up the code-search index (ChunkHound) and the other project-level MCP servers.',
  'Ground the agent in the spec and indexed code through the search index, and let it one-shot the implementation. Do not look at it or run it.',
  'Launch the precommit-review workflow. Its gates research architecture, conventions, coverage, and history through the search index while they review the one-shotted code — up to 48 hours.',
  'Commit and open the PR. The PR carries stats about the worktree: costs, token usage, and more.',
  'Review the PR with the pr-review workflow. Reviewers use the index\'s git-history and diff research over the reviewed revision — up to an hour for a large PR.',
  'Inspect the produced report: does it make sense, and does it avoid out-of-scope fixes? This is the PR-review HITL checkpoint.',
  'Repeat from step 4, fixing the PR — only now the input is the review findings instead of the spec. This usually takes 2–7 rounds.',
  'Update the PR\'s cost stats and merge.',
];

const loop = (): NestedElement =>
  section(
    'loop',
    '01 · The loop',
    'One spec, one PR, 2–7 rounds.',
    'In this example workload, the report is the only input to the next round. The loop re-enters at the one-shot, never at the spec.',
    [
      width('loop-wide', [
        {
          id: 'loop-diagram',
          type: 'Diagram',
          props: { id: 'process-loop' },
          children: [],
        },
      ]),
      {
        id: 'loop-steps',
        type: 'NumberedList',
        props: { label: 'The execution loop', items: STEPS },
        children: [],
      },
    ],
  );

const gates = (): NestedElement =>
  section(
    'gates',
    '02 · The gates',
    'Two places a human decides.',
    'The spec grill tests the spec against main; the report review tests the report against the PR scope.',
    [
      sheetGrid('gates-sheets', [
        sheet('execution-spec-gate', 'Spec grill', { label: 'first gate' }, 'Spec grill — must answer', SPEC_GATE_FIELDS),
        sheet('execution-report-gate', 'Report review', { label: 'each round' }, 'Report review — must answer', REPORT_GATE_FIELDS),
      ]),
      prose('gates-prose', [
        'A living codebase changes between spec time and execution. The spec grill keeps the spec honest without letting it inflate; the two gates keep a human in the loop exactly where judgment is required. The search index grounds both gates: the spec check in current code and history, the report review in the reviewed diff and history.',
      ]),
    ],
  );

export const executionTopics = topicList([
  defineTopic({
    id: 'process/execution/loop',
    kind: 'procedure',
    owner: 'process',
    status: 'review',
    title: 'The execution loop',
    page: '/process/execution/',
    source: 'apps/web/src/doctrine/execution.ts',
    dependsOn: [{ kind: 'fact', id: 'workflows.prReview.steps' }],
    claims: [
      {
        id: 'rounds',
        text: 'A PR usually takes 2–7 rounds from the one-shot implementation to merge.',
        review: true,
      },
    ],
    render: loop,
  }),
  defineTopic({
    id: 'process/execution/gates',
    kind: 'procedure',
    owner: 'process',
    status: 'stable',
    title: 'The human gates',
    page: '/process/execution/',
    source: 'apps/web/src/doctrine/execution.ts',
    render: gates,
  }),
]);
