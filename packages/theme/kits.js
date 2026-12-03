/* Icon kits and corner styles are brand choices, but their vocabulary lives
   here so the studio, token generator, boot script, and sprite share one
   source. `sprite` is the id prefix the build writes; source markup never
   names a kit. */

export const ICON_KITS = {
  phosphor: { label: 'Phosphor', sprite: 'ph' },
  lucide: { label: 'Lucide', sprite: 'lx' },
  pixel: { label: 'Pixelarticons', sprite: 'px', shapeRendering: 'crispEdges' },
  'material-symbols': { label: 'Material Symbols', sprite: 'ms' },
};

export const ICON_KIT_KEYS = Object.keys(ICON_KITS);
export const DEFAULT_ICON_KIT = 'phosphor';
export const isIconKit = (value) => typeof value === 'string' && value in ICON_KITS;

/* A kit is a registry entry, not a component branch. The sprite prefix is the
   only build-time contract; the gate selector is derived from the same key, so
   a fourth kit never edits a component or a hand-written CSS list. */
export function registerIconKit({ key, label, sprite, shapeRendering } = {}) {
  if (typeof key !== 'string' || !/^[a-z][a-z0-9-]{1,23}$/.test(key)) {
    throw new Error(`icon kit key: invalid "${key}"`);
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

export function iconKitGateCss() {
  const selector = (key) => `:root[data-icon-kit="${key}"] .icon > use[data-kit="${key}"]`;
  const visible = ICON_KIT_KEYS.map(selector);
  visible.push(`:root:not([data-icon-kit]) .icon > use[data-kit="${DEFAULT_ICON_KIT}"]`);
  const lines = [
    '/* Generated from packages/theme/kits.js — do not edit manually */',
    '',
    '/* A kit switch is a paint change: one <use> per kit is present, the root',
    '   attribute reveals exactly one. */',
    '.icon > use[data-kit] { display: none; }',
    `${visible.join(',\n')} { display: inline; }`,
  ];
  for (const key of ICON_KIT_KEYS) {
    const kit = ICON_KITS[key];
    if (kit.shapeRendering) {
      lines.push(`${selector(key)} { shape-rendering: ${kit.shapeRendering}; }`);
    }
  }
  return lines.join('\n') + '\n';
}

export const RADIUS_KEYS = ['none', 'sm', 'md', 'lg', 'xl', 'full'];
/* The marker shape is not a scale step: at 6 px every component radius
   clamps to a circle, so each preset carries the shape directly. */
export const RADIUS_DOT_VAR = '--radius-dot';
export const RADIUS_VAR_KEYS = [...RADIUS_KEYS.map((key) => `--radius-${key}`), RADIUS_DOT_VAR];

/* Each style keeps the nesting rule (panel > well > plate) and owns `full`,
   so a sharp kit also squares its pills. Soft is the existing scale. `dot`
   shapes the rail marker: circle, sharp square, or rounded square. */
export const RADIUS_STYLES = {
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

export const RADIUS_STYLE_KEYS = Object.keys(RADIUS_STYLES);
export const DEFAULT_RADIUS_STYLE = 'soft';
export const isRadiusStyle = (value) => typeof value === 'string' && value in RADIUS_STYLES;

/* A preset is a shortcut; an object replaces any step and inherits the rest.
   The nesting rule is checked only for numeric values, so `var()`/`calc()`
   overrides stay legal. */
export function isRadiusScale(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function radiusNesting(scale) {
  const numeric = (value) => {
    const match = /^(\d+(?:\.\d+)?)px$/.exec(String(value).trim());
    return match ? Number(match[1]) : null;
  };
  const steps = ['none', 'sm', 'md', 'lg', 'xl'].map((key) => numeric(scale[key]));
  for (let i = 1; i < steps.length; i += 1) {
    if (steps[i] === null || steps[i - 1] === null) continue;
    if (steps[i] < steps[i - 1]) throw new Error('radius scale must grow: none <= sm <= md <= lg <= xl');
  }
}

function customRadiusVars(custom) {
  for (const key of Object.keys(custom)) {
    if (key !== 'scale' && key !== 'dot' && !RADIUS_PART_KEYS.includes(key)) {
      throw new Error(`radius: unknown key "${key}"`);
    }
  }
  for (const key of Object.keys(custom.scale ?? {})) {
    if (!RADIUS_KEYS.includes(key)) throw new Error(`radius.scale: unknown step "${key}"`);
  }
  const base = RADIUS_STYLES[DEFAULT_RADIUS_STYLE];
  const scale = {};
  for (const key of RADIUS_KEYS) {
    const value = custom.scale?.[key] ?? base.scale[key];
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
export function radiusVars(style = DEFAULT_RADIUS_STYLE) {
  if (isRadiusScale(style)) return customRadiusVars(style);
  const preset = RADIUS_STYLES[style];
  if (!preset) throw new Error(`Unknown radius style: ${style}`);
  return {
    ...Object.fromEntries(
      Object.entries(preset.scale).map(([key, value]) => [`--radius-${key}`, value])
    ),
    [RADIUS_DOT_VAR]: preset.dot,
  };
}

/* A part names a rung; the engine writes the var. A pack can re-shape a
   control without spending a raw length, so the scale stays one source. */
export const RADIUS_PARTS = Object.freeze({ control: 'md', field: 'md' });
export const RADIUS_PART_KEYS = Object.keys(RADIUS_PARTS);

export function radiusParts(style = DEFAULT_RADIUS_STYLE) {
  if (!isRadiusScale(style) && !RADIUS_STYLES[style]) {
    throw new Error(`Unknown radius style: ${style}`);
  }
  const parts = {};
  for (const part of RADIUS_PART_KEYS) {
    const rung = (isRadiusScale(style) ? style[part] : undefined) ?? RADIUS_PARTS[part];
    if (!RADIUS_KEYS.includes(rung)) {
      throw new Error(`radius.${part}: expected a rung (${RADIUS_KEYS.join(', ')})`);
    }
    parts[part] = rung;
  }
  return parts;
}
