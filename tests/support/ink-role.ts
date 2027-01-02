/* The ink-role rule, one implementation for every sheet.
   Two audits share it: text ink comes from an ink role, and a role fill reads
   only the ink the engine pairs with it. The pair list is the engine's, so
   neither audit carries a second table.

   Text ink: a fill token keeps its light-mode value in dark mode because it
   pairs with `--on-<role>`; used as text it drops below AA. The page sheets
   write several declarations on one line, so this reads declarations, not
   lines: a `^\s*color:` matcher misses exactly the rules a reader sees.

   The class comes from `roles.ts`, the engine's own table. A page-local token
   (`--id`) carries no class: the engine does not own its value, so nothing can
   be asserted about it. Every engine token is classed, so a new family fails
   the drift gate instead of passing unseen. */

import { TOKEN_CONTRACT, tokenClass } from '../../packages/theme/roles.ts';
import type { TokenClass } from '../../packages/theme/roles.ts';
import { computeTheme, CONTRAST_PAIRS } from '../../packages/theme/tokens.ts';
import { parseRules } from './css-source.ts';
import type { ParsedRule } from './css-source.ts';

export interface InkViolation {
  id: string;
  file: string;
  selector: string;
  property: string;
  token: string;
  cls: TokenClass;
}

const theme = computeTheme();
export const ENGINE_TOKENS: Set<string> = new Set([
  ...Object.keys(theme.semanticLight),
  ...Object.keys(theme.semanticDark),
]);

