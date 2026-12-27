import { Illustration, compileIllustration, type IllustrationSpec } from '@merlin/ui';

const SAMPLE: IllustrationSpec = {
  id: 'showcase-illustration',
  layout: 'focus',
  alt: 'A classifier gate routes work to a focal review group, a check gate, and a fast model; code anchors the base rail.',
  caption: 'One expressive scene: a focal hero, supporting cast, figure-anchored washes, and gestural paths over one base rail.',
  figures: [
    { id: 'classifier', figure: 'artifact', title: 'Classifier', meta: 'gate select', icon: 'shield-check', tone: 'contrast' },
    {
      id: 'review',
      figure: 'hero',
      title: 'Review group',
      meta: '6 models rotated across reviewers',
      icon: 'users-three',
      badge: 'Deep judgment',
      tone: 'primary',
    },
    { id: 'gate', figure: 'accent', title: 'Schema · sources · false positives dropped', icon: 'check-circle', tone: 'contrast' },
    { id: 'fast', figure: 'support', title: 'Fast model', meta: 'every other turn', icon: 'robot', badge: 'Fast', tone: 'accent' },
    { id: 'code', figure: 'artifact', title: 'Control plane · code', meta: 'No model · owns ledger and state', icon: 'notebook', tone: 'tertiary' },
  ],
  links: [
    { from: 'classifier', to: 'review', kind: 'wave', tone: 'accent' },
    { from: 'review', to: 'gate', label: 'Typed finding cards', kind: 'path', tone: 'ink' },
    { from: 'gate', to: 'fast', label: 'Compact validated record', detail: 'Only typed results cross.', kind: 'wave', tone: 'primary' },
  ],
};

const FLOW: IllustrationSpec = {
  id: 'showcase-illustration-flow',
  layout: 'flow',
  alt: 'A classifier artifact links to a hero review group, an accent gate, and a fast support figure.',
  figures: [
    { id: 'classifier', figure: 'artifact', title: 'Classifier', meta: 'gate select', icon: 'shield-check', tone: 'contrast' },
    { id: 'review', figure: 'hero', title: 'Review group', meta: 'five rotated reviewers', icon: 'users-three', badge: 'Deep judgment', tone: 'primary' },
    { id: 'gate', figure: 'accent', title: 'Check gate', icon: 'check-circle', tone: 'contrast' },
    { id: 'fast', figure: 'support', title: 'Fast model', meta: 'default turn', icon: 'robot', badge: 'Fast', tone: 'accent' },
  ],
  links: [
    { from: 'classifier', to: 'review', kind: 'wave', tone: 'accent' },
    { from: 'review', to: 'gate', label: 'Typed findings', kind: 'path', tone: 'ink' },
    { from: 'gate', to: 'fast', label: 'Validated record', kind: 'wave', tone: 'primary' },
  ],
};

const ORBIT: IllustrationSpec = {
  id: 'showcase-illustration-orbit',
  layout: 'orbit',
  alt: 'A classifier artifact, hero review group, support fast model, and artifact record share one orbit track.',
  figures: [
    { id: 'classifier', figure: 'artifact', title: 'Classifier', icon: 'shield-check', tone: 'contrast' },
    { id: 'review', figure: 'hero', title: 'Review', meta: 'gate sweep only', icon: 'users-three', badge: 'Deep judgment', tone: 'primary' },
    { id: 'fast', figure: 'support', title: 'Mercury', meta: 'fast default', icon: 'robot', tone: 'accent' },
    { id: 'record', figure: 'artifact', title: 'Typed record', meta: 'ledger and tests', icon: 'database', tone: 'tertiary' },
  ],
  links: [
    { from: 'classifier', to: 'review', kind: 'wave', tone: 'accent' },
    { from: 'review', to: 'fast', label: 'Validated record', kind: 'path', tone: 'ink' },
    { from: 'fast', to: 'record', label: 'No model', kind: 'wave', tone: 'primary' },
  ],
};

