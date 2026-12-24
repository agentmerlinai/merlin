/* Icon kits and corner styles are brand choices, but their vocabulary lives
   here so the studio, token generator, boot script, and sprite share one
   source. `sprite` is the id prefix the build writes; source markup never
   names a kit. */

export type IconKit = 'phosphor' | 'lucide' | 'pixel' | 'material-symbols' | (string & {});
export type RadiusStyle = 'soft' | 'sharp' | 'round';
export type RadiusKey = 'none' | 'sm' | 'md' | 'lg' | 'xl' | 'full';
export type RadiusPart = 'control' | 'field';

export type IconKitInfo = { label: string; sprite: string; shapeRendering?: string };

export type RadiusStyleInfo = {
  label: string;
  scale: Record<RadiusKey, string>;
  dot: string;
};

/* `null` on a rung is the reset marker (`merge.ts`): that corner returns to the
   preset it started from while the rest of the scale stays the reader's. */
export type RadiusScale = {
  scale?: Partial<Record<RadiusKey, string | null>>;
  dot?: string | null;
  control?: RadiusKey;
  field?: RadiusKey;
};

export type IconKitRegistration = {
  key?: string;
  label?: string;
  sprite?: string;
  shapeRendering?: string;
};

export const ICON_KITS: Record<IconKit, IconKitInfo> = {
  phosphor: { label: 'Phosphor', sprite: 'ph' },
  lucide: { label: 'Lucide', sprite: 'lx' },
  pixel: { label: 'Pixelarticons', sprite: 'px', shapeRendering: 'crispEdges' },
  'material-symbols': { label: 'Material Symbols', sprite: 'ms' },
};

export const ICON_KIT_KEYS: IconKit[] = Object.keys(ICON_KITS);
export const DEFAULT_ICON_KIT: IconKit = 'phosphor';
export const isIconKit = (value: unknown): value is IconKit =>
  typeof value === 'string' && value in ICON_KITS;

/* One optical canvas for every kit. Packs draw on different grids and padding;
   generated sprites rescale each kit so its largest keyline glyph fills the
   same active area. Consumers size one box and get one apparent size. */
export const ICON_CANVAS = Object.freeze({
  grid: 24,
  safe: 2,
  active: 20,
  activeFraction: 20 / 24,
});

/* Largest keyline glyph in cap heights. A square keyline is about 0.8–0.9 of
   the largest keyline, so it lands on the heading cap height instead of
   reading as a small ornament. */
export const ICON_OPTICAL_KEYLINE = 1.25;

/* The canonical glyph vocabulary. Source names one of these, never a kit
   symbol. Every kit must carry every name; the build asserts the match, so
   this list stays the design system's contract rather than the art's. */
export const ICON_NAMES: string[] = [
  'chat-circle',
  'sun',
  'moon',
  'monitor',
  'cube',
  'file-text',
  'notebook',
  'pencil-simple',
  'download-simple',
  'arrow-left',
  'arrow-right',
  'arrow-u-up-left',
  'arrow-u-up-right',
  'caret-down',
  'text-b',
  'text-italic',
  'text-underline',
  'list-numbers',
  'frame-corners',
  'robot',
  'hard-drive',
  'shield-check',
  'arrows-horizontal',
  'cursor',
  'user',
  'device-tablet',
  'device-mobile',
  'cpu',
  'plug',
  'key',
  'arrow-clockwise',
  'scroll',
  'database',
  'coins',
  'check',
  'x',
  'check-circle',
  'lightning',
  'signature',
  'paint-brush',
  'clock-countdown',
  'wifi-slash',
  'wrench',
  'puzzle-piece',
  'users-three',
  'folder-simple',
  'git-branch',
  'git-fork',
  'house',
  'magnifying-glass',
];

/* Fixed partner marks sit outside the kit pool: one sprite symbol and one
   viewBox across every kit, so a kit switch never touches them. */
export const MARKS = {
  github: { symbol: 'gh-logo', viewBox: '0 0 98 96' },
} as const;
export type MarkName = keyof typeof MARKS;
export const MARK_NAMES: MarkName[] = Object.keys(MARKS) as MarkName[];