const KEYWORD_INK = /^(?:currentColor|inherit|transparent|none)$/i;
const TEXT_PROPERTY = /^(?:color|--_color|text-decoration-color|caret-color)$/;
const FILL_STROKE_PROPERTY = /^(?:fill|stroke)$/;
const BACKGROUND_PROPERTY = /^(?:background|background-color)$/;
const BORDER_PROPERTY = /^(?:border|border-color|border-(?:(?:top|right|bottom|left)(?:-color)?|(?:block|inline)(?:-(?:start|end))?(?:-color)?))$/;
const LOCAL_INK_PROPERTY = /^--.*-ink$/;
const ART_SELECTOR = /\[data-art\b|\[data-art-backdrop\b|\[data-contrast-mark\b|\[data-chart\b|\.home-backdrop\b|\.home-art-|\.chart-/;

/* A deliberate non-ink foreground names itself here, with the reason. A stale
   entry fails the gate, so the list cannot outlive its exception. */
const CHART_COPY_REASON =
  'Chart copy reads the chart-family ink tokens (--chart-ink / --chart-muted) named by the chart colour contract.';
const CHART_COPY_SELECTORS = [
  '.legendItem', '.legendValue', '.markerBox', '.barsName',
  '.barsValue', '.columnGutterTick', '.columnValue', '.columnCat',
] as const;
export const INK_EXCEPTIONS: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(CHART_COPY_SELECTORS.map((selector) => [
    `packages/ui/src/components/Chart/Chart.module.css:${selector}`,
    CHART_COPY_REASON,
  ])),
);

export interface InkPairViolation {
  id: string;
  file: string;
  selector: string;
  fillToken: string;
  token: string;
}

/* A fill the engine pairs with an ink. The pair list is that promise, so the
   gate reads it instead of carrying a second table. A surface fill is out of
   scope: the rendered gate reads what actually paints behind it. */
const FILL_PROPERTY = /^(?:background|background-color|--(?:panel|well|plate)-fill)$/;
const DIRECT_TOKEN = /^var\((--[a-z0-9-]+)\)$/;
const ROLE_FILL = /^--color-[a-z]+(?:-(?:container|subtle|quiet))?$/;
const PAIR_INK_PROPERTY = /^(?:color|--_color|fill|stroke|text-decoration-color|caret-color)$/;

const PAIRED_INKS: ReadonlyMap<string, ReadonlySet<string>> = (() => {
  const out = new Map<string, Set<string>>();
  for (const { fg, bg, ink = true } of CONTRAST_PAIRS) {
    if (!ink) continue;
    const inks = out.get(bg) ?? new Set<string>();
    inks.add(fg);
    out.set(bg, inks);
  }
  return out;
})();

const declarationsOf = (body: string): Array<[string, string]> => body.split(';')
  .map((part): [string, string] | null => {
    const at = part.indexOf(':');
    return at < 0 ? null : [part.slice(0, at).trim(), part.slice(at + 1).trim()];
  })
  .filter((decl): decl is [string, string] => decl !== null);

interface Compound {
  base: string;
  states: string[];
}

const STATE_SUFFIX = /:{1,2}[a-z-]+(?:\([^)]*\))?$/i;

const parseCompound = (token: string): Compound => {
  const states: string[] = [];
  let base = token;
  for (;;) {
    const match = base.match(STATE_SUFFIX);
    if (!match) break;
    states.unshift(match[0].toLowerCase());
    base = base.slice(0, -match[0].length);
  }
  return { base, states };
};

/* A tone class sets the fill; its descendants read the ink. A fill's state
   conditions must also hold on the ink's matching compound, so `.tone` pairs
   with `.tone:hover .part` but `.tone:hover` never pairs with `.tone .part`. */
const selectorParts = (selector: string): Compound[][] => selector.split(',')
  .map((part) => part.trim().split(/\s*[>+~]\s*|\s+/).filter(Boolean).map(parseCompound));

const statesInclude = (target: readonly string[], required: readonly string[]): boolean =>
  required.every((state) => target.includes(state));

const compoundMatches = (fill: Compound, ink: Compound): boolean =>
  fill.base === ink.base && statesInclude(ink.states, fill.states);

const prefixOf = (fillSelector: string, inkSelector: string): boolean =>
  selectorParts(fillSelector).some((fill) =>
    selectorParts(inkSelector).some((ink) =>
      fill.length > 0 && fill.length <= ink.length
      && fill.every((compound, i) => compoundMatches(compound, ink[i]))));

/* Contract classes: a property's allowed classes come from the published
   table. SVG fill also carries a surface (shape body), and a line can draw a
   mark, so those shipped paint uses stay legal while role fills never do. */
const classesWith = (property: string): Set<TokenClass> => new Set(
  (Object.keys(TOKEN_CONTRACT.classes) as TokenClass[]).filter((cls) =>
    TOKEN_CONTRACT.classes[cls].properties.split(',')
      .some((entry) => entry.trim() === property)));

const union = (...sets: ReadonlyArray<ReadonlySet<TokenClass>>): Set<TokenClass> =>
  new Set(sets.flatMap((set) => [...set]));

const TEXT_CLASSES = classesWith('color');
const BORDER_CLASSES = union(classesWith('border-color'), classesWith('outline-color'));
const FILL_CLASSES = union(classesWith('fill'), new Set<TokenClass>(['surface', 'line']));
const STROKE_CLASSES = classesWith('stroke');
const LOCAL_INK_CLASSES = new Set<TokenClass>(['ink', 'illustration']);
const MAX_DEPTH = 8;

interface LocalDef {
  selector: string;
  property: string;
  value: string;
  order: number;
}

const localDefsOf = (rules: ReadonlyArray<ParsedRule>): LocalDef[] => {
  const defs: LocalDef[] = [];
  for (const rule of rules) {
    for (const [property, value] of declarationsOf(rule.body)) {
      if (property.startsWith('--')) defs.push({ selector: rule.selector, property, value, order: defs.length });
    }
  }
  return defs;
};

const compoundContains = (def: Compound, target: Compound): boolean => {
  const sameBox = target.base === def.base
    || target.base.startsWith(`${def.base}.`)
    || target.base.startsWith(`${def.base}[`)
    || target.base.startsWith(`${def.base}#`);
  return sameBox && statesInclude(target.states, def.states);
};

const selectorApplies = (defSelector: string, selector: string): boolean => {
  if (defSelector === selector || prefixOf(defSelector, selector)) return true;
  return selectorParts(defSelector).some((def) => selectorParts(selector).some((target) => {
    const defLast = def[def.length - 1];
    const targetLast = target[target.length - 1];
    return defLast !== undefined && targetLast !== undefined && compoundContains(defLast, targetLast);
  }));
};

const specificityOfCompound = (compound: Compound): number => {
  const ids = (compound.base.match(/#[\w-]+/g) ?? []).length;
  const classes = (compound.base.match(/\.[\w-]+|\[[^\]]+\]/g) ?? []).length;
  const type = /^[a-z][\w-]*/i.test(compound.base) ? 1 : 0;
  const pseudoElements = compound.states.filter((state) => state.startsWith('::')).length;
  const pseudoClasses = compound.states.length - pseudoElements;
  return ids * 10000 + (classes + pseudoClasses) * 100 + type + pseudoElements;
};

const specificityOf = (selector: string): number =>
  selectorParts(selector).reduce((best, compounds) => Math.max(best,
    compounds.reduce((sum, compound) => sum + specificityOfCompound(compound), 0)), 0);

const findLocal = (defs: ReadonlyArray<LocalDef>, selector: string, property: string): LocalDef | undefined =>
  defs.filter((def) => def.property === property && selectorApplies(def.selector, selector))
    .sort((a, b) => specificityOf(b.selector) - specificityOf(a.selector) || b.order - a.order)[0];

const varRefs = (value: string): string[] =>
  [...value.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map((match) => match[1]);

/* Follow local custom properties recursively. A cycle or deep chain stops,
   so a malformed alias cannot hang the gate. */
const resolveTokens = (value: string, selector: string, defs: ReadonlyArray<LocalDef>,
  seen: ReadonlySet<string>, depth: number): string[] => {
  if (depth > MAX_DEPTH) return [];
  const out = new Set<string>();
  for (const name of varRefs(value)) {
    if (ENGINE_TOKENS.has(name)) { out.add(name); continue; }
    if (seen.has(name) || depth === MAX_DEPTH) continue;
    const def = findLocal(defs, selector, name);
    if (!def) continue;
    for (const token of resolveTokens(def.value, selector, defs, new Set(seen).add(name), depth + 1)) out.add(token);
  }
  return [...out];
};

const paintAllowed = (property: string): ReadonlySet<TokenClass> | undefined => {
  if (TEXT_PROPERTY.test(property)) return TEXT_CLASSES;
  if (FILL_STROKE_PROPERTY.test(property)) return property === 'fill' ? FILL_CLASSES : STROKE_CLASSES;
  if (BORDER_PROPERTY.test(property)) return BORDER_CLASSES;
  return undefined;
};

const offendingTokens = (value: string, selector: string, defs: ReadonlyArray<LocalDef>,
  allowed: ReadonlySet<TokenClass>): string[] =>
  resolveTokens(value, selector, defs, new Set(), 0).filter((token) => !allowed.has(tokenClass(token)));

const isArtScope = (selector: string): boolean => ART_SELECTOR.test(selector);

const inkViolation = (file: string, selector: string, property: string, token: string): InkViolation => ({
  id: `${file}:${selector}`,
  file,
  selector,
  property,
  token,
  cls: tokenClass(token),
});

const auditPaintDecl = (file: string, rule: ParsedRule, property: string, value: string,
  defs: ReadonlyArray<LocalDef>, violations: InkViolation[]): void => {
  if (KEYWORD_INK.test(value)) return;
  if (LOCAL_INK_PROPERTY.test(property)) {
    for (const token of offendingTokens(value, rule.selector, defs, LOCAL_INK_CLASSES)) {
      violations.push(inkViolation(file, rule.selector, property, token));
    }
  }
  const allowed = paintAllowed(property);
  if (allowed) {
    for (const token of offendingTokens(value, rule.selector, defs, allowed)) {
      violations.push(inkViolation(file, rule.selector, property, token));
    }
  }
  if (isArtScope(rule.selector) && BACKGROUND_PROPERTY.test(property)) {
    for (const token of resolveTokens(value, rule.selector, defs, new Set(), 0)) {
      if (tokenClass(token) === 'fill') violations.push(inkViolation(file, rule.selector, property, token));
    }
  }
};

/** @returns every role fill whose ink is not a member the engine pairs with it. */
export function auditInkPairs(sheets: ReadonlyArray<readonly [string, string]>): InkPairViolation[] {
  const violations: InkPairViolation[] = [];
  for (const [file, source] of sheets) {
    const rules = parseRules(source);
    const defs = localDefsOf(rules);
    const fills: Array<{ selector: string; token: string; order: number }> = [];
    for (const rule of rules) {
      for (const [property, value] of declarationsOf(rule.body)) {
        if (!FILL_PROPERTY.test(property)) continue;
        const token = value.match(DIRECT_TOKEN)?.[1];
        if (token && ROLE_FILL.test(token)) fills.push({ selector: rule.selector, token, order: fills.length });
      }
    }
    for (const rule of rules) {
      const declarations = declarationsOf(rule.body);
      const ownFill = declarations.find(([property, value]) => FILL_PROPERTY.test(property) && DIRECT_TOKEN.test(value));
      let scoped: string | undefined;
      if (ownFill) {
        const token = ownFill[1].match(DIRECT_TOKEN)?.[1];
        /* A nearer surface owns this box; the role fill behind it is not the ink's backdrop. */
        if (!token || !ROLE_FILL.test(token)) continue;
        scoped = token;
      } else {
        scoped = fills.filter((fill) => prefixOf(fill.selector, rule.selector))
          .sort((a, b) => specificityOf(b.selector) - specificityOf(a.selector) || b.order - a.order)[0]?.token;
      }
      const allowed = scoped ? PAIRED_INKS.get(scoped) : undefined;
      if (!scoped || !allowed) continue;
      for (const [property, value] of declarations) {
        if (!PAIR_INK_PROPERTY.test(property) || KEYWORD_INK.test(value)) continue;
        for (const token of resolveTokens(value, rule.selector, defs, new Set(), 0)) {
          if (tokenClass(token) !== 'ink' || allowed.has(token)) continue;
          violations.push({ id: `${file}:${rule.selector}:${token}`, file, selector: rule.selector, fillToken: scoped, token });
        }
      }
    }
  }
  return violations;
}

/* One exception mechanism for both audits: a stale entry fails the gate, so a
   carve-out cannot outlive its reason. */
export const INK_PAIR_EXCEPTIONS: Readonly<Record<string, string>> = Object.freeze({});

/** @returns the pair violations a reader must see: every finding not named above. */
export function unexplainedInkPairViolations(sheets: ReadonlyArray<readonly [string, string]>): InkPairViolation[] {
  return auditInkPairs(sheets).filter((violation) => INK_PAIR_EXCEPTIONS[violation.id] === undefined);
}

/** @returns every declaration that paints a non-ink engine token. */
export function auditInkRoles(sheets: ReadonlyArray<readonly [string, string]>): InkViolation[] {
  const violations: InkViolation[] = [];
  for (const [file, source] of sheets) {
    const rules = parseRules(source);
    const defs = localDefsOf(rules);
    for (const rule of rules) {
      for (const [property, value] of declarationsOf(rule.body)) {
        auditPaintDecl(file, rule, property, value, defs, violations);
      }
    }
  }
  return violations;
}

/** @returns the violations a reader must see: every finding not named above. */
export function unexplainedInkViolations(sheets: ReadonlyArray<readonly [string, string]>): InkViolation[] {
  return auditInkRoles(sheets).filter((violation) => INK_EXCEPTIONS[violation.id] === undefined);
}
