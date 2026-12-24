/* The component behavior contract is one schema shared by the manifest
   generator and its conformance test. A new role or name source is added
   here once; both gates follow. */

import { LAYER_KEYS } from '@merlin/theme/layers';
import { TEXT_STYLE_KEYS, TYPE_INTENTS } from '@merlin/theme/typography';

/* The published shape of the generated kit manifest. The analyzer imports this
   schema; this module imports no tooling, so the public declaration stands
   alone. */
export type ContractDocs = {
  tier: string;
  order: number;
  when: string;
  instead?: string;
  a11y: string;
  related?: string[];
};

/* What the structure claims about its rows. A glyph that joins rows asserts a
   dependency; a glyph that numbers them asserts a reading order. `parallel`
   states equal claims, `neutral` states no claim at all. */
export type Relation = 'chain' | 'order' | 'parallel' | 'neutral';

export const CONTRACT_RELATIONS: readonly Relation[] = Object.freeze(['chain', 'order', 'parallel', 'neutral']);

export type TypographyPart = { style: string | string[]; when?: string };

/* Mirrors every field `contractProblems` validates, so a consumer can type the
   published manifest without a second local copy. */
export type Contract = {
  a11y: { roles: string[]; keyboard: string[]; nameFrom: string };
  behavior: string[];
  overlap: string;
  relation?: Relation;
  spacing?: 'gap' | 'collapse';
  variants?: Record<string, string>;
  typography?: { sizes?: Record<string, unknown>; parts?: Record<string, TypographyPart>; intents?: Record<string, unknown> };
  docs?: ContractDocs;
};

export type Seams = { public: string[]; private: string[] };

export type PropEntry = {
  name: string;
  type: string;
  optional: boolean;
  description: string;
};

export type PartEntry = {
  name: string;
  props: PropEntry[];
  variants: Record<string, string[]>;
  defaults: Record<string, unknown>;
  required: string[];
  inherits: string[];
};

export type ManifestEntry = {
  name: string;
  contract: Contract;
  props: PropEntry[];
  variants: Record<string, string[]>;
  defaults: Record<string, unknown>;
  required: string[];
  inherits: string[];
  parts: PartEntry[];
  seams: Seams;
  asChild: boolean;
  sheet: string | null;
};

export type KitManifest = { generated: string; components: ManifestEntry[] };

/* The declared role vocabulary stays small on purpose. A component names the
   roles it actually exposes, never a role it would like to have. */
export const CONTRACT_ROLES: readonly string[] = Object.freeze([
  'button',
  'link',
  'textbox',
  'slider',
  'combobox',
  'list',
  'table',
  'tablist',
  'tab',
  'tabpanel',
  'group',
  'navigation',
  'img',
  'article',
  'status',
  'generic',
  'none',
]);

/* Where the accessible name comes from. `summary` is the native details
   summary; `prop` is a prop the caller must supply. */
export const CONTRACT_NAME_FROM: readonly string[] = Object.freeze(['content', 'prop', 'label', 'summary', 'none']);

/* Art scene markers are one authored contract: the L2 frame paints the scene
   marker, L3 marks content parts and focal occluders, and the runtime art law
   reads the same names. */
export const ART_SCENE_MARKERS = Object.freeze({
  scene: 'data-art',
  part: 'data-art-part',
  occluder: 'data-art-occluder',
});

/* A control is a component whose accessible role asks for input. Its type reads
   must come from the UI family; a prose role would carry paragraph leading into
   the control's box. The first role names the component's own root; later roles
   belong to its parts, so a table that contains a row toggle is not a control. */
export const CONTROL_CONTRACT_ROLES: readonly string[] = Object.freeze(['button', 'textbox', 'slider', 'combobox']);

/* A page composes a kit component; it may not reopen a recipe the kit retired. */
/* The running head is shell chrome: the site's chrome sheet owns its
   recipe, so a page sheet may not style any part of it. */
export const RETIRED_PAGE_SELECTORS: readonly string[] = Object.freeze([
  'btn', 'story-chip', 'ds-chip', 'arch-check-toggle', 'arch-check-mark',
  'docs-search', 'docs-search-input',
  'pager', 'pager-trigger', 'pager-chip', 'pager-zone', 'pager-sep', 'pager-now',
  'pager-trigger-num', 'pager-contents', 'pager-row', 'pager-row-num',
  'pager-spine', 'pager-spine-slot', 'pager-spine-fill', 'pager-live',
  'story-bar', 'story-bar-inner',
]);

const SECTION_KEY = /^[a-z][a-z0-9-]*$/;

/* One separator for a component name. Acronyms split before the last capital,
   so CTAGroup is cta-group and AgentCard is agent-card. */
export const kebab = (name: string): string =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const includesText = (list: readonly string[], value: unknown): boolean =>
  typeof value === 'string' && list.includes(value);

const includesLayer = (value: unknown): boolean =>
  typeof value === 'string' && LAYER_KEYS.some((key) => key === value);

/* A text part names one composite style. The style owns the scale rung and the
   face; a part may narrow the guidance but never the values. */
