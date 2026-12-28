/* Layout axes. Media queries cannot read custom properties, so breakpoints are
   shared raw values with a declared home; containers and gutters are tokens.
   The grid is a contract, not a second stylesheet: `layoutCss` emits it from
   the same resolved values the page reads.

   `responsive` changes the column count or the gutter at a named breakpoint.
   It is the only way to express a window-size-class ladder (4 → 8 → 12
   columns), and it stays inside the one grid utility: each rung is a media
   query that redefines `--grid-columns`.

   Structural placement only: a span says where a box sits. Reading length
   lives in the `measure` axis on the text part. */

import { assertBlock, assertResetKeys, splitResets, type Resets } from './merge.ts';

export type LayoutRung = { columns?: number; gutter?: string };

export type LayoutConfig = {
  maxWidth?: string;
  gutter?: string;
  gutterCompact?: string;
  columns?: number;
  breakpoints?: Record<string, string>;
  stackBelow?: string;
  gridGap?: string;
  responsive?: Record<string, LayoutRung>;
};

export type ResolvedLayout = {
  maxWidth: string;
  gutter: string;
  gutterCompact: string;
  columns: number;
  breakpoints: Record<string, string>;
  stackBelow: string;
  gridGap: string;
  responsive: Record<string, LayoutRung>;
};

/* Semantic layout roles. Shares are relative to the 12-column reference grid;
   `roleSpans` resolves them to integer column spans for the active theme and
   rung. Paired roles are allocated together so their sum always fills the
   row. */
const REFERENCE_COLUMNS = 12;
export const LAYOUT_ROLES: Readonly<Record<string, number>> = Object.freeze({
  'document-aside': 2,
  'document-main': 10,
  'hero-copy': 7,
  'hero-visual': 5,
  'story-visual': 7,
  'story-steps': 5,
  'bento-quarter': 3,
  'bento-third': 4,
  'bento-half': 6,
  'bento-two-thirds': 8,
  'layout-half': 6,
  'bench-controls': 5,
  'bench-specimen': 7,
  'bench-controls-compact': 4,
  'bench-specimen-wide': 8,
});
const ROLE_GROUPS: readonly (readonly string[])[] = [
  ['document-aside', 'document-main'],
  ['hero-copy', 'hero-visual'],
  ['story-visual', 'story-steps'],
  ['bench-controls', 'bench-specimen'],
  ['bench-controls-compact', 'bench-specimen-wide'],
];
export const LAYOUT_ROLE_KEYS: readonly string[] = Object.freeze(Object.keys(LAYOUT_ROLES));

export const DEFAULT_LAYOUT: Readonly<ResolvedLayout> = Object.freeze({
  maxWidth: '1400px',
  gutter: '48px',
  gutterCompact: '32px',
  /* Mobile-first: 4 columns on a phone, 8 at md, 12 at lg. Themes may override
     the ladder; this floor keeps the zero-config theme responsive. */
  columns: 4,
  breakpoints: Object.freeze({
    sm: '560px',
    md: '720px',
    lg: '860px',
    xl: '980px',
    'xxl': '1024px',
  }),
  /* The rung where a grid becomes one column. A key, never a length: the
     query must read the same breakpoint table the page names. */
  stackBelow: 'md',
  gridGap: 'var(--space-gap-lg)',
  responsive: Object.freeze({
    md: Object.freeze({ columns: 8 }),
    lg: Object.freeze({ columns: 12 }),
  }),
});

/* A diagram inspector rail is a reading pane. 15.5em equals at least 30ch in
   the note voice on the body scale, so the rail always clears the 30ch floor
   and the 3-up pair cap reads directly in body em. */
export const RAIL_MIN_EM = 15.5;
export const RAIL_MIN = `${RAIL_MIN_EM}em`;

export const LAYOUT_KEYS: string[] = [
  'maxWidth', 'gutter', 'gutterCompact', 'columns', 'breakpoints', 'stackBelow',
  'gridGap', 'responsive',
];