/* A kit is a registry entry, not a component branch. The sprite prefix is the
   only build-time contract; the gate selector is derived from the same key, so
   a fourth kit never edits a component or a hand-written CSS list. */
export function registerIconKit({
  key,
  label,
  sprite,
  shapeRendering,
}: IconKitRegistration = {}): IconKit {
  if (typeof key !== 'string' || !/^[a-z][a-z0-9-]{1,23}$/.test(key)) {
    throw new Error(`icon kit key: invalid "${String(key)}"`);
  }
  if (typeof label !== 'string' || label.trim() === '') throw new Error(`icon kit ${key}: label required`);
  if (typeof sprite !== 'string' || !/^[a-z][a-z0-9]{0,3}$/.test(sprite)) {
    throw new Error(`icon kit ${key}: sprite prefix must be 1-4 lowercase letters`);
  }
  if (key in ICON_KITS) throw new Error(`icon kit ${key}: already registered`);
  if (Object.values(ICON_KITS).some((kit) => kit.sprite === sprite)) {
    throw new Error(`icon kit ${key}: sprite prefix "${sprite}" is taken`);
  }
  ICON_KITS[key] = { label, sprite, ...(shapeRendering ? { shapeRendering } : {}) };
  ICON_KIT_KEYS.push(key);
  return key;
}

export function iconKitGateCss(): string {
  const selector = (key: string) => `:root[data-icon-kit="${key}"] .icon > use[data-kit="${key}"]`;
  const visible = ICON_KIT_KEYS.map(selector);
  visible.push(`:root:not([data-icon-kit]) .icon > use[data-kit="${DEFAULT_ICON_KIT}"]`);
  const lines = [
    '/* Generated from packages/theme/kits.ts — do not edit manually */',
    '',
    '/* A kit switch is a paint change: one <use> per kit is present, the root',
    '   attribute reveals exactly one. */',
    '.icon > use[data-kit] { display: none; }',
    `${visible.join(',\n')} { display: inline; }`,
  ];
  for (const key of ICON_KIT_KEYS) {
    const kit = ICON_KITS[key];
    if (kit?.shapeRendering) {
      lines.push(`${selector(key)} { shape-rendering: ${kit.shapeRendering}; }`);
    }
  }
  return lines.join('\n') + '\n';
}

export const RADIUS_KEYS: RadiusKey[] = ['none', 'sm', 'md', 'lg', 'xl', 'full'];
/* The marker shape is not a scale step: at 6 px every component radius
   clamps to a circle, so each preset carries the shape directly. */
export const RADIUS_DOT_VAR = '--radius-dot';
export const RADIUS_VAR_KEYS: string[] = [...RADIUS_KEYS.map((key) => `--radius-${key}`), RADIUS_DOT_VAR];

/* Each style keeps the nesting rule (panel > well > plate) and owns `full`,
   so a sharp kit also squares its pills. Soft is the existing scale. `dot`
   shapes the rail marker: circle, sharp square, or rounded square. */
export const RADIUS_STYLES: Record<RadiusStyle, RadiusStyleInfo> = {
  soft: {
    label: 'Soft',
    scale: { none: '0', sm: '4px', md: '8px', lg: '12px', xl: '16px', full: '9999px' },
    dot: '50%',
  },
  sharp: {
    label: 'Sharp',
    scale: { none: '0', sm: '0', md: '2px', lg: '4px', xl: '6px', full: '2px' },
    dot: '0',
  },
  round: {
    label: 'Round',
    scale: { none: '0', sm: '8px', md: '14px', lg: '20px', xl: '28px', full: '9999px' },
    dot: '25%',
  },
};

export const RADIUS_STYLE_KEYS: RadiusStyle[] = Object.keys(RADIUS_STYLES) as RadiusStyle[];
export const DEFAULT_RADIUS_STYLE: RadiusStyle = 'soft';
export const isRadiusStyle = (value: unknown): value is RadiusStyle =>
  typeof value === 'string' && value in RADIUS_STYLES;

