/* Layout axes. Media queries cannot read custom properties, so breakpoints are
   shared raw values with a declared home; containers and gutters are tokens.
   The grid is a contract, not a second stylesheet: `layoutCss` emits it from
   the same resolved values the page reads.

   `responsive` changes the column count or the gutter at a named breakpoint.
   It is the only way to express a window-size-class ladder (4 → 8 → 12
   columns), and it stays inside the one grid utility: each rung is a media
   query that redefines `--grid-columns`. */

import { assertBlock, assertResetKeys, splitResets } from './merge.js';

export const DEFAULT_LAYOUT = Object.freeze({
  maxWidth: '1180px',
  gutter: '48px',
  gutterCompact: '32px',
  columns: 12,
  breakpoints: Object.freeze({
    sm: '560px',
    md: '720px',
    lg: '860px',
    xl: '980px',
  }),
  /* The rung where a grid becomes one column. A key, never a length: the
     query must read the same breakpoint table the page names. */
  stackBelow: 'md',
  gridGap: 'var(--space-gap-md)',
  responsive: Object.freeze({}),
});

export const LAYOUT_KEYS = [
  'maxWidth', 'gutter', 'gutterCompact', 'columns', 'breakpoints', 'stackBelow',
  'gridGap', 'responsive',
];

const BREAKPOINT_KEY = /^[a-z][a-z0-9-]*$/;
export const BREAKPOINT_LENGTH = '^(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)(?:px|em|rem)$';
const breakpointLength = new RegExp(BREAKPOINT_LENGTH);
const UNSAFE = /[;{}<>]|url\s*\(/i;

function assertLength(key, value) {
  if (typeof value !== 'string' || value.trim() === '' || value.trim() !== value || UNSAFE.test(value)) {
    throw new Error(`layout.${key}: not a CSS length`);
  }
}

function assertColumns(key, value) {
  if (!Number.isInteger(value) || value <= 0) throw new Error(`layout.${key} must be a positive integer`);
}

/* Packs and callers declare layout in code, so an unknown key or a hostile
   value fails at build time instead of leaking into a custom property name. A
   null leaf is the reset marker (`merge.js`): it clears one rung or one field
   back to the floor, and the key must still be one layout knows. */
export function resolveLayout(overrides = {}) {
  assertBlock('layout', overrides);
  const stated = splitResets(overrides);
  assertResetKeys('layout', 'key', LAYOUT_KEYS, stated.reset);
  const declared = stated.concrete;
  if (declared.columns !== undefined) assertColumns('columns', declared.columns);
  for (const key of ['maxWidth', 'gutter', 'gutterCompact', 'gridGap']) {
    if (declared[key] !== undefined) assertLength(key, declared[key]);
  }
  const named = splitResets(declared.breakpoints);
  assertResetKeys('layout.breakpoints', 'key', (key) => BREAKPOINT_KEY.test(key), named.reset);
  const breakpoints = { ...DEFAULT_LAYOUT.breakpoints, ...named.concrete };
  for (const [key, value] of Object.entries(breakpoints)) {
    if (!BREAKPOINT_KEY.test(key)) throw new Error(`layout.breakpoints: invalid key "${key}"`);
    if (typeof value !== 'string' || !breakpointLength.test(value)) {
      throw new Error(`layout.breakpoints.${key}: expected a non-negative px, em, or rem length`);
    }
  }
  const ladders = splitResets(declared.responsive);
  assertResetKeys('layout.responsive', 'key', (key) => BREAKPOINT_KEY.test(key), ladders.reset);
  const responsive = {};
  for (const [key, rung] of Object.entries(ladders.concrete)) {
    assertBlock(`layout.responsive.${key}`, rung);
    if (!Object.hasOwn(breakpoints, key)) throw new Error(`layout.responsive: unknown breakpoint "${key}"`);
    const fields = splitResets(rung);
    assertResetKeys(`layout.responsive.${key}`, 'field', ['columns', 'gutter'], fields.reset);
    responsive[key] = fields.concrete;
    if (fields.concrete.columns !== undefined) assertColumns(`responsive.${key}.columns`, fields.concrete.columns);
    if (fields.concrete.gutter !== undefined) assertLength(`responsive.${key}.gutter`, fields.concrete.gutter);
  }
  const layout = { ...DEFAULT_LAYOUT, ...declared, breakpoints, responsive };
  if (!Object.hasOwn(breakpoints, layout.stackBelow)) {
    throw new Error(`layout.stackBelow: unknown breakpoint "${layout.stackBelow}"`);
  }
  return layout;
}

export function layoutVars(layout) {
  const vars = {
    '--layout-max': layout.maxWidth,
    '--layout-gutter': layout.gutter,
    '--layout-gutter-compact': layout.gutterCompact,
    '--grid-columns': String(layout.columns),
    '--grid-gap': layout.gridGap,
  };
  for (const [key, value] of Object.entries(layout.breakpoints)) {
    vars[`--breakpoint-${key}`] = value;
  }
  return vars;
}

/* Media-query em and rem use the initial font size, not the document root. */
function breakpointPixels(length) {
  return parseFloat(length) * (length.endsWith('px') ? 1 : 16);
}

function ascending(layout) {
  return Object.entries(layout.breakpoints).sort((a, b) => breakpointPixels(a[1]) - breakpointPixels(b[1]));
}

export function maxColumns(layout) {
  return Math.max(layout.columns, ...Object.values(layout.responsive).map((rung) => rung.columns ?? 0));
}

function responsiveBlocks(layout, root) {
  return ascending(layout)
    .filter(([key]) => layout.responsive[key])
    .map(([key, length]) => {
      const rung = layout.responsive[key];
      const rules = [];
      if (rung.columns !== undefined) rules.push(`    --grid-columns: ${rung.columns};`);
      if (rung.gutter !== undefined) rules.push(`    --layout-gutter: ${rung.gutter};`);
      return `  @media (min-width: ${length}) {\n  ${root} {\n${rules.join('\n')}\n  }\n  }`;
    });
}

/* The page container and the grid have one owner. Both emit into
   `tokens.components`, so a page rule still wins by being unlayered, and the
   generated sheet never outranks a component. */
export function layoutCss(layout = resolveLayout(), live = false) {
  const root = live ? ':root[data-merlin-layout]' : ':root:not([data-merlin-layout])';
  const spans = Array.from(
    { length: maxColumns(layout) },
    (_, index) => `  ${root} .grid-span-${index + 1} { grid-column: span ${index + 1}; }`,
  ).join('\n');
  const compactAt = layout.breakpoints.md;
  const stackAt = layout.breakpoints[layout.stackBelow];
  return `/* Generated by @merlin/docs-model — do not edit manually */

@layer tokens.components {
  ${root} {
    --grid-columns: ${layout.columns};
    --layout-gutter: ${layout.gutter};
  }
  ${root} .wrap {
    width: min(var(--layout-max), calc(100% - var(--layout-gutter)));
    margin-inline: auto;
  }

  /* A column count is data: the span classes grow with it. Explicit spans
     follow the base rule, so one class names the width a child takes. */
  ${root} .grid {
    display: grid;
    grid-template-columns: repeat(var(--grid-columns), minmax(0, 1fr));
    gap: var(--grid-gap);
  }
  ${root} .grid > * { grid-column: span 1; }
${spans}

${responsiveBlocks(layout, root).join('\n\n')}

  /* One rung: below it every child spans the row. A page that needs a
     different split sets its own grid-column. */
  @media (max-width: ${stackAt}) {
    ${root} .grid > * { grid-column: 1 / -1; }
  }

  @media (max-width: ${compactAt}) {
    ${root} .wrap { width: min(100% - var(--layout-gutter-compact), var(--layout-max)); }
  }
}
`;
}