function typographyProblems(typography: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const { sizes, parts, intents } = typography;
  if (sizes !== undefined) {
    if (!isObject(sizes) || Object.keys(sizes).length === 0) {
      problems.push('typography.sizes must be a non-empty object');
    } else {
      for (const [size, style] of Object.entries(sizes)) {
        if (!SECTION_KEY.test(size)) problems.push(`typography.sizes: invalid size "${size}"`);
        if (!includesText(TEXT_STYLE_KEYS, style)) problems.push(`typography.sizes.${size}: unknown style "${String(style)}"`);
      }
    }
  }
  if (parts !== undefined) {
    if (!isObject(parts) || Object.keys(parts).length === 0) {
      problems.push('typography.parts must be a non-empty object');
    } else {
      for (const [part, def] of Object.entries(parts)) {
        if (!SECTION_KEY.test(part)) problems.push(`typography.parts: invalid part "${part}"`);
        if (!isObject(def)) { problems.push(`typography.parts.${part} must be an object`); continue; }
        for (const key of Object.keys(def)) {
          if (!['style', 'when'].includes(key)) problems.push(`typography.parts.${part}: unknown key "${key}"`);
        }
        const styleValue = def['style'];
        if (styleValue === undefined) {
          problems.push(`typography.parts.${part}.style: a style name is required`);
        } else {
          for (const style of Array.isArray(styleValue) ? styleValue : [styleValue]) {
            if (!includesText(TEXT_STYLE_KEYS, style)) {
              problems.push(`typography.parts.${part}.style: unknown style "${String(style)}"`);
            }
          }
        }
        if (def['when'] !== undefined && !isText(def['when'])) {
          problems.push(`typography.parts.${part}.when must be a non-empty string`);
        }
      }
    }
  }
  if (intents !== undefined) {
    if (!isObject(intents)) {
      problems.push('typography.intents must be an object');
    } else {
      for (const [part, list] of Object.entries(intents)) {
        if (!isObject(parts) || !Object.hasOwn(parts, part)) problems.push(`typography.intents.${part}: no such part`);
        if (!Array.isArray(list) || list.length === 0) {
          problems.push(`typography.intents.${part} must be a non-empty array`);
          continue;
        }
        for (const intent of list) {
          if (typeof intent !== 'string' || !Object.hasOwn(TYPE_INTENTS, intent)) {
            problems.push(`typography.intents.${part}: unknown intent "${String(intent)}"`);
          }
        }
      }
    }
  }
  return problems;
}

/* Returns every defect at once, so a generator failure names the whole
   contract rather than the first line. */
export function contractProblems(contract: unknown): string[] {
  if (!isObject(contract)) return ['contract must be an object'];
  const problems: string[] = [];
  const { a11y } = contract;

  if (!isObject(a11y)) {
    problems.push('a11y must be an object');
  } else {
    if (!Array.isArray(a11y['roles']) || a11y['roles'].length === 0) {
      problems.push('a11y.roles must be a non-empty array');
    } else {
      for (const role of a11y['roles']) {
        if (typeof role !== 'string' || !CONTRACT_ROLES.includes(role)) problems.push(`unknown role "${String(role)}"`);
      }
      if (new Set(a11y['roles']).size !== a11y['roles'].length) problems.push('a11y.roles repeats a role');
    }
    if (!Array.isArray(a11y['keyboard'])) {
      problems.push('a11y.keyboard must be an array');
    } else {
      for (const key of a11y['keyboard']) {
        if (!isText(key)) problems.push('a11y.keyboard entries must be non-empty strings');
      }
    }
    if (!includesText(CONTRACT_NAME_FROM, a11y['nameFrom'])) {
      problems.push(`a11y.nameFrom must be one of ${CONTRACT_NAME_FROM.join(', ')}`);
    }
  }

  if (contract['spacing'] !== undefined && !includesText(['gap', 'collapse'], contract['spacing'])) {
    problems.push('spacing must be "gap" or "collapse"');
  }

  /* A component names the role it paints as. It never sets a position or a
     z-index; the layout owns the slot and the role table owns the layer. */
  if (!includesLayer(contract['overlap'])) {
    problems.push(`overlap must be one of ${LAYER_KEYS.join(', ')}`);
  }

  if (!Array.isArray(contract['behavior']) || contract['behavior'].length === 0) {
    problems.push('behavior must be a non-empty array');
  } else {
    for (const statement of contract['behavior']) {
      if (!isText(statement)) problems.push('behavior entries must be non-empty strings');
    }
  }

  /* The selection guidance is a contract, not a comment: a structure that
     cannot name when it applies cannot be chosen correctly. */
  if (contract['relation'] !== undefined && !includesText(CONTRACT_RELATIONS, contract['relation'])) {
    problems.push(`relation must be one of ${CONTRACT_RELATIONS.join(', ')}`);
  }

  const { docs } = contract;
  if (docs !== undefined) {
    if (!isObject(docs)) {
      problems.push('docs must be an object');
    } else {
      for (const key of Object.keys(docs)) {
        if (!['tier', 'order', 'when', 'instead', 'a11y', 'related'].includes(key)) problems.push(`docs: unknown key "${key}"`);
      }
      if (!isText(docs['tier'])) problems.push('docs.tier must be a non-empty string');
      if (typeof docs['order'] !== 'number') problems.push('docs.order must be a number');
      if (!isText(docs['when'])) problems.push('docs.when must be a non-empty string');
      if (docs['instead'] !== undefined && !isText(docs['instead'])) problems.push('docs.instead must be a non-empty string');
      if (!isText(docs['a11y'])) problems.push('docs.a11y must be a non-empty string');
      const related = docs['related'];
      if (related !== undefined && (!Array.isArray(related) || !related.every(isText))) {
        problems.push('docs.related must be an array of non-empty strings');
      }
    }
  }

  const { typography } = contract;
  if (typography !== undefined) {
    if (!isObject(typography)) {
      problems.push('typography must be an object');
    } else {
      for (const key of Object.keys(typography)) {
        if (!['sizes', 'parts', 'intents'].includes(key)) problems.push(`typography: unknown key "${key}"`);
      }
      problems.push(...typographyProblems(typography));
    }
  }

  return problems;
}