const LAYERED: IllustrationSpec = {
  id: 'showcase-illustration-layered',
  layout: 'layered',
  alt: 'A long-copy layered scene keeps the hero, support, and artifact in their lanes.',
  figures: [
    { id: 'classifier', figure: 'artifact', title: 'Decision classifier with long copy', meta: 'Gate select · uncertain → every gate; wraps cleanly', icon: 'shield-check', tone: 'contrast' },
    { id: 'review', figure: 'hero', title: 'Review group', meta: 'Six models rotated across reviewers on every gate and pass', icon: 'users-three', badge: 'Deep judgment', tone: 'primary' },
    { id: 'fast', figure: 'support', title: 'Mercury 3 · default', meta: 'every other agent turn', icon: 'robot', badge: 'Fast execution', tone: 'accent' },
    { id: 'code', figure: 'artifact', title: 'Control plane · code', meta: 'No model · ledger · claims · measurements · decisions · tests', icon: 'notebook', tone: 'tertiary' },
  ],
  links: [
    { from: 'classifier', to: 'review', kind: 'wave', tone: 'accent' },
    { from: 'review', to: 'fast', label: 'Compact validated record', detail: 'Only typed results cross.', kind: 'path', tone: 'ink' },
    { from: 'fast', to: 'code', label: 'Ledger owns state', kind: 'wave', tone: 'primary' },
  ],
};


const STORY: IllustrationSpec = {
  id: 'showcase-illustration-story',
  layout: 'story',
  alt: 'An agent prepares a factory page while a retired manual hand-off is bypassed.',
  caption: 'A story scene uses a retired hand-off, a factory page hero, checks, and a bypass link over the retired figure.',
  figures: [
    { id: 'agent', figure: 'support', title: 'Agent', meta: 'writes the page', icon: 'robot', tone: 'accent' },
    {
      id: 'handoff',
      figure: 'draft',
      title: 'Manual hand-off',
      meta: 'a copy-paste review',
      badge: '2025 · retired',
      icon: 'frame-corners',
      state: 'retired',
      tone: 'contrast',
    },
    {
      id: 'live',
      figure: 'page',
      title: 'Ship the factory page.',
      meta: 'Typed surface, real data.',
      badge: '2027 · live',
      icon: 'check-circle',
      action: 'Open the factory',
      checks: ['Built from the token sheet', 'Catalog and tokens enforced', 'Review gates pass'],
      tone: 'primary',
    },
  ],
  links: [
    { from: 'agent', to: 'handoff', kind: 'wave', tone: 'ink', state: 'retired' },
    { from: 'handoff', to: 'live', kind: 'path', tone: 'ink', state: 'retired' },
    { from: 'agent', to: 'live', kind: 'bypass', tone: 'accent', label: 'writes the page', detail: 'typed source · proven by the build' },
  ],
};

const TIMELINE: IllustrationSpec = {
  id: 'showcase-illustration-timeline',
  layout: 'timeline',
  alt: 'A timeline moves from a classifier milestone through the current review hero to the next fast model and an open horizon.',
  caption: 'A timeline scene attaches epochs, milestones, a threshold, and a horizon to one deterministic axis.',
  figures: [
    { id: 'classifier', figure: 'artifact', title: 'Classifier', meta: 'gate select', icon: 'shield-check', tone: 'contrast' },
    { id: 'review', figure: 'hero', title: 'Review group', meta: 'today', icon: 'users-three', badge: 'Current', tone: 'primary' },
    { id: 'fast', figure: 'support', title: 'Fast model', meta: 'next turn', icon: 'robot', badge: 'Next', state: 'next', tone: 'accent' },
  ],
  marks: [
    { id: 'era-built', kind: 'epoch', from: 'classifier', to: 'review', label: 'Built' },
    { id: 'milestone-classifier', kind: 'milestone', figure: 'classifier', label: '2025' },
    { id: 'milestone-review', kind: 'milestone', figure: 'review', label: 'Today' },
    { id: 'cutover', kind: 'threshold', before: 'review', after: 'fast', label: 'Next' },
    { id: 'horizon', kind: 'horizon', after: 'fast', label: 'What’s next', detail: 'Still open' },
  ],
};

export const illustrationShowcase = {
  id: 'illustration',
  title: 'Illustration',
  description:
    'One expressive scene built from illustration figures, layered washes, and gestural links over shared lower primitives. It owns its paint and composition; it borrows no diagram tiles, roles, or key.',
  render: () => (
    <div className="ds-illustration-variants">
      <Illustration drawing={compileIllustration(SAMPLE)} />
      <Illustration drawing={compileIllustration(FLOW)} />
      <Illustration drawing={compileIllustration(ORBIT)} />
      <Illustration drawing={compileIllustration(LAYERED)} />
      <Illustration drawing={compileIllustration(STORY)} />
      <Illustration drawing={compileIllustration(TIMELINE)} />
    </div>
  ),
};
