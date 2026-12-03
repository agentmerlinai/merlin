/* Three doors into the same two documents. A journey names route ids and
   nothing else: the label and the href come from the generated manifest, and
   the pipeline fails if a step names a page that does not exist or if a
   document appears in no journey. Each note names what the path proves. */
export const JOURNEYS = [
  {
    id: 'evaluate',
    label: 'Evaluate the model',
    note: 'Decide the contract, then track each milestone’s proof.',
    steps: ['architecture', 'architecture-roadmap'],
  },
  {
    id: 'build',
    label: 'Build a surface',
    note: 'The thesis, then the components the build generates.',
    steps: ['design-system', 'design-system-components'],
  },
  {
    id: 'agent',
    label: 'Run an agent',
    note: 'The read order, the constraints, and the gates.',
    steps: ['design-system-reference-agent', 'design-system-reference-operating'],
  },
];
