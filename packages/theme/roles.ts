/* Token usage classes.
   The property picks the class: `color` reads an ink, `background` reads a
   surface or a fill, `border-*-color` reads a line. The classes are derived
   from the suffixes the semantic emitters write (`resolveSemanticLight` /
   `resolveSemanticDark`), so a new token family cannot ship unclassified: the
   drift gate fails on `unknown` instead of exempting the new name.

   A fill is the brand field a control paints behind `--on-<role>`. It is not
   an ink: as text it keeps its light-mode value in dark mode and drops below
   AA. That is why `--color-<role>` is absent from every ink rule. */

export type TokenClass = 'ink' | 'fill' | 'surface' | 'line' | 'shadow' | 'illustration' | 'chart' | 'measure' | 'unknown';

const CLASSES: Array<[TokenClass, RegExp]> = [
  ['ink', /^--text-/],
  ['ink', /^--on-/],
  ['ink', /^--code-/],
  ['ink', /^--color-[a-z]+-fg$/],
  ['fill', /^--color-[a-z]+$/],
  ['surface', /^--surface-/],
  ['surface', /^--bg-/],
  ['surface', /^--color-[a-z]+-(?:subtle|container|quiet)$/],
  ['surface', /^--scrim$/],
  ['line', /^--border-/],
  ['line', /^--focus-ring$/],
  /* A tonal elevation resolves to a surface, so it is read before the shadow
     family it is named after. A cast is the same rung painted as a filter, so
     it stays in the shadow family: it is never an ink. */
  ['surface', /^--elevation-.*-surface$/],
  ['shadow', /^--elevation-/],
  ['illustration', /^--brand-(?:outline|body|shadow|emboss|accent)$/],
  ['illustration', /^--art-/],
  ['chart', /^--chart-/],
  ['measure', /^--measure-/],
];

export const TOKEN_CLASSES: readonly TokenClass[] = ['ink', 'fill', 'surface', 'line', 'shadow', 'illustration', 'chart', 'measure', 'unknown'];

export type TokenClassContract = {
  use: string;
  properties: string;
  floor: string;
};

export type TokenContract = {
  fillRule: string;
  artInkRule: string;
  classes: Record<TokenClass, TokenClassContract>;
};

/* One source of truth for what each token class may paint and which contrast
   floor it owes. The published contract, the reference legend, the ink rules,
   and the docs all read this table, so a class cannot mean two things. */
export const TOKEN_CONTRACT: TokenContract = {
  fillRule:
    '`--color-<role>` is a fill/field behind `--on-<role>`; it keeps its light value in dark mode and is NEVER text, icon, SVG fill/stroke, border, or standalone swatch. Use `--color-<role>-fg` (theme-adaptive ink) or `--brand-*`/`--art-*`.',
  artInkRule: 'A local `--art-ink` resolves to ink or illustration, never a fill.',
  classes: {
    ink: {
      use: 'text, icon, SVG fill/stroke, border, swatch',
      properties: 'color, fill, stroke, border-color, swatch background',
      floor: '4.5:1 text; 3:1 icons/marks',
    },
    fill: {
      use: 'field behind --on-<role>; never a mark; keeps light value in dark',
      properties: 'background, background-color',
      floor: 'never a mark; --on-<role> 4.5:1',
    },
    surface: {
      use: 'page/panel/container backdrop',
      properties: 'background, background-color',
      floor: 'backdrop only; ink 4.5:1, marks 3:1',
    },
    line: {
      use: 'border, edge, focus ring',
      properties: 'border-color, outline-color, stroke',
      floor: '3:1',
    },
    shadow: {
      use: 'depth cast; never an ink',
      properties: 'box-shadow, filter',
      floor: 'depth only',
    },
    illustration: {
      use: 'art ink, mark fill/stroke (--brand-*, --art-*)',
      properties: 'fill, stroke, color, background',
      floor: '3:1 against backdrop',
    },
    chart: {
      use: 'chart series, marks, separators, and chart structure',
      properties: 'fill, stroke, background, background-color',
      floor: '3:1 against chart surface; adjacent marks need a channel or separator',
    },
    measure: {
      use: 'reading length cap',
      properties: 'max-inline-size, inline-size',
      floor: 'not a paint',
    },
    unknown: {
      use: 'unclassified; drift fails',
      properties: 'none',
      floor: 'not allowed',
    },
  },
};

/** @returns the usage class of one engine token, or 'unknown'. */
export function tokenClass(name: string): TokenClass {
  for (const [cls, pattern] of CLASSES) if (pattern.test(name)) return cls;
  return 'unknown';
}

/* Class → sorted token names. The published table is derived, never authored:
   one list answers "what may I paint text with?" for every consumer. */
export function tokenUsage(names: Iterable<string>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const name of names) {
    const cls = tokenClass(name);
    (out[cls] ??= []).push(name);
  }
  for (const list of Object.values(out)) list.sort();
  return out;
}
