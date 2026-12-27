/* eslint-disable @typescript-eslint/no-deprecated -- `link` is a prose-run key; the rule mistakes it for String.prototype.link. */
import type { NestedElement } from '@merlin/surface/source';
import { defineTopic, topicList } from '@merlin/docs/topic';
import { proseBlocks, section, stack, width } from './helpers.ts';

export type GroundingStation = {
  id: 'research' | 'web-grill' | 'spec-check' | 'workflow-runs' | 'pr-review';
  half: 'design' | 'execution';
  icon: 'file-text' | 'users-three' | 'wrench' | 'robot' | 'arrow-clockwise';
  stage: string;
  tool: string;
  value: string;
};

/* Icons match the split diagram steps above. */
export const GROUNDING_STATIONS: readonly GroundingStation[] = [
  {
    id: 'research',
    half: 'design',
    icon: 'file-text',
    stage: 'Design research',
    tool: 'code · history',
    value: 'The spec starts from code reality, not guesses',
  },
  {
    id: 'web-grill',
    half: 'design',
    icon: 'users-three',
    stage: 'Web grill',
    tool: 'cited sources',
    value: 'Claims carry sources a reviewer can check',
  },
  {
    id: 'spec-check',
    half: 'execution',
    icon: 'wrench',
    stage: 'Spec check',
    tool: 'vs latest main',
    value: 'Drift is caught before work starts; fixes stay minimal',
  },
  {
    id: 'workflow-runs',
    half: 'execution',
    icon: 'robot',
    stage: 'Workflow runs',
    tool: 'index beside the run',
    value: 'Every agent starts with task context, not a full-repo scan',
  },
  {
    id: 'pr-review',
    half: 'execution',
    icon: 'arrow-clockwise',
    stage: 'PR review',
    tool: 'diff · history',
    value: 'Findings cite the change; the loop converges with fewer false positives',
  },
];

export const PROCESS_SECTIONS = [
  { id: 'premise', label: 'The premise' },
  { id: 'split', label: 'The split' },
  { id: 'grounding', label: 'The grounding layer' },
  { id: 'impact', label: 'The impact' },
] as const;

const premise = (): NestedElement =>
  section(
    'premise',
    '01 · The premise',
    'An agent is a brute-force machine.',
    'Left alone, an agent tries a million paths and converges nowhere. The three inputs below are the guardrails that give its brute force somewhere to land.',
    [
      width('premise-wide', [
        stack('premise-stack', [
          {
            id: 'premise-diagram',
            type: 'Diagram',
            props: { id: 'process-premise' },
            children: [],
          },
          proseBlocks('premise-sources', [
            {
              kind: 'p',
              runs: [
                'An agent is a brute-force machine. Give it a problem and it generates candidate after candidate, tests each one, and keeps going — the way we hand hard math proofs, physics problems, and security holes to machines that can afford to try everything. Stamina is the whole point. The trouble is that stamina without direction just produces noise.',
              ],
            },
            {
              kind: 'p',
              runs: [
                'Convergence comes from guardrails. Each of the three inputs does one job, and a missing one leaves the machine spinning:',
              ],
            },
            {
              kind: 'ul',
              items: [
                [
                  'Code standard — the written quality bar. One ruler that defines what good looks like, so every attempt is measured against the same yardstick.',
                ],
                [
                  'Task scope — intent turned into a specification. The fence around the problem: what is in, what is out, and where the search is allowed to roam.',
                ],
                [
                  'Acceptance checks — criteria human and agent can both run. The finish line: a concrete signal that a candidate actually solves the problem.',
                ],
              ],
            },
            {
              kind: 'p',
              runs: [
                'Together they do not slow the machine down — they focus it. The agent still tries a million paths; the guardrails decide which of them count. What survives is quality code, and intent met.',
              ],
            },
          ]),
        ]),
      ]),
    ],
  );

