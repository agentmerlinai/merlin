/* One registry for the faces the theme applies. The registry is the single
   source for the CSS family names, fallback stacks, role maps, and the
   tracking each heading category needs.

   Licensing: Source and Monaspace carry Reserved Font Names. Their files
   are vendored unmodified from the distributor; do not subset or rename
   them locally. See ./fonts/licenses and ./fonts/sources.json. */

import { BRAND_FAMILY } from './brand.ts';

export { BRAND_FAMILY };
import { assertResetKeys, splitResets } from './merge.ts';
import { TEXT_STYLE_KEYS, typeCssVars } from './typography.ts';
import type { TypePosture } from './typography.ts';

export type FontRole = 'body' | 'heading' | 'caption' | 'code' | 'agent' | 'prose';
export type CodeRole = 'keyword' | 'string' | 'fn' | 'comment' | 'type' | 'constant';
export type FontCategory = 'sans' | 'serif' | 'mono';
/* Family keys are validated at runtime by isFontFamily. The registry is JS, so
   a string keeps this declaration from becoming a second source of names. */
export type FontFamily = string;
export type TypePresetKey = string;

export type TypeSelection = {
  preset: TypePresetKey;
  /* A null role is the reset marker (`merge.ts`): the reader unpinned that role,
     so the preset's own face is back in charge. */
  overrides?: Partial<Record<FontRole, FontFamily | null>>;
};

/* A selection as a layer states it: `preset: null` asks for the default preset
   rather than failing the lookup, which is how a config stops owning the face. */
export type TypeInput = {
  preset?: TypePresetKey | null;
  overrides?: TypeSelection['overrides'];
};

export type FontFace = {
  label: string;
  category: FontCategory;
  stack: string;
  weights: [number, number];
  license: string;
  reserved: boolean;
};

export type TypePreset = {
  label: string;
  note: string;
  posture: TypePosture;
  fonts: Record<FontRole, FontFamily>;
  code: Record<CodeRole, FontFamily>;
};

export const FONT_ROLES: FontRole[] = ['body', 'heading', 'caption', 'code', 'agent', 'prose'];
export const CODE_ROLES: CodeRole[] = ['keyword', 'string', 'fn', 'comment', 'type', 'constant'];

/* The complete CSS surface the theme can move. The generated sheet paints the
   same list; a role added here cannot be forgotten by one side. */
export const FONT_VAR_KEYS: string[] = [
  ...FONT_ROLES.map((role) => `--font-${role}`),
  /* Brand is a constant, not a role: no preset or override can move it. */
  '--font-brand',
  ...CODE_ROLES.map((role) => `--font-code-${role}`),
  ...TEXT_STYLE_KEYS.flatMap((style) => [`--text-${style}`, `--text-${style}-tracking`]),
];

export const FONT_CATEGORIES: Record<FontCategory, string> = { sans: 'Sans', serif: 'Serif', mono: 'Mono' };

const MONO_FALLBACK = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";
const SANS_FALLBACK = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const SERIF_FALLBACK = "Georgia, 'Times New Roman', serif";

const mono = (name: string) => `'${name}', ${MONO_FALLBACK}`;
const sans = (name: string) => `'${name}', ${SANS_FALLBACK}`;
const serif = (name: string) => `'${name}', ${SERIF_FALLBACK}`;

/* The glyph slope is a property of the file, not of `font-style`. This set is
   the one record of that truth; the posture law reads it. */
export const OBLIQUE_FAMILIES: ReadonlySet<string> = Object.freeze(new Set<string>());

export function familySlope(family: string): 'roman' | 'oblique' {
  return OBLIQUE_FAMILIES.has(family) ? 'oblique' : 'roman';
}

/* `weights` is the variable range declared in @font-face. `reserved` records
   the OFL Reserved Font Name constraint so a future subsetting change cannot
   ignore it silently. */
export const FONT_FAMILIES: Record<FontFamily, FontFace> = {
  'Source Sans 3':   { label: 'Source Sans 3',   category: 'sans',  stack: sans('Source Sans 3'),   weights: [200, 900], license: 'OFL-1.1', reserved: true },
  'Source Serif 4':  { label: 'Source Serif 4',  category: 'serif', stack: serif('Source Serif 4'),  weights: [200, 900], license: 'OFL-1.1', reserved: true },
  'Source Code Pro': { label: 'Source Code Pro', category: 'mono',  stack: mono('Source Code Pro'), weights: [200, 900], license: 'OFL-1.1', reserved: true },
  [BRAND_FAMILY]:    { label: BRAND_FAMILY,    category: 'mono',  stack: mono(BRAND_FAMILY),    weights: [200, 800],  license: 'OFL-1.1', reserved: true },
};

const codeAll = (family: FontFamily): Record<CodeRole, FontFamily> => ({
  keyword: family, string: family, fn: family, comment: family, type: family, constant: family,
});

/* The preset names all six roles plus the code sub-roles, and collapses them
   to its code face; a proportional serif in a code block would break the grid. */