const BREAKPOINT_KEY = /^[a-z][a-z0-9-]*$/;
export const BREAKPOINT_LENGTH = '^(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)(?:px|em|rem)$';
const breakpointLength = new RegExp(BREAKPOINT_LENGTH);
const UNSAFE = /[;{}<>]|url\s*\(/i;

function assertLength(key: string, value: unknown): void {
  if (typeof value !== 'string' || value.trim() === '' || value.trim() !== value || UNSAFE.test(value)) {
    throw new Error(`layout.${key}: not a CSS length`);
  }
}

function assertColumns(key: string, value: unknown): void {
  if (!Number.isInteger(value) || (value as number) <= 0) throw new Error(`layout.${key} must be a positive integer`);
}

function pickString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function pickColumns(value: unknown, fallback: number): number {
  return typeof value === 'number' ? value : fallback;
}

/* Callers declare layout in code, so an unknown key or a hostile value fails
   at build time instead of leaking into a custom property name. A
   null leaf is the reset marker (`merge.ts`): it clears one rung or one field
   back to the floor, and the key must still be one layout knows. */
export function resolveLayout(overrides: Resets<LayoutConfig> = {}): ResolvedLayout {
  assertBlock('layout', overrides);
  const stated = splitResets(overrides);
  assertResetKeys('layout', 'key', LAYOUT_KEYS, [...stated.reset, ...Object.keys(stated.concrete)]);
  const declared = stated.concrete;
  if (declared['columns'] !== undefined) assertColumns('columns', declared['columns']);
  for (const key of ['maxWidth', 'gutter', 'gutterCompact', 'gridGap']) {
    if (declared[key] !== undefined) assertLength(key, declared[key]);
  }
  const named = splitResets(declared['breakpoints']);
  assertResetKeys('layout.breakpoints', 'key', (key) => BREAKPOINT_KEY.test(key), named.reset);
  const breakpoints: Record<string, string> = { ...DEFAULT_LAYOUT.breakpoints };
  for (const [key, value] of Object.entries(named.concrete)) {
    if (!BREAKPOINT_KEY.test(key)) throw new Error(`layout.breakpoints: invalid key "${key}"`);
    if (typeof value !== 'string' || !breakpointLength.test(value)) {
      throw new Error(`layout.breakpoints.${key}: expected a non-negative px, em, or rem length`);
    }
    breakpoints[key] = value;
  }
  const ladders = splitResets(declared['responsive']);
  assertResetKeys('layout.responsive', 'key', (key) => BREAKPOINT_KEY.test(key), ladders.reset);
  const responsive: Record<string, LayoutRung> = { ...DEFAULT_LAYOUT.responsive };
  for (const [key, rung] of Object.entries(ladders.concrete)) {
    assertBlock(`layout.responsive.${key}`, rung);
    if (!Object.hasOwn(breakpoints, key)) throw new Error(`layout.responsive: unknown breakpoint "${key}"`);
    const fields = splitResets(rung);
    assertResetKeys(`layout.responsive.${key}`, 'field', ['columns', 'gutter'], fields.reset);
    responsive[key] = fields.concrete;
    const columns = fields.concrete['columns'];
    const gutter = fields.concrete['gutter'];
    if (columns !== undefined) assertColumns(`responsive.${key}.columns`, columns);
    if (gutter !== undefined) assertLength(`responsive.${key}.gutter`, gutter);
  }
  const layout: ResolvedLayout = {
    maxWidth: pickString(declared['maxWidth'], DEFAULT_LAYOUT.maxWidth),
    gutter: pickString(declared['gutter'], DEFAULT_LAYOUT.gutter),
    gutterCompact: pickString(declared['gutterCompact'], DEFAULT_LAYOUT.gutterCompact),
    columns: pickColumns(declared['columns'], DEFAULT_LAYOUT.columns),
    breakpoints,
    stackBelow: pickString(declared['stackBelow'], DEFAULT_LAYOUT.stackBelow),
    gridGap: pickString(declared['gridGap'], DEFAULT_LAYOUT.gridGap),
    responsive,
  };
  if (!Object.hasOwn(breakpoints, layout.stackBelow)) {
    throw new Error(`layout.stackBelow: unknown breakpoint "${layout.stackBelow}"`);
  }
  let previous = layout.columns;
  const rungs = Object.entries(layout.responsive)
    .filter(([, rung]) => rung.columns !== undefined)
    .sort((a, b) => breakpointPixels(breakpoints[a[0]] ?? '0') - breakpointPixels(breakpoints[b[0]] ?? '0'));
  for (const [key, rung] of rungs) {
    const next = rung.columns as number;
    if (next < previous) {
      throw new Error(`layout.responsive.${key}.columns: ${next} is below the earlier ${previous}-column rung`);
    }
    previous = next;
  }
  return layout;
}

export function layoutVars(layout: ResolvedLayout): Record<string, string> {
  const vars: Record<string, string> = {
    '--layout-max': layout.maxWidth,
    '--layout-gutter': layout.gutter,
    '--layout-gutter-compact': layout.gutterCompact,
    '--grid-columns': String(layout.columns),
    '--grid-gap': layout.gridGap,
  };
  for (const [key, value] of Object.entries(layout.breakpoints)) {
    vars[`--breakpoint-${key}`] = value;
  }
  for (const [role, span] of Object.entries(roleSpans(layout, layout.columns))) {
    vars[`--layout-span-${role}`] = String(span);
  }
  vars['--layout-overlay-max'] = `calc(${layout.maxWidth} * 0.5)`;
  vars['--layout-sheet-max'] = `calc(${layout.maxWidth} * 0.4)`;
  vars['--layout-rail-min'] = RAIL_MIN;
  return vars;
}

/* Media-query em and rem use the initial font size, not the document root. */
function breakpointPixels(length: string): number {
  return parseFloat(length) * (length.endsWith('px') ? 1 : 16);
}

function ascending(layout: ResolvedLayout): Array<[string, string]> {
  return Object.entries(layout.breakpoints).sort((a, b) => breakpointPixels(a[1]) - breakpointPixels(b[1]));
}

function breakpoint(layout: ResolvedLayout, key: string): string {
  const value = layout.breakpoints[key];
  if (value === undefined) throw new Error(`layout: unknown breakpoint "${key}"`);
  return value;
}

export function maxColumns(layout: ResolvedLayout): number {
  return Math.max(layout.columns, ...Object.values(layout.responsive).map((rung) => rung.columns ?? 0));
}

/* Resolve every semantic role to an integer span for one column count. Paired
   roles share the row: the largest-remainder pass makes their sum equal the
   active column count, so a grid never creates implicit tracks. */
export function roleSpans(layout: ResolvedLayout, columns: number): Record<string, number> {
  const spans: Record<string, number> = {};
  const grouped = new Set<string>();
  for (const group of ROLE_GROUPS) {
    const shares = group.map((role) => LAYOUT_ROLES[role] ?? 0);
    const total = shares.reduce((sum, value) => sum + value, 0);
    if (total <= 0) continue;
    if (columns < group.length) {
      for (const role of group) { spans[role] = columns; grouped.add(role); }
      continue;
    }
    const entries = group.map((role, index) => {
      const exact = ((shares[index] ?? 0) / total) * columns;
      const span = Math.max(1, Math.floor(exact));
      return { role, span, remainder: exact - Math.floor(exact) };
    });
    let left = columns - entries.reduce((sum, entry) => sum + entry.span, 0);
    const order = [...entries].sort((a, b) => b.remainder - a.remainder || group.indexOf(a.role) - group.indexOf(b.role));
    let cursor = 0;
    while (left > 0) {
      const entry = order[cursor % order.length];
      if (entry && entry.span < columns) { entry.span += 1; left -= 1; }
      cursor += 1;
      if (cursor > order.length * columns) break;
    }
    for (const entry of entries) { spans[entry.role] = entry.span; grouped.add(entry.role); }
  }
  for (const [role, share] of Object.entries(LAYOUT_ROLES)) {
    if (grouped.has(role)) continue;
    spans[role] = Math.min(columns, Math.max(1, Math.round((share / REFERENCE_COLUMNS) * columns)));
  }
  return spans;
}

/* A composition may stack earlier or later than the default rung. It names a
   breakpoint key; the generated sheet owns the length and the two effects:
   children take the full local row, and an inner group collapses its tracks.
   Placement is `1 / -1`, never a numeric span: a subgrid may own fewer tracks
   than the page and a global span would invent implicit tracks. */
function stackBlocks(layout: ResolvedLayout, root: string): string {
  return ascending(layout)
    .map(([key, length]) => `  @media (max-width: ${length}) {
  ${root} .grid--stack-${key} > * { grid-column: 1 / -1; }
  ${root} .grid-stack-${key} { grid-template-columns: minmax(0, 1fr); }
  ${root} .stack-columns-${key} { --stack-columns: var(--grid-columns); }
  }`)
    .join('\n\n');
}

/* Sticky is a window-size behavior. The component names the rung; the sheet
   owns the length, so a page never spells a media query. The bound is
   exclusive: the stack blocks already own the rung itself, so an inclusive
   sticky bound would pin a stacked aside over the content at the seam. */
function stickyBlocks(layout: ResolvedLayout, root: string): string {
  return ascending(layout)
    .map(([key, length]) => `  @media (width > ${length}) {
  ${root} .sticky-above-${key} { position: sticky; }
  }`)
    .join('\n\n');
}

function responsiveBlocks(layout: ResolvedLayout, root: string): string[] {
  return ascending(layout)
    .filter(([key]) => layout.responsive[key])
    .map(([key, length]) => {
      const rung = layout.responsive[key];
      const rules: string[] = [];
      if (rung?.columns !== undefined) {
        rules.push(`    --grid-columns: ${rung.columns};`);
        for (const [role, span] of Object.entries(roleSpans(layout, rung.columns))) {
          rules.push(`    --layout-span-${role}: ${span};`);
        }
      }
      if (rung?.gutter !== undefined) rules.push(`    --layout-gutter: ${rung.gutter};`);
      return `  @media (min-width: ${length}) {\n  ${root} {\n${rules.join('\n')}\n  }\n  }`;
    });
}

/* The page container and the grid have one owner. Both emit into
   `tokens.components`, so a page rule still wins by being unlayered, and the
   generated sheet never outranks a component. */
export function layoutCss(layout: ResolvedLayout = resolveLayout(), live = false): string {
  const root = live ? ':root[data-merlin-layout]' : ':root:not([data-merlin-layout])';
  const spans = Array.from(
    { length: maxColumns(layout) },
    (_, index) => `  ${root} .grid-span-${index + 1} { grid-column: span ${index + 1}; }`,
  ).join('\n');
  const baseRoles = Object.entries(roleSpans(layout, layout.columns))
    .map(([role, span]) => `    --layout-span-${role}: ${span};`).join('\n');
  const roleRules = LAYOUT_ROLE_KEYS
    .map((role) => `  ${root} [data-layout-span="${role}"] { grid-column: span var(--layout-span-${role}); }`)
    .join('\n');
  const compactAt = breakpoint(layout, 'md');
  const stackAt = breakpoint(layout, layout.stackBelow);
  return `/* Generated by @merlin/provider-merlin — do not edit manually */

@layer tokens.components {
  ${root} {
    --grid-columns: ${layout.columns};
    --layout-gutter: ${layout.gutter};
${baseRoles}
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
    /* A frame may own its row rhythm (the band seam); the column gap stays the
       page grid gap. */
    column-gap: var(--grid-gap);
    row-gap: var(--grid-row-gap, var(--grid-gap));
  }
  /* Zero-specificity on the whole selector: the root guard would otherwise
     give this hint (0,2,0) and outrank a layout that places the same child.
     The live sheet is appended after the authored sheets, so a tie is won by
     insertion order, not by the layout's intent. */
  :where(${root} .grid) > :where(*) { grid-column: span 1; }
${spans}
${roleRules}

${stackBlocks(layout, root)}

${stickyBlocks(layout, root)}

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