const split = (): NestedElement =>
  section(
    'split',
    '02 · The split',
    'Two halves, one definition of done.',
    'In this example workload, the split protects the three ingredients: design owns intent and criteria, execution owns throughput and evidence.',
    [
      width('split-wide', [
        {
          id: 'split-diagram',
          type: 'Diagram',
          props: { id: 'process-split', inspectorAlign: 'bands' },
          children: [],
          slots: {
            inspector: [
              {
                id: 'split-design',
                type: 'Inspector',
                props: { variant: 'note' },
                children: [
                  {
                    id: 'split-design-copy',
                    type: 'Prose',
                    props: {
                      variant: 'note',
                      blocks: [
                        { kind: 'h3', text: 'Design owns the contract.' },
                        {
                          kind: 'p',
                          runs: [
                            'Humans write the intent; agents refine it against the code and best practices, then prepare the spec chain and quantitative checks. The code-and-history search index grounds the research in the current code and history, and the web grill in cited sources. The team reviews and agrees on the spec chain before execution.',
                          ],
                        },
                      ],
                    },
                    children: [],
                  },
                ],
              },
              {
                id: 'split-execution',
                type: 'Inspector',
                props: { variant: 'note' },
                children: [
                  {
                    id: 'split-execution-copy',
                    type: 'Prose',
                    props: {
                      variant: 'note',
                      blocks: [
                        { kind: 'h3', text: 'Execution owns the throughput.' },
                        {
                          kind: 'p',
                          runs: ['Workflows run the loop; humans check the spec against main and review the PR report.'],
                        },
                      ],
                    },
                    children: [],
                  },
                ],
              },
            ],
          },
        },
      ]),
    ],
  );

const grounding = (): NestedElement => ({
  id: 'grounding',
  type: 'Section',
  props: { id: 'grounding' },
  children: [
    width('grounding-wide', [
      stack('grounding-stack', [
        {
          id: 'grounding-illustration',
          type: 'Mount',
          props: { island: 'grounding-illustration' },
          children: [],
        },
        proseBlocks('grounding-close', [
          {
            kind: 'p',
            runs: [
              'Less searching. Better work. In this example workload, the search index is infrastructure, not a product claim: it supplies relevant code, history, diffs, and cited web sources beside each run, so agents work from evidence rather than a full-codebase scan or guesses.',
            ],
          },
          {
            kind: 'p',
            runs: [
              'Explore ',
              { link: { href: '/process/design/', text: 'design' } },
              ', ',
              { link: { href: '/process/execution/', text: 'execution' } },
              ', and ',
              { link: { href: '/process/pr-review/', text: 'PR review' } },
              '.',
            ],
          },
        ]),
      ]),
    ]),
  ],
  slots: {
    header: [
      {
        id: 'grounding-header',
        type: 'Header',
        props: {
          level: 2,
          eyebrow: '03 · The grounding layer',
          title: 'Wherever the process goes.',
          lead: 'One search index grounds every stage of this example workload: code, history, web, and docs, running beside the run — laptop, remote, or CI — each kept current with its agent’s view. ChunkHound is the index used here, as infrastructure.',
        },
        children: [],
      },
      {
        id: 'grounding-partner',
        type: 'Mount',
        props: { island: 'grounding-partner' },
        children: [],
      },
    ],
  },
});

const impact = (): NestedElement =>
  section(
    'impact',
    '04 · The impact',
    'Design and execution can belong to different people.',
    'Senior engineers design the work: architecture, boundaries, dependencies, and acceptance checks. The team agrees on the design before execution begins.',
    [
      {
        id: 'impact-copy',
        type: 'Prose',
        props: {
          blocks: [
            {
              kind: 'p',
              runs: [
                'Junior engineers can own execution. They take bounded micro specs through implementation, checks, and review with agents and workflows. Each spec carries the design decisions into a PR without the designer directing every step.',
              ],
            },
            {
              kind: 'p',
              runs: [
                'Architects tune the workflows and gates that govern this work. They set the quality bar and adjust model routing, review depth, and cache utilization to balance cost against the level of quality the team needs.',
              ],
            },
            {
              kind: 'p',
              runs: [
                'The split lets senior engineers focus on design while junior engineers deliver it. Independent specs can proceed in parallel when their dependencies allow; people remain responsible for design and review decisions.',
              ],
            },
          ],
        },
        children: [],
      },
    ],
  );

export const processTopics = topicList([
  defineTopic({
    id: 'process/premise',
    kind: 'doctrine',
    owner: 'process',
    status: 'stable',
    title: 'The premise',
    page: '/process/',
    source: 'apps/web/src/doctrine/process.ts',
    render: premise,
  }),
  defineTopic({
    id: 'process/split',
    kind: 'doctrine',
    owner: 'process',
    status: 'stable',
    title: 'The split',
    page: '/process/',
    source: 'apps/web/src/doctrine/process.ts',
    render: split,
  }),
  defineTopic({
    id: 'process/grounding',
    kind: 'doctrine',
    owner: 'process',
    status: 'stable',
    title: 'The grounding layer',
    page: '/process/',
    source: 'apps/web/src/doctrine/process.ts',
    render: grounding,
  }),
  defineTopic({
    id: 'process/impact',
    kind: 'doctrine',
    owner: 'process',
    status: 'stable',
    title: 'The impact',
    page: '/process/',
    source: 'apps/web/src/doctrine/process.ts',
    render: impact,
  }),
]);

