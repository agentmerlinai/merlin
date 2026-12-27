import fs from 'node:fs';
import { css, chromeCss, pageSheets, parseRules } from './css-source.ts';
import type { ParsedRule } from './css-source.ts';

/* Parsed once: every structural question below reads rule bodies, never raw
   source text, so a formatting drift cannot fail a passing suite. A comment
   owns no declaration, so `parseRules` already drops them before we see them.
   The at-list on each rule names the containing folds (`@media`, `@supports`)
   or keyframe track, so a gate can ask "inside which band" without slicing. */
/** All parsed rules of the shell and site sheets: `{ at, selector, body }`. */
export const rules: ParsedRule[] = parseRules(`${chromeCss}\n${css}`);

/* How many definition sites one token owns across the sheet and every page.
   Comments are stripped first: a mention is not an owner. A fold override is
   a site too, so a count above one names the folds, never a drift. Pass the
   token with or without its leading dashes; the match requires the colon, so
   `--nav` can never claim `--nav-h`. */
/** @returns definition-site count for one custom property across all sheets. */
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function countDefs(token: string): number {
  const name = token.startsWith('--') ? token : `--${token}`;
  const re = new RegExp(`${escaped(name)}\\s*:`, 'g');
  let n = 0;
  const sources = [chromeCss, css, ...pageSheets.map(([, source]) => source)];
  for (const source of sources) {
    n += (source.replace(/\/\*[\s\S]*?\*\//g, '').match(re) || []).length;
  }
  return n;
}

/* The semantic value behind a scale reference. A density-scaled length keeps
   its base number (`calc(8px * var(--density, 1))` reads as `8px`, whatever
   the density token is named), so a fold can prove it thins the scale instead
   of repeating the step. Anything else (a token alias, a hex) comes back as
   written; an unknown token throws and names itself. */
/** @returns the resolved semantic value for one token, base px for scaled lengths. */
const semantic = fs.readFileSync(new URL('../../packages/theme/semantic.css', import.meta.url), 'utf8');

export function tokenValue(token: string): string {
  const name = token.startsWith('--') ? token : `--${token}`;
  const found = semantic.match(new RegExp(`${escaped(name)}\\s*:\\s*([^;]+);`));
  if (!found) throw new Error(`${name}: no semantic token`);
  const raw = found[1].trim();
  const scaled = raw.match(/^calc\(([\d.]+)px \* var\(--[\w-]+, 1\)\)$/);
  return scaled ? `${scaled[1]}px` : raw;
}
