/* One registry for every face the brand studio can apply. The registry is the
   single source for the CSS family names, fallback stacks, role and preset
   maps, and the tracking each heading category needs. The generator, the store,
   the panel and the boot script all read from here.

   Licensing: Monaspace, IBM Plex and Source carry Reserved Font Names. Their
   files are vendored unmodified from the distributor; do not subset or rename
   them locally. See ./fonts/licenses and ./fonts/sources.json. */

import { FONT_FAMILY_NAME } from './runtime-fonts.ts';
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
   rather than failing the lookup, which is how a pack stops owning the face. */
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

export type FontRegistration = {
  family?: string;
  category?: FontCategory;
  label?: string;
  weights?: number[];
  license?: string;
};

export const FONT_ROLES: FontRole[] = ['body', 'heading', 'caption', 'code', 'agent', 'prose'];
export const CODE_ROLES: CodeRole[] = ['keyword', 'string', 'fn', 'comment', 'type', 'constant'];

/* The complete CSS surface the brand can move. The boot script and the store
   clear the same list; a role added here cannot be forgotten by one side. */
export const FONT_VAR_KEYS: string[] = [
  ...FONT_ROLES.map((role) => `--font-${role}`),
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

/* The glyph slope is a property of the file, not of `font-style`. Monaspace
   Radon paints slanted glyphs while the CSS style stays `normal`, so a style
   check cannot see an oblique body copy. This set is the one record of that
   truth; the posture law reads it. */
export const OBLIQUE_FAMILIES: ReadonlySet<string> = Object.freeze(new Set(['MRadon']));

export function familySlope(family: string): 'roman' | 'oblique' {
  return OBLIQUE_FAMILIES.has(family) ? 'oblique' : 'roman';
}

/* `weights` is the variable range declared in @font-face. `reserved` records
   the OFL Reserved Font Name constraint so a future subsetting change cannot
   ignore it silently. */
export const FONT_FAMILIES: Record<FontFamily, FontFace> = {
  MNeon:    { label: 'Monaspace Neon',    category: 'mono',  stack: mono('MNeon'),    weights: [200, 800], license: 'OFL-1.1', reserved: true },
  MXenon:   { label: 'Monaspace Xenon',   category: 'mono',  stack: mono('MXenon'),   weights: [200, 800], license: 'OFL-1.1', reserved: true },
  MArgon:   { label: 'Monaspace Argon',   category: 'mono',  stack: mono('MArgon'),   weights: [200, 800], license: 'OFL-1.1', reserved: true },
  MKrypton: { label: 'Monaspace Krypton', category: 'mono',  stack: mono('MKrypton'), weights: [200, 800], license: 'OFL-1.1', reserved: true },
  MRadon:   { label: 'Monaspace Radon',   category: 'mono',  stack: mono('MRadon'),   weights: [200, 800], license: 'OFL-1.1', reserved: true },

  Geist:            { label: 'Geist',            category: 'sans',  stack: sans('Geist'),            weights: [100, 900], license: 'OFL-1.1', reserved: false },
  'Geist Mono':     { label: 'Geist Mono',       category: 'mono',  stack: mono('Geist Mono'),       weights: [100, 900], license: 'OFL-1.1', reserved: false },
  Newsreader:       { label: 'Newsreader',       category: 'serif', stack: serif('Newsreader'),      weights: [200, 800], license: 'OFL-1.1', reserved: false },

  'IBM Plex Sans':  { label: 'IBM Plex Sans',    category: 'sans',  stack: sans('IBM Plex Sans'),    weights: [100, 700], license: 'OFL-1.1', reserved: true },
  'IBM Plex Serif': { label: 'IBM Plex Serif',   category: 'serif', stack: serif('IBM Plex Serif'),  weights: [100, 700], license: 'OFL-1.1', reserved: true },
  'IBM Plex Mono':  { label: 'IBM Plex Mono',    category: 'mono',  stack: mono('IBM Plex Mono'),    weights: [100, 700], license: 'OFL-1.1', reserved: true },

  'Source Sans 3':   { label: 'Source Sans 3',   category: 'sans',  stack: sans('Source Sans 3'),   weights: [200, 900], license: 'OFL-1.1', reserved: true },
  'Source Serif 4':  { label: 'Source Serif 4',  category: 'serif', stack: serif('Source Serif 4'),  weights: [200, 900], license: 'OFL-1.1', reserved: true },
  'Source Code Pro': { label: 'Source Code Pro', category: 'mono',  stack: mono('Source Code Pro'), weights: [200, 900], license: 'OFL-1.1', reserved: true },

  'Atkinson Hyperlegible Next': { label: 'Atkinson Hyperlegible Next', category: 'sans',  stack: sans('Atkinson Hyperlegible Next'), weights: [200, 800], license: 'OFL-1.1', reserved: false },
  'Atkinson Hyperlegible Mono': { label: 'Atkinson Hyperlegible Mono', category: 'mono',  stack: mono('Atkinson Hyperlegible Mono'), weights: [200, 800], license: 'OFL-1.1', reserved: false },

  /* The Material family. Bundled so a pack that names Roboto ships the real
     face instead of substituting one. */
  Roboto:      { label: 'Roboto',      category: 'sans', stack: sans('Roboto'),      weights: [100, 900], license: 'OFL-1.1', reserved: false },
  'Roboto Mono': { label: 'Roboto Mono', category: 'mono', stack: mono('Roboto Mono'), weights: [100, 700], license: 'OFL-1.1', reserved: false },
};

const codeAll = (family: FontFamily): Record<CodeRole, FontFamily> => ({
  keyword: family, string: family, fn: family, comment: family, type: family, constant: family,
});

/* A preset names all six roles plus the code sub-roles. Monaspace is the only
   preset that mixes faces inside a code block: its families are metric-
   compatible, so syntax keeps alignment while the voice changes. Every other
   preset collapses the code sub-roles to its code face; a proportional serif
   in a code block would break the grid. Labels are display copy: the two
   compound names carry soft hyphens so the five-up phone tile can wrap them
   instead of painting over its neighbour. Selects and the summary ignore the
   hint because the character only renders at a line break. */
export const TYPE_PRESETS = {
  monaspace: {
    label: 'Mono\u00ADspace',
    note: 'Technical',
    posture: 'technical',
    fonts: { body: 'MNeon', heading: 'MXenon', caption: 'MArgon', code: 'MNeon', agent: 'MKrypton', prose: 'MArgon' },
    code: { keyword: 'MKrypton', string: 'MArgon', fn: 'MXenon', comment: 'MRadon', type: 'MNeon', constant: 'MArgon' },
  },
  geist: {
    label: 'Geist',
    note: 'Product',
    posture: 'editorial',
    fonts: { body: 'Geist', heading: 'Geist', caption: 'Geist Mono', code: 'Geist Mono', agent: 'Geist Mono', prose: 'Newsreader' },
    code: codeAll('Geist Mono'),
  },
  plex: {
    label: 'Plex',
    note: 'Engineered',
    posture: 'editorial',
    fonts: { body: 'IBM Plex Sans', heading: 'IBM Plex Serif', caption: 'IBM Plex Mono', code: 'IBM Plex Mono', agent: 'IBM Plex Mono', prose: 'IBM Plex Serif' },
    code: codeAll('IBM Plex Mono'),
  },
  source: {
    label: 'Source',
    note: 'Editorial',
    posture: 'editorial',
    fonts: { body: 'Source Sans 3', heading: 'Source Serif 4', caption: 'Source Code Pro', code: 'Source Code Pro', agent: 'Source Code Pro', prose: 'Source Serif 4' },
    code: codeAll('Source Code Pro'),
  },
  hyperlegible: {
    label: 'Hyper\u00ADlegible',
    note: 'Accessible',
    posture: 'editorial',
    fonts: { body: 'Atkinson Hyperlegible Next', heading: 'Atkinson Hyperlegible Next', caption: 'Atkinson Hyperlegible Mono', code: 'Atkinson Hyperlegible Mono', agent: 'Atkinson Hyperlegible Mono', prose: 'Newsreader' },
    code: codeAll('Atkinson Hyperlegible Mono'),
  },
  roboto: {
    label: 'Roboto',
    note: 'Material',
    posture: 'plain',
    fonts: { body: 'Roboto', heading: 'Roboto', caption: 'Roboto', code: 'Roboto Mono', agent: 'Roboto Mono', prose: 'Roboto' },
    code: codeAll('Roboto Mono'),
  },
} satisfies Record<TypePresetKey, TypePreset>;

export const DEFAULT_TYPE: TypeSelection = { preset: 'source' };

export function isFontFamily(value: unknown): value is FontFamily {
  return typeof value === 'string' && Object.hasOwn(FONT_FAMILIES, value);
}

const CATEGORY_BUILDER: Record<FontCategory, (name: string) => string> = { sans, serif, mono };

/* A brand that owns a licence supplies its own face. Registration is a
   definition-time act: the family enters the same registry the presets read,
   so `resolveFonts`, the preload, and the boot script see it without a second
   vocabulary. The file itself is loaded at runtime by `runtime-fonts.ts`. */
export function registerFontFamily({
  family,
  category,
  label,
  weights = [100, 900],
  license = 'supplied',
}: FontRegistration = {}): FontFamily {
  if (typeof family !== 'string' || !FONT_FAMILY_NAME.test(family)) {
    throw new Error(`font family: invalid "${String(family)}"`);
  }
  if (Object.hasOwn(FONT_FAMILIES, family)) throw new Error(`font family "${family}" is already registered`);
  if (category === undefined || !Object.hasOwn(FONT_CATEGORIES, category)) {
    throw new Error(`font family ${family}: unknown category "${String(category)}"`);
  }
  if (!Array.isArray(weights) || weights.length !== 2
    || weights.some((w) => !Number.isInteger(w) || w < 100 || w > 900)
    || (weights[0] ?? 0) > (weights[1] ?? 0)) {
    throw new Error(`font family ${family}: weights must be [min, max] between 100 and 900`);
  }
  FONT_FAMILIES[family] = {
    label: label?.trim() || family,
    category,
    stack: CATEGORY_BUILDER[category](family),
    weights: [weights[0] ?? 100, weights[1] ?? 900],
    license,
    reserved: false,
  };
  return family;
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

/* The code mix survives only while the preset owns the code role. Picking a
   different code face collapses the mix, because the metric contract is gone. */
export function resolveCode(selection: TypeInput = DEFAULT_TYPE): Record<CodeRole, FontFamily> {
  const preset = requirePreset(selection);
  const fonts = resolveFonts(selection);
  const { concrete } = splitResets(selection.overrides);
  if (presetKey(selection) === 'monaspace' && concrete['code'] === undefined) return { ...preset.code };
  return codeAll(fonts.code);
}

/* Every face a preset can show, deduped. The preload reads the same registry as
   the resolver, so a new preset or role cannot be forgotten. */
export function presetFamilies(preset: TypePresetKey): FontFamily[] {
  const p = requirePreset({ preset });
  return [...new Set([...Object.values(p.fonts), ...Object.values(p.code)])];
}

export function allFamilies(): FontFamily[] {
  return [...new Set(Object.keys(TYPE_PRESETS).flatMap((preset) => presetFamilies(preset)))];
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

/* The faces one preset needs. `selectPreset` applies the family immediately;
   the hero waits only for these faces before it measures the new boxes. */
export function loadPreset(preset: TypePresetKey): Promise<void> {
  return loadFamilies(presetFamilies(preset)).then(
    () => undefined,
    (error: unknown) => {
      console.error('fonts: typeface load failed', error);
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
  const codeMap = { ...codeAll(fonts.code), ...code };
  for (const role of CODE_ROLES) vars[`--font-code-${role}`] = fontStack(codeMap[role]);
  Object.assign(vars, typeCssVars());
  return vars;
}
