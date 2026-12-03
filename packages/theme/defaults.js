/* The one axis-input floor. Every consumer that needs "the default config"
   reads this map: pack resolution, the axis contract, the schema tests, and the
   generated agent docs. A value here must be a valid input to `computeTheme`.

   `motion` carries the resolved durations and curves, not the engine's
   `instant` list: `instant` is contract, not brand input. `families` carries a
   preset selection, not resolved faces: a resolved map is not an axis value. */

import { DEFAULT_THEME, DEFAULT_CHROMA, DEFAULT_MOTION } from './tokens.js';
import { DEFAULT_TYPE } from './fonts.js';
import { DEFAULT_ICON_KIT, DEFAULT_RADIUS_STYLE } from './kits.js';
import { DEFAULT_SIZING } from './sizing.js';
import { DEFAULT_LAYOUT } from './layout.js';
import { DEFAULT_SCALE, DEFAULT_WEIGHTS } from './scale.js';
import { DEFAULT_ELEVATION } from './elevation.js';
import { DEFAULT_STATES } from './states.js';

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
  scale: Object.freeze({ roles: DEFAULT_SCALE }),
  iconKit: DEFAULT_ICON_KIT,
  radius: DEFAULT_RADIUS_STYLE,
  sizing: DEFAULT_SIZING,
  layout: DEFAULT_LAYOUT,
  elevation: DEFAULT_ELEVATION,
  states: DEFAULT_STATES,
  semantic: Object.freeze({}),
  components: Object.freeze({}),
  motion: DEFAULT_MOTION_INPUT,
});