export const TYPE_PRESETS = {
  source: {
    label: 'Source',
    note: 'Editorial',
    posture: 'editorial',
    fonts: { body: 'Source Sans 3', heading: 'Source Serif 4', caption: 'Source Code Pro', code: 'Source Code Pro', agent: 'Source Code Pro', prose: 'Source Serif 4' },
    code: codeAll('Source Code Pro'),
  },
} satisfies Record<TypePresetKey, TypePreset>;

export const DEFAULT_TYPE: TypeSelection = { preset: 'source' };

export function isFontFamily(value: unknown): value is FontFamily {
  return typeof value === 'string' && Object.hasOwn(FONT_FAMILIES, value);
}

export function isTypePreset(value: unknown): value is TypePresetKey {
  return typeof value === 'string' && Object.hasOwn(TYPE_PRESETS, value);
}

/* The preset a selection names. An absent or cleared (`null`, the reset marker
   in `merge.ts`) preset asks for the default one, so a layer may state only the
   role overrides it cares about while the merge keeps the preset from below. A
   stated name is still checked. */
function presetKey(selection: TypeInput | undefined): TypePresetKey {
  return selection?.preset ?? DEFAULT_TYPE.preset;
}

function requirePreset(selection: TypeInput | undefined): TypePreset {
  const key = presetKey(selection);
  const preset = (TYPE_PRESETS as Record<string, TypePreset>)[key];
  if (!preset) throw new Error(`Unknown type preset "${key}"`);
  return preset;
}

function requireFamily(family: FontFamily): FontFace {
  const face = FONT_FAMILIES[family];
  if (!face) throw new Error(`Unknown font family "${family}"`);
  return face;
}

/* Resolve a selection to the six role families. Overrides are per role so a
   preset stays a starting point, not a lock. A null override is the reset
   marker (`merge.ts`): that role returns to the preset's own face. */
export function resolveFonts(selection: TypeInput = DEFAULT_TYPE): Record<FontRole, FontFamily> {
  const preset = requirePreset(selection);
  const fonts: Record<FontRole, FontFamily> = { ...preset.fonts };
  const { concrete, reset } = splitResets(selection.overrides);
  assertResetKeys('families.overrides', 'role', FONT_ROLES, reset);
  for (const role of FONT_ROLES) {
    const value = concrete[role];
    if (value !== undefined) fonts[role] = value as FontFamily;
  }
  for (const role of FONT_ROLES) requireFamily(fonts[role]);
  return fonts;
}

/* The code faces come from the resolved code role. */
export function resolveCode(selection: TypeInput = DEFAULT_TYPE): Record<CodeRole, FontFamily> {
  const fonts = resolveFonts(selection);
  return codeAll(fonts.code);
}

/* Every face a preset can show, deduped. The preload reads the same registry as
   the resolver, so a new preset or role cannot be forgotten. */
export function presetFamilies(preset: TypePresetKey): FontFamily[] {
  const p = requirePreset({ preset });
  return [...new Set([...Object.values(p.fonts), ...Object.values(p.code)])];
}

export function allFamilies(): FontFamily[] {
  /* Brand is always on screen (header/footer), so preload covers it too. */
  return [...new Set([BRAND_FAMILY, ...Object.keys(TYPE_PRESETS).flatMap((preset) => presetFamilies(preset))])];
}

/* Start every bundled face after first paint. A switch then never swaps a
   fallback in; the registry stays the only list of what to load. */
let preloadStarted = false;
function loadFamilies(families: FontFamily[]): Promise<unknown> {
  const doc = (globalThis as { document?: Document }).document;
  if (doc?.fonts === undefined) return Promise.resolve();
  return Promise.all(families.map((family) => doc.fonts.load(`16px "${family}"`)));
}

export function preloadTypefaces(): Promise<void> {
  if (preloadStarted) return Promise.resolve();
  preloadStarted = true;
  return loadFamilies(allFamilies()).then(
    () => undefined,
    (error: unknown) => {
      /* A failed face must not latch the preload off: the next selection retries. */
      preloadStarted = false;
      console.error('fonts: typeface preload failed', error);
    },
  );
}

export function fontStack(family: FontFamily): string {
  return requireFamily(family).stack;
}

/* The single writer for the CSS font layer. `body` and `code` are the two
   groups the UI edits; `code` may be partial (missing sub-roles fall back to
   the code face). Tracking is not here: `scale.ts` owns it per role, from the
   same family category. */
export function fontVars(
  fonts: Record<FontRole, FontFamily>,
  code?: Partial<Record<CodeRole, FontFamily>>,
): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const role of FONT_ROLES) vars[`--font-${role}`] = fontStack(fonts[role]);
  vars['--font-brand'] = fontStack(BRAND_FAMILY);
  const codeMap = { ...codeAll(fonts.code), ...code };
  for (const role of CODE_ROLES) vars[`--font-code-${role}`] = fontStack(codeMap[role]);
  Object.assign(vars, typeCssVars());
  return vars;
}
