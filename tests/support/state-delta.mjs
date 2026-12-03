import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRules } from './css-source.mjs';

/* The state-delta reader behind the two motion gates. It answers one question
   over a component sheet: which properties does a state selector change, and do
   they ride the resting rule's timeline? `0fr` tracks get a second question,
   because a clipped box that keeps its padding never reaches zero.

   The reader is source-level on purpose: it runs in the unit suite, before any
   browser, and it names the file and the property that broke the contract. */

const KIT_ROOT = fileURLToPath(new URL('../../packages/ui/src/components/', import.meta.url));

/* A pose a control can leave: a user action or a scripted flag. A data hook
   that names a column (`[data-align]`) is not a pose. */
const STATE =
  /:(?:hover|focus|focus-visible|focus-within|active|disabled|checked|open|popover-open)(?![\w-])|\[(?:aria-[\w-]+|open|hidden|disabled)(?:[~|^$*]?=|\])/;

/* Declarations a state rule owns but never paints. */
const IGNORED = new Set(['transition', 'transition-property']);

const zero = (value) => /^(?:0|0px|0rem|0em)$/.test(value.trim());

/* Split on a separator at paren depth zero, so a curve's commas stay whole. */
export function splitTopLevel(value, separator = ',') {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const char of value) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === separator && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

function declarations(body) {
  return body
    .split(';')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = line.indexOf(':');
      return at === -1 ? [line, ''] : [line.slice(0, at).trim(), line.slice(at + 1).replace(/\s+/g, ' ').trim()];
    });
}

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const next = join(dir, entry.name);
    if (entry.isDirectory()) return walk(next);
    return entry.name.endsWith('.module.css') ? [next] : [];
  });

/* Every kit sheet, already parsed. One walk serves both gates, so a new
   component is covered the moment it lands. */
export function kitSheets() {
  return walk(KIT_ROOT).map((path) => ({
    file: path.slice(KIT_ROOT.length),
    rules: parseRules(readFileSync(path, 'utf8')),
  }));
}

export function isStateSelector(selector) {
  return STATE.test(selector);
}

/* The last compound is the element a state rule paints; earlier compounds name
   the ancestors that select it. */
const lastCompound = (selector) => selector.replace(/[>+~]/g, ' ').trim().split(/\s+/).at(-1);

/* Strip the pose qualifiers and keep the class, so the state rule can find the
   rule it rests on. A pseudo-element stays part of the identity. */
export function restingSelector(selector) {
  return lastCompound(selector)
    .replace(/\[(?:aria-[\w-]+|open|hidden|disabled)[^\]]*\]/g, '')
    .replace(/:(?:focus-visible|focus-within|popover-open|hover|focus|active|disabled|checked|open)(?:\([^)]*\))?/g, '');
}

export function stateRules(sheet) {
  return sheet.rules.filter((rule) => isStateSelector(rule.selector));
}

export function restingRules(sheet, stateSelector) {
  const target = restingSelector(stateSelector);
  return sheet.rules.filter((rule) => rule.selector === target);
}

/* The timeline a resting rule schedules. A bare duration means `all`; the
   gate rejects it, because `all` hides the delta it was meant to reveal. */
export function transitionProperties(rule) {
  const properties = new Set();
  for (const [property, value] of declarations(rule.body)) {
    if (property !== 'transition' && property !== 'transition-property') continue;
    for (const segment of splitTopLevel(value)) {
      const first = segment.split(/\s+/)[0];
      if (first === 'none') continue;
      properties.add(/^\d/.test(first) ? 'all' : first);
    }
  }
  return properties;
}

const feeds = (value, property) => new RegExp(`var\\(${property.replace(/[-]/g, '\\-')}(?=[),])`).test(value);

/* Properties a state rule changes that its resting rule never schedules. A
   custom property is covered when it is itself transitioned, or when a
   transitioned resting declaration consumes it. */
export function uncoveredDelta(stateRule, resting, instant) {
  const timeline = new Set(resting.flatMap((rule) => [...transitionProperties(rule)]));
  const restingDeclarations = resting.flatMap((rule) => declarations(rule.body));
  const missing = [];
  for (const [property, value] of declarations(stateRule.body)) {
    if (IGNORED.has(property) || property.startsWith('animation')) continue;
    if (instant.includes(property) || timeline.has(property)) continue;
    if (property.startsWith('--') &&
      restingDeclarations.some(([owner, declaration]) => timeline.has(owner) && feeds(declaration, property))) continue;
    missing.push(property);
  }
  return missing;
}

/* The boxes that must reach zero: clipped, with the content floor removed. */
export function collapseBoxes(sheet) {
  if (!sheet.rules.some((rule) => /grid-template-rows:\s*0fr/.test(rule.body))) return [];
  return sheet.rules.filter(
    (rule) => /overflow:\s*(?:clip|hidden|auto|scroll)/.test(rule.body) && /min-(?:block-size|height):\s*0/.test(rule.body)
  );
}

const BLOCK = { 1: [0], 2: [0], 3: [0, 2], 4: [0, 2] };

/* Block insets that survive the collapse. Inline padding is free: it never
   changes the box's height. */
export function blockInsets(rule) {
  const offenders = [];
  for (const [property, value] of declarations(rule.body)) {
    if (property === 'padding' || property === 'margin') {
      const parts = splitTopLevel(value, ' ');
      for (const index of BLOCK[parts.length] ?? []) {
        if (!zero(parts[index])) offenders.push(`${property}: ${value}`);
      }
    } else if (/^(?:padding|margin)-block(?:-start|-end)?$/.test(property) && !zero(value)) {
      offenders.push(`${property}: ${value}`);
    } else if (/^(?:border|border-block|border-block-start|border-block-end|border-width|border-block-width)$/.test(property) && !zero(value)) {
      offenders.push(`${property}: ${value}`);
    }
  }
  return [...new Set(offenders)];
}
