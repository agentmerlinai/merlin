/* One authored list for the reference's six domains: the route generator, the
   index page, each domain page's rail, and the search index all read it. Leaf
   ids are gated against the rendered HTML, so a label cannot point at a block
   a body does not render. */

export type ReferenceSection = { id: string; label: string };

export type ReferenceDomain = {
  id: string;
  label: string;
  lead: string;
  href: string;
  sections: ReferenceSection[];
};

export const REFERENCE_BASE = '/design-system/reference/';

const SEEDS: Omit<ReferenceDomain, 'href'>[] = [
  {
    id: 'values',
    label: 'Values',
    lead: 'Every value the engine computes, in the shape the build writes.',
    sections: [
      { id: 'tokens', label: 'Three layers' },
      { id: 'colour', label: 'Colour roles' },
      { id: 'accessibility', label: 'Accessible by construction' },
      { id: 'palettes', label: 'Palettes' },
      { id: 'type', label: 'Type roles, space, and corners' },
      { id: 'kits', label: 'Icon kits' },
      { id: 'surfaces', label: 'Surfaces, elevation, and states' },
    ],
  },
  {
    id: 'rules',
    label: 'Rules',
    lead: 'The axes a pack may move, the order that decides a value, and the guards that stop a second source.',
    sections: [
      { id: 'axes', label: 'Axes' },
      { id: 'precedence', label: 'Precedence' },
      { id: 'design-rules', label: 'Design rules' },
      { id: 'runtime', label: 'Runtime' },
      { id: 'guards', label: 'Guards' },
    ],
  },
  {
    id: 'seams',
    label: 'Seams',
    lead: 'Every supported extension point, with the validation each one carries.',
    sections: [{ id: 'extension-points', label: 'Extension points' }],
  },
  {
    id: 'customize',
    label: 'Customize',
    lead: 'Move an axis, choose a rung, and retune one region. Each rung owns less than the one before.',
    sections: [
      { id: 'customize', label: 'Move an axis' },
      { id: 'overrides', label: 'Override ladder' },
      { id: 'recipes', label: 'Recipes' },
      { id: 'grid', label: 'Grid' },
      { id: 'motion', label: 'Motion' },
      { id: 'component-seams', label: 'Component seams' },
    ],
  },
  {
    id: 'agent',
    label: 'Agent',
    lead: 'The read order, the hard constraints, and the commands an agent runs.',
    sections: [
      { id: 'agent-workflow', label: 'Workflow' },
      { id: 'agent-guards', label: 'Guards' },
      { id: 'commands', label: 'Commands' },
    ],
  },
  {
    id: 'operating',
    label: 'Operating',
    lead: 'The known gaps and the order of proof.',
    sections: [
      { id: 'limits', label: 'Known gaps' },
      { id: 'workflow', label: 'Build and verify' },
    ],
  },
];

export const REFERENCE_DOMAINS: ReferenceDomain[] = SEEDS.map((domain) => ({
  ...domain,
  href: `${REFERENCE_BASE}${domain.id}/`,
}));