/* A preset is a shortcut; an object replaces any step and inherits the rest.
   The nesting rule is checked only for numeric values, so `var()`/`calc()`
   overrides stay legal. */
export function isRadiusScale(value: unknown): value is RadiusScale {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function radiusNesting(scale: Record<RadiusKey, string>): void {
  const numeric = (value: string): number | null => {
    const match = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
    return match ? Number(match[1]) : null;
  };
  const steps = (['none', 'sm', 'md', 'lg', 'xl'] as const).map((key) => numeric(scale[key]));
  for (let i = 1; i < steps.length; i += 1) {
    const previous = steps[i - 1];
    const current = steps[i];
    if (current === null || current === undefined || previous === null || previous === undefined) continue;
    if (current < previous) throw new Error('radius scale must grow: none <= sm <= md <= lg <= xl');
  }
}

function customRadiusVars(custom: RadiusScale): Record<string, string> {
  for (const key of Object.keys(custom)) {
    if (key !== 'scale' && key !== 'dot' && !RADIUS_PART_KEYS.includes(key as RadiusPart)) {
      throw new Error(`radius: unknown key "${key}"`);
    }
  }
  for (const key of Object.keys(custom.scale ?? {})) {
    if (!(RADIUS_KEYS as string[]).includes(key)) throw new Error(`radius.scale: unknown step "${key}"`);
  }
  const base = RADIUS_STYLES[DEFAULT_RADIUS_STYLE];
  const scale = {} as Record<RadiusKey, string>;
  for (const key of RADIUS_KEYS) {
    const stated = custom.scale?.[key] ?? undefined;
    const value = stated ?? base.scale[key];
    if (typeof value !== 'string' || value.trim() === '' || /[;{}]/.test(value)) {
      throw new Error(`radius.${key}: not a valid radius value`);
    }
    scale[key] = value;
  }
  radiusNesting(scale);
  return {
    ...Object.fromEntries(Object.entries(scale).map(([key, value]) => [`--radius-${key}`, value])),
    [RADIUS_DOT_VAR]: custom.dot ?? base.dot,
  };
}

/* An unknown style is a code error, not reader input: fail loudly. Stored
   brand values are validated separately and degrade to the default. */
export function radiusVars(style: string | RadiusScale = DEFAULT_RADIUS_STYLE): Record<string, string> {
  if (isRadiusScale(style)) return customRadiusVars(style);
  if (!isRadiusStyle(style)) throw new Error(`Unknown radius style: ${style}`);
  const preset = RADIUS_STYLES[style];
  return {
    ...Object.fromEntries(
      Object.entries(preset.scale).map(([key, value]) => [`--radius-${key}`, value]),
    ),
    [RADIUS_DOT_VAR]: preset.dot,
  };
}

/* A part names a rung; the engine writes the var. A pack can re-shape a
   control without spending a raw length, so the scale stays one source. */
export const RADIUS_PARTS: Readonly<Record<RadiusPart, RadiusKey>> = Object.freeze({ control: 'md', field: 'md' });
export const RADIUS_PART_KEYS: RadiusPart[] = Object.keys(RADIUS_PARTS) as RadiusPart[];

export function radiusParts(style: string | RadiusScale = DEFAULT_RADIUS_STYLE): Record<RadiusPart, RadiusKey> {
  if (!isRadiusScale(style) && !isRadiusStyle(style)) {
    throw new Error(`Unknown radius style: ${style}`);
  }
  const parts = {} as Record<RadiusPart, RadiusKey>;
  for (const part of RADIUS_PART_KEYS) {
    const rung = (isRadiusScale(style) ? style[part] : undefined) ?? RADIUS_PARTS[part];
    if (!(RADIUS_KEYS as string[]).includes(rung)) {
      throw new Error(`radius.${part}: expected a rung (${RADIUS_KEYS.join(', ')})`);
    }
    parts[part] = rung;
  }
  return parts;
}
