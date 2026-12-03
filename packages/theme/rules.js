/* Design rules that bind more than one file. This module is the only home for
   a rule's statement and its bound. Three consumers read it: the generated
   `design-system.json` `rules` block, the reference page, and the page tests.
   Every other file names a rule id and never restates it. */

/* The property picks the role; the role picks the token family; only the step
   remains a choice. That keeps `gap` from borrowing an inset by accident. */
export const DESIGN_RULES = {
  'spacing.roles': {
    statement:
      'The property picks the role. Padding is inset. A gap between siblings on one line is inline. A gap between stacked blocks is stack.',
    roles: [
      { role: 'inset', property: 'padding', tokens: '--space-inset-*' },
      { role: 'inline', property: 'gap on one line', tokens: '--space-inline-*' },
      { role: 'stack', property: 'gap between blocks', tokens: '--space-stack-*' },
    ],
  },
  'spacing.proximity': {
    statement:
      'A gap between two roles clears the floor multiple of the tighter inset. If no step clears it, the roles take separate lines.',
    floor: 2,
    bound: 'At least 2× the tighter inset.',
  },
  /* The proximity rule grades gaps by CSS property, so it cannot see the
     distance between a control and the panel it opens. This rule names that
     relation: the control belongs to the panel, never to a column. */
  'disclosure.anchor': {
    statement:
      'A disclosure control belongs to the panel it opens. It sits at the panel\'s first line, on the panel\'s left edge, and the panel follows it immediately. A control in a distant cell is not a disclosure.',
    bound: 'Same left edge; one line between the control and the panel.',
  },
  /* Motion is data, but data alone never demanded use: the kit shipped an
     instant disclosure and the page copied it. This rule makes the reveal part
     of the contract. A native disclosure keeps the platform's own toggle. */
  'motion.reveal': {
    statement:
      'A scripted reveal transitions with the motion axis and stops under reduced motion. A display flip with no transition is a motion bug. A native disclosure keeps the platform\'s toggle.',
    bound: '--motion-fast or --motion-base, --ease-standard or --ease-entrance; reduced motion snaps.',
  },
  /* A pose is not a motion. Two poses can each be right while the trip between
     them paints some properties instantly: the reader sees a line, a fill, or
     an ink land before the thing it describes. The bound makes the gap
     mechanical: name the property in the resting rule's transition, or
     declare it instant in the motion axis. */
  'motion.delta': {
    statement:
      'A state change paints one delta on one timeline. A state selector changes what its resting rule transitions, and nothing else. A property that changes without a transition is a snap the reader sees.',
    bound:
      'Every property a state rule changes sits in its resting rule\'s transition list, or in `motion.instant`. `all` is not a transition list.',
  },
  /* The ink rule binds the engine, the kit, and every page: the class table
     and the one gate both read it. It is stated here because a new sheet and a
     new component must answer the same question. */
  'color.ink-roles': {
    statement:
      'Text ink comes from an ink role. `color` and `--_color` resolve to `--text-*`, `--on-*`, `--code-*`, or `--color-<role>-fg`. A fill fills, a surface backs, a line draws; none of them is an ink.',
    bound:
      'Every shipped sheet: a `color` or `--_color` declaration resolves to an ink class. A non-ink engine token fails, except a named carve-out with a reason (a knockout glyph, an art carrier).',
  },
  /* The collapse is a box that must reach zero. Padding sits outside the content
     box, so a clipped zero-height track still keeps its padding as a gap; the
     inset belongs to the child inside the track. */
  'spacing.collapse': {
    statement:
      'A box a track clips owns no block inset. The track collapses to zero; the inset belongs to the child inside it.',
    bound: 'No block padding, border, or margin on the clipping box; its closed outer size is zero.',
  },
};
