/* Token usage classes.
   The property picks the class: `color` reads an ink, `background` reads a
   surface or a fill, `border-*-color` reads a line. The classes are derived
   from the suffixes the semantic emitters write (`resolveSemanticLight` /
   `resolveSemanticDark`), so a new token family cannot ship unclassified: the
   drift gate fails on `unknown` instead of exempting the new name.

   A fill is the brand field a control paints behind `--on-<role>`. It is not
   an ink: as text it keeps its light-mode value in dark mode and drops below
   AA. That is why `--color-<role>` is absent from every ink rule. */

const CLASSES = [
  ['ink', /^--text-/],
  ['ink', /^--on-/],
  ['ink', /^--code-/],
  ['ink', /^--color-[a-z]+-fg$/],
  ['fill', /^--color-[a-z]+$/],
  ['surface', /^--surface-/],
  ['surface', /^--bg-/],
  ['surface', /^--color-[a-z]+-(?:subtle|container)$/],
  ['surface', /^--scrim$/],
  ['line', /^--border-/],
  ['line', /^--focus-ring$/],
  /* A tonal elevation resolves to a surface, so it is read before the shadow
     family it is named after. */
  ['surface', /^--elevation-.*-surface$/],
  ['shadow', /^--elevation-/],
  ['illustration', /^--brand-(?:outline|body|shadow|accent)$/],
];

export const TOKEN_CLASSES = ['ink', 'fill', 'surface', 'line', 'shadow', 'illustration', 'unknown'];

/** @returns the usage class of one engine token, or 'unknown'. */
export function tokenClass(name) {
  for (const [cls, pattern] of CLASSES) if (pattern.test(name)) return cls;
  return 'unknown';
}

/* Class → sorted token names. The published table is derived, never authored:
   one list answers "what may I paint text with?" for every consumer. */
export function tokenUsage(names) {
  const out = {};
  for (const name of names) {
    const cls = tokenClass(name);
    (out[cls] ??= []).push(name);
  }
  for (const list of Object.values(out)) list.sort();
  return out;
}
