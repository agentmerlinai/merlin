/* Merlin's fact namespace: one owner per value, projected from the theme
   engine and the kit manifest. The engine owns the envelope; this provider
   owns only `facts.merlin`. */

import type { Theme } from '@merlin/theme/tokens';
import type { KitManifest } from '@merlin/ui/contract';
import { AXIS_GROUPS, AXIS_SPEC, publicAxis } from '@merlin/theme/axis-spec';
import { DENSITY_RANGE, THEME_AXES, THEME_LAYERS } from '@merlin/theme/axes';
import {
  DEFAULT_RADIUS_STYLE,
  ICON_KITS,
  ICON_KIT_KEYS,
  ICON_NAMES,
  RADIUS_KEYS,
  RADIUS_STYLES,
  RADIUS_STYLE_KEYS,
} from '@merlin/theme/kits';
import { DEFAULT_PACK, PACK_KEYS, THEME_PACKS } from '@merlin/theme/packs';
import { CODE_ROLES, FONT_CATEGORIES, FONT_FAMILIES, FONT_ROLES, TYPE_PRESETS, familySlope } from '@merlin/theme/fonts';
import { TYPE_INTENTS, TYPE_VOICES } from '@merlin/theme/typography';
import { DESIGN_RULES } from '@merlin/theme/rules';
import { LAYER_ROLES } from '@merlin/theme/layers';
import { SYSTEM } from './system.ts';

export type Manifest = KitManifest;
export type Component = Manifest['components'][number];
export type ReadOrderEntry = { path: string; why: string };

export type BuildMerlinFactsInput = {
  theme: Theme;
  manifest: Manifest;
  scripts?: Record<string, string>;
  readOrder?: ReadOrderEntry[];
};

export function buildMerlinFacts({
  theme,
  manifest,
  scripts = {},
  readOrder,
}: BuildMerlinFactsInput) {
  return {
    theme,
    axes: {
      config: AXIS_SPEC.map(publicAxis),
      groups: AXIS_GROUPS,
      runtime: THEME_AXES,
      layers: THEME_LAYERS,
      density: DENSITY_RANGE,
    },
    rules: DESIGN_RULES,
    packs: PACK_KEYS.map((id) => {
      const pack = THEME_PACKS[id];
      if (!pack) throw new Error(`provider-merlin: unknown pack "${id}"`);
      return { id, label: pack.label, config: pack.config };
    }),
    defaultPack: DEFAULT_PACK,
    icons: { canonical: ICON_NAMES },
    fonts: {
      families: Object.entries(FONT_FAMILIES).map(([id, family]) => ({
        id,
        label: family.label,
        category: family.category,
        slope: familySlope(id),
        license: family.license,
      })),
      categories: FONT_CATEGORIES,
      roles: FONT_ROLES,
      codeRoles: CODE_ROLES,
      posture: theme.typography.posture,
      voices: TYPE_VOICES,
      styles: theme.typography.styles,
      intents: TYPE_INTENTS,
      presets: Object.entries(TYPE_PRESETS).map(([id, preset]) => ({
        id,
        label: preset.label,
        note: preset.note,
        posture: preset.posture,
        fonts: preset.fonts,
        code: preset.code,
      })),
    },
    iconKits: ICON_KIT_KEYS.map((id) => {
      const kit = ICON_KITS[id];
      if (!kit) throw new Error(`provider-merlin: unknown icon kit "${id}"`);
      return { ...kit, id };
    }),
    radius: {
      keys: RADIUS_KEYS,
      styles: RADIUS_STYLES,
      styleKeys: RADIUS_STYLE_KEYS,
      defaultStyle: DEFAULT_RADIUS_STYLE,
    },
    components: manifest.components,
    layers: LAYER_ROLES,
    grid: {
      className: 'grid',
      spanClass: 'grid-span-<n>',
      columns: theme.layout.columns,
      gapToken: '--grid-gap',
      stackBelow: theme.layout.stackBelow,
      breakpoints: theme.layout.breakpoints,
      responsive: theme.layout.responsive,
      measures: theme.measure,
    },
    repo: { scripts },
    system: readOrder === undefined ? SYSTEM : { ...SYSTEM, readOrder },
  };
}

export type MerlinFacts = ReturnType<typeof buildMerlinFacts>;
export type Axis = MerlinFacts['axes']['config'][number];
