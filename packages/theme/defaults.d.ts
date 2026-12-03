import type { TypeSelection } from './fonts';

export const DEFAULT_MOTION_INPUT: {
  durations: Record<'instant' | 'fast' | 'base' | 'slow', string>;
  easing: Record<'standard' | 'entrance' | 'exit', string>;
};

export const DEFAULT_AXIS_INPUT: {
  primaryHue: number;
  accentHue: number;
  roleHues: Record<string, number>;
  chroma: Record<string, number>;
  palette: Record<string, Record<string, string>>;
  families: TypeSelection;
  weights: Record<string, number>;
  scale: { roles: Record<string, unknown> };
  iconKit: string;
  radius: string | Record<string, unknown>;
  sizing: Record<string, unknown>;
  layout: Record<string, unknown>;
  elevation: Record<string, unknown>;
  states: Record<string, number>;
  semantic: Record<string, unknown>;
  components: Record<string, string>;
  motion: typeof DEFAULT_MOTION_INPUT;
};
