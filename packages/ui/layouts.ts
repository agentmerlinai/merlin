/* The L2 layout contract. It names the archetypes, their slots, the page
   columns they may occupy, and the rung where they stack. The components
   implement it; a compiler or a json-render catalog reads it. No layout owns a
   character measure: placement uses column spans, and an opt-in reading cap
   lives on the text part through the measure axis.

   `layer` is the overlap role of the rendered root; `slotLayers` names the role
   of a slot box. The role table (`@merlin/theme/layers`) owns paint order and
   the allowed intersections. A layout that renders a page box declares one; a
   container that only groups children inherits from its parent. A layout paints
   no perimeter; the frame owns the page edge (`composition.boundary`). */

export const LAYOUTS = Object.freeze({
  PageFrame: {
    slots: ['default'],
    slotLayers: { default: 'flow' },
    span: 'full',
    stackBelow: 'md',
    spacing: 'gap',
    role: 'The page container and page grid.',
  },
  DocumentFrame: {
    slots: ['aside', 'trail', 'main'],
    slotLayers: { aside: 'chrome', trail: 'flow', main: 'flow' },
    slotSpans: { aside: 'document-aside', main: 'document-main' },
    stackBelow: 'xxl',
    spacing: 'gap',
    role: 'The tree, trail, and content split.',
  },
  PageHeader: {
    slots: ['default', 'aside'],
    layer: 'flow',
    spacing: 'gap',
    clearance: 'frame',
    role: 'A hero or close that fills the band.',
  },
  Hero: {
    slots: ['copy', 'visual'],
    layer: 'flow',
    slotSpans: { copy: 'hero-copy', visual: 'hero-visual' },
    stackBelow: 'lg',
    spacing: 'gap',
    role: 'A landing opening: claim beside evidence.',
  },
  Section: {
    slots: ['header', 'default'],
    layer: 'flow',
    wide: true,
    spacing: 'gap',
    role: 'One band: header and body fill the band.',
  },
  Wide: {
    slots: ['default'],
    span: 'full',
    role: 'A child that fills the section slot.',
  },
  Stack: {
    slots: ['default'],
    spacing: 'collapse',
    role: 'One block-flow rhythm in a slot.',
  },
  Cluster: {
    slots: ['default'],
    spacing: 'gap',
    role: 'An inline group for badges and short actions inside a slot.',
  },
  Grid: {
    slots: ['default'],
    columns: [2, 3, 4],
    spacing: 'gap',
    role: 'A fluid content group in a slot.',
  },
  Bento: {
    slots: ['default'],
    layer: 'flow',
    grid: 'page',
    spacing: 'gap',
    role: 'An asymmetric content group in a section.',
  },
  BentoCell: {
    slots: ['default'],
    span: 'bento-quarter | bento-third | bento-half | bento-two-thirds | full',
    spacing: 'gap',
    role: 'One bento cell; the size prop names its share.',
  },
  Story: {
    slots: ['visual', 'steps'],
    layer: 'flow',
    slotSpans: { visual: 'story-visual', steps: 'story-steps' },
    stackBelow: 'md',
    spacing: 'gap',
    role: 'A sticky visual beside its steps.',
  },
  Split: {
    slots: ['default'],
    span: 'layout-half',
    stackBelow: 'md',
    spacing: 'gap',
    role: 'Two equal regions in a slot.',
  },
  Floating: {
    slots: ['default'],
    layer: 'floating',
    inset: '--float-inset',
    spacing: 'gap',
    role: 'A floating action pinned inside the viewport inset. It may cover flow, never chrome.',
  },
});

export const LAYOUT_KEYS = Object.freeze(Object.keys(LAYOUTS));
