/* Three doors into the same boundaries. A journey names route ids and nothing
   else: the label and the href come from the generated manifest, and the
   pipeline fails if a step names a page that does not exist or if a document
   appears in no journey. Each note names what the path proves. */

export type Journey = {
  id: string;
  label: string;
  note: string;
  steps: string[];
};

export const JOURNEYS: Journey[] = [
  {
    id: 'build',
    label: 'Build a surface',
    note: 'The thesis, the pipeline, then the embed seam.',
    steps: ['surface', 'surface-architecture', 'surface-integration'],
  },
  {
    id: 'safe',
    label: 'Change it safely',
    note: 'The design space, the edit boundary, then the proof.',
    steps: ['surface-customization', 'surface-safety', 'surface-milestone'],
  },
  {
    id: 'system',
    label: 'Read the system',
    note: 'The design system the compiler reads, the kit it lowers to, the diagram contract, and the engine that proves the docs.',
    steps: ['design-system', 'design-system-components', 'diagrams', 'engine'],
  },
  {
    id: 'operate',
    label: 'Run the build loop',
    note: 'The human-owned design phase, then the agent-run execution workflows.',
    steps: ['process', 'process-design', 'process-execution', 'process-gates', 'process-precommit-review', 'process-pr-review'],
  },
  {
    id: 'scale',
    label: 'Scale agent fleets',
    note: 'Claim the batch inference saving, from route choice to host RAM.',
    steps: ['batch'],
  },
];
