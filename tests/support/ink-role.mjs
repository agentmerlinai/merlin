/* The ink-role rule, one implementation for every sheet.
   Text ink comes from an ink role. A fill token keeps its light-mode value in
   dark mode because it pairs with `--on-<role>`; used as text it drops below
   AA. The page sheets write several declarations on one line, so this reads
   declarations, not lines: a `^\s*color:` matcher misses exactly the rules a
   reader sees.

   The class comes from `roles.js`, the engine's own table. A page-local token
   (`--id`) carries no class: the engine does not own its value, so nothing can
   be asserted about it. Every engine token is classed, so a new family fails
   the drift gate instead of passing unseen. */

import { tokenClass } from '../../packages/theme/roles.js';
import { computeTheme } from '../../packages/theme/tokens.js';
import { parseRules } from './css-source.mjs';

const theme = computeTheme();
export const ENGINE_TOKENS = new Set([
  ...Object.keys(theme.semanticLight),
  ...Object.keys(theme.semanticDark),
]);

const INK_PROPERTY = /^(?:color|--_color)$/;
const KEYWORD_INK = /^(?:currentColor|inherit|transparent|none)$/i;

/* A deliberate non-ink foreground names itself here, with the reason. A stale
   entry fails the gate, so the list cannot outlive its exception. */
export const INK_EXCEPTIONS = Object.freeze({
  'apps/web/src/styles/site.css:.doc-presence':
    'knockout glyph: the identity chip paints its letter in the ring surface, so the glyph reads as a hole',
  'apps/web/src/styles/site.css:.doc-bar .presence .icon':
    'knockout glyph: the presence icon repeats the identity chip at avatar scale',
  'apps/web/src/styles/site.css:.collab-here .doc-presence .icon':
    'knockout glyph: the header presence pair repeats the identity chip',
  'apps/web/src/styles/site.css:.collab-grid':
    'art carrier: `color` feeds currentColor strokes for the wireframe grid, not text',
  'apps/web/src/styles/site.css:.collab-wires':
    'art carrier: `color` feeds currentColor strokes for the canvas wires, not text',
});

const firstVar = (value) => value.match(/var\((--[a-z0-9-]+)/)?.[1];

/** @returns every declaration that paints a non-ink engine token. */
export function auditInkRoles(sheets) {
  const violations = [];
  for (const [file, source] of sheets) {
    for (const rule of parseRules(source)) {
      for (const part of rule.body.split(';')) {
        const at = part.indexOf(':');
        if (at < 0) continue;
        const property = part.slice(0, at).trim();
        if (!INK_PROPERTY.test(property)) continue;
        const value = part.slice(at + 1).trim();
        if (KEYWORD_INK.test(value)) continue;
        const token = firstVar(value);
        if (!token || !ENGINE_TOKENS.has(token)) continue;
        const cls = tokenClass(token);
        if (cls === 'ink') continue;
        violations.push({ id: `${file}:${rule.selector}`, file, selector: rule.selector, property, token, cls });
      }
    }
  }
  return violations;
}

/** @returns the violations a reader must see: every finding not named above. */
export function unexplainedInkViolations(sheets) {
  return auditInkRoles(sheets).filter((violation) => INK_EXCEPTIONS[violation.id] === undefined);
}
