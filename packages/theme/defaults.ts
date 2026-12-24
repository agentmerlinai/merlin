/* The one axis-input floor. Every consumer that needs "the default config"
   reads this map: pack resolution, the axis contract, the schema tests, and the
   generated agent docs. A value here must be a valid input to `computeTheme`.

   `motion` carries the resolved durations and curves, not the engine's
   `instant` list: `instant` is contract, not brand input. `families` carries a
   preset selection, not resolved faces: a resolved map is not an axis value. */

import { DEFAULT_THEME, DEFAULT_CHROMA, DEFAULT_MOTION } from './tokens.ts';
import type { MotionDurationKey, MotionEasingKey, ThemeConfig } from './tokens.ts';
import { DEFAULT_TYPE } from './fonts.ts';
import type { TypeSelection } from './fonts.ts';
import { DEFAULT_ICON_KIT, DEFAULT_RADIUS_STYLE } from './kits.ts';
import { DEFAULT_SIZING } from './sizing.ts';
import { DEFAULT_LAYOUT } from './layout.ts';
import { DEFAULT_MEASURE } from './measure.ts';
import { DEFAULT_SCALE, DEFAULT_FLUID_RANGE, DEFAULT_WEIGHTS } from './scale.ts';
import { DEFAULT_ELEVATION } from './elevation.ts';
import { DEFAULT_STATES } from './states.ts';

export type DefaultMotionInput = {
  durations: Record<MotionDurationKey, string>;
  easing: Record<MotionEasingKey, string>;
};

export type DefaultAxisInput = {
  primaryHue: number;
  accentHue: number;
  roleHues: Record<string, number>;
  chroma: Record<string, number>;
  palette: Record<string, Record<string, string>>;
  families: TypeSelection;
  weights: Record<string, number>;
  scale: { roles: Record<string, unknown>; range?: [string, string] };
  iconKit: string;
  radius: string | Record<string, unknown>;
  sizing: Record<string, unknown>;
  layout: Record<string, unknown>;
  measure: Record<string, string>;
  elevation: Record<string, unknown>;
  states: Record<string, number>;
  semantic: Record<string, unknown>;
  components: Record<string, string>;
  motion: DefaultMotionInput;
};

export const DEFAULT_MOTION_INPUT = Object.freeze({
  durations: DEFAULT_MOTION.durations,
  easing: DEFAULT_MOTION.easing,
});

export const DEFAULT_AXIS_INPUT = Object.freeze({
  primaryHue: DEFAULT_THEME.primaryHue,
  accentHue: DEFAULT_THEME.accentHue,
  roleHues: Object.freeze({}),
  chroma: DEFAULT_CHROMA,
  palette: Object.freeze({}),
  action: 'accent',
  families: DEFAULT_TYPE,
  weights: DEFAULT_WEIGHTS,
  scale: Object.freeze({ roles: DEFAULT_SCALE, range: DEFAULT_FLUID_RANGE }),
  iconKit: DEFAULT_ICON_KIT,
  radius: DEFAULT_RADIUS_STYLE,
  sizing: DEFAULT_SIZING,
  layout: DEFAULT_LAYOUT,
  measure: DEFAULT_MEASURE,
  elevation: DEFAULT_ELEVATION,
  states: DEFAULT_STATES,
  semantic: Object.freeze({}),
  components: Object.freeze({}),
  motion: DEFAULT_MOTION_INPUT,
} satisfies DefaultAxisInput & Pick<ThemeConfig, 'action'>);
