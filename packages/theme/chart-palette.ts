/* Dedicated chart palette. A chart series is a categorical mark, never a UI
   status or text ink: aliasing role inks put error red on an ordinary lane and
   left seven slots sharing one lightness. Seven chromatic inks rotate around
   the brand hue outside the resolved status windows; slot 8 is the neutral ink.
   Every ink is solved against the mode's chart surface for the 3:1 floor, and
   every pair clears the pairwise perceptual floor. */

import {
  contrastRatio, deltaEOk, maxGamutChroma, mixOklab, oklchToHex, relativeLuminance,
} from './oklch.ts';
import { SEMANTIC_FIELDS, SEMANTIC_ROLES, angularDistance } from './semantic-fields.ts';

export const CHART_SERIES_COUNT = 8;
export const CHART_SERIES_MIN_DISTINCTION = 0.04;
export const CHART_SERIES_CONTRAST = 3;

const CHROMATIC_SLOTS = CHART_SERIES_COUNT - 1;
const HUE_MARGIN = 6;
const STATUS_CLEARANCE = 12;
const CHART_CHROMA = 0.14;
const GAMUT_SAFETY = 0.92;
const NEUTRAL_CHROMA = 0.02;
const NEUTRAL_SHIFT = 0.16;
/* Solve past the 3:1 floor so light marks read dark and dark marks read light:
   both modes would otherwise converge on the same midtone between the two
   surfaces. */
const SOLVE_TARGET = 4.55;

export type ChartMode = 'light' | 'dark';

export type ChartPaletteInput = {
  primaryHue: number;
  surface: string;
  mode: ChartMode;
  statusHues?: readonly number[];
};

const wrapHue = (hue: number): number => ((hue % 360) + 360) % 360;

/* A resolved status hue can sit anywhere in its window or be pinned by a
   theme; both the window and the pinned hue stay clear of chart hues. */
function allowedHues(statusHues: readonly number[]): number[] {
  const out: number[] = [];
  for (let hue = 0; hue < 360; hue += 1) {
    let allowed = true;
    for (const role of SEMANTIC_ROLES) {
      const [lo, hi] = SEMANTIC_FIELDS[role].window;
      if (hue >= lo - HUE_MARGIN && hue <= hi + HUE_MARGIN) { allowed = false; break; }
    }
    if (allowed && statusHues.some((resolved) => angularDistance(hue, resolved) < STATUS_CLEARANCE)) allowed = false;
    if (allowed) out.push(hue);
  }
  return out;
}

/* Seven slots spread along the allowed hue list, anchored at the closest
   allowed hue to the brand so slot 1 follows a re-hue. Forbidden windows widen
   the angular gaps instead of collapsing two slots onto one hue. */
function selectHues(primaryHue: number, statusHues: readonly number[]): number[] {
  const allowed = allowedHues(statusHues);
  if (allowed.length < CHROMATIC_SLOTS) throw new Error('chart palette: too few chromatic hues after status windows');
  let anchor = 0;
  let best = Infinity;
  allowed.forEach((hue, index) => {
    const distance = angularDistance(hue, primaryHue);
    if (distance < best - 1e-9 || (Math.abs(distance - best) < 1e-9 && hue < allowed[anchor]!)) {
      best = distance;
      anchor = index;
    }
  });
  const out: number[] = [];
  for (let slot = 0; slot < CHROMATIC_SLOTS; slot += 1) {
    const index = (anchor + Math.round((slot * allowed.length) / CHROMATIC_SLOTS)) % allowed.length;
    out.push(allowed[index]!);
  }
  return out;
}

const chromaAt = (lightness: number, hue: number): number =>
  Math.min(CHART_CHROMA, maxGamutChroma(lightness, hue) * GAMUT_SAFETY);

/* One common lightness per mode: solve the closest tone to the surface that
   still clears 3:1 for every chromatic slot. */
function solveLightness(surface: string, lightSurface: boolean, hues: readonly number[]): number {
  const meets = (lightness: number): boolean => hues.every((hue) =>
    contrastRatio(oklchToHex(lightness, chromaAt(lightness, hue), hue), surface) >= SOLVE_TARGET);
  let lo = 0.04;
  let hi = 0.96;
  if (!meets(lightSurface ? lo : hi)) {
    throw new Error(`chart palette: cannot reach ${String(CHART_SERIES_CONTRAST)}:1 against ${surface}`);
  }
  for (let step = 0; step < 36; step += 1) {
    const mid = (lo + hi) / 2;
    if (lightSurface) {
      if (meets(mid)) lo = mid; else hi = mid;
    } else if (meets(mid)) hi = mid; else lo = mid;
  }
  return lightSurface ? lo : hi;
}

function assertPalette(palette: readonly string[], surface: string): void {
  for (let i = 0; i < palette.length; i += 1) {
    const color = palette[i]!;
    const ratio = contrastRatio(color, surface);
    if (ratio < CHART_SERIES_CONTRAST) {
      throw new Error(`chart palette: series ${String(i + 1)} is ${ratio.toFixed(2)}:1 against ${surface}`);
    }
    for (let j = i + 1; j < palette.length; j += 1) {
      const distance = deltaEOk(color, palette[j]!);
      if (distance === null || distance < CHART_SERIES_MIN_DISTINCTION) {
        throw new Error(`chart palette: series ${String(i + 1)} and ${String(j + 1)} are ${String(distance)} apart`);
      }
    }
  }
}

export function chartPalette({ primaryHue, surface, statusHues = [] }: ChartPaletteInput): string[] {
  const resolvedSurface = /^#[0-9a-f]{6}$/i.test(surface) ? surface : mixOklab(surface, surface, 1);
  if (resolvedSurface === null) throw new Error(`chart palette: surface ${surface} is not a tone`);
  const hues = selectHues(wrapHue(primaryHue), statusHues);
  const lightSurface = relativeLuminance(resolvedSurface) > 0.5;
  const lightness = solveLightness(resolvedSurface, lightSurface, hues);
  const chromatic = hues.map((hue) => oklchToHex(lightness, chromaAt(lightness, hue), hue));
  const neutralLightness = lightSurface
    ? Math.max(0.12, lightness - NEUTRAL_SHIFT)
    : Math.min(0.97, lightness + NEUTRAL_SHIFT);
  const neutral = oklchToHex(
    neutralLightness,
    Math.min(NEUTRAL_CHROMA, maxGamutChroma(neutralLightness, primaryHue) * 0.5),
    wrapHue(primaryHue),
  );
  const palette = [...chromatic, neutral];
  assertPalette(palette, resolvedSurface);
  return palette;
}
