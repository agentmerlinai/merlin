/* Role separation. Contrast asks whether a reader can see the ink; separation
   asks whether a reader can tell two roles apart. Both are properties of a
   pair, not of a value, so both are declared once and checked per theme and
   per mode.

   The engine solves six roles, but only one pair carries meaning without a
   text label: primary and accent. The diagram kit paints a node's fill with
   the role container and its border with the role ink, so those two families
   are the pair a drawing can mistake for one another. A theme may legitimately
   be one hue (Claude, ChatGPT); this report names that collapse instead of
   banning it. The drawing itself never relies on the pair: a diagram role also
   carries a channel (solid or dashed), so meaning survives every theme.

   The floor is perceptual distance in OKLab, the space the engine solves in.
   A just-noticeable difference is about 0.01; 0.02 is the point where a reader
   sees two tints as two tones without holding them side by side. */

import { deltaEOk, deltaLOk } from './oklch.ts';
import { CHART_SERIES_COUNT, CHART_SERIES_MIN_DISTINCTION } from './chart-palette.ts';

export const MIN_DISTINCTION = 0.02;

/* Every ordered chart slot is one categorical palette: a pair that collapses
   below the floor turns two series into one mark. */
const CHART_PAIRS = Array.from({ length: CHART_SERIES_COUNT }, (_, index) => `--chart-series-${String(index + 1)}`)
  .flatMap((a, index, all) => all.slice(index + 1).map((b) => ({ a, b, min: CHART_SERIES_MIN_DISTINCTION })));

/* The pairs the kit composes as one meaning axis, plus the compositions the
   diagram paints: a tile's fill against the band and the frame it sits on.
   Adding a pair here is a promise every theme must keep or declare. */
export const SEPARATION_PAIRS: ReadonlyArray<{ a: string; b: string; min: number }> = Object.freeze([
  { a: '--color-primary-container', b: '--color-accent-container', min: MIN_DISTINCTION },
  { a: '--color-primary-fg', b: '--color-accent-fg', min: MIN_DISTINCTION },
  /* A quiet tile is content: its fill must be seen inside the band it sits in. */
  { a: '--color-primary-quiet', b: '--surface-1', min: MIN_DISTINCTION },
  { a: '--color-accent-quiet', b: '--surface-1', min: MIN_DISTINCTION },
  /* The entry tile is its own mark beside the quiet tiles; it must read as a
     second surface, not as one of them. */
  { a: '--bg-deck', b: '--color-primary-quiet', min: MIN_DISTINCTION },
  /* A loud tile is content too; its container fill carries the highlight. */
  { a: '--color-primary-container', b: '--surface-1', min: MIN_DISTINCTION },
  { a: '--color-accent-container', b: '--surface-1', min: MIN_DISTINCTION },
  ...CHART_PAIRS,
]);

export type SeparationReading = {
  theme: string;
  a: string;
  b: string;
  aValue: string;
  bValue: string;
  deltaE: number;
  deltaL: number;
  min: number;
};

export type SeparationShortfall = {
  theme: string;
  a: string;
  b: string;
  deltaE: number;
  min: number;
};

export type SeparationUnmeasured = { theme: string; a: string; b: string; value: string };

export type ThemeSeparation = {
  /* The report's own reading. The gates apply the named theme exceptions, the
     same way the contrast gate does; `ok` alone is not the gate. */
  ok: boolean;
  readings: SeparationReading[];
  shortfalls: SeparationShortfall[];
  unmeasured: SeparationUnmeasured[];
};

const round = (value: number): number => Math.round(value * 1000) / 1000;

export function separationReport({
  semanticLight,
  semanticDark,
}: { semanticLight: Record<string, string>; semanticDark: Record<string, string> }): ThemeSeparation {
  const readings: SeparationReading[] = [];
  const shortfalls: SeparationShortfall[] = [];
  const unmeasured: SeparationUnmeasured[] = [];
  const themes: Array<[string, Record<string, string>]> = [['light', semanticLight], ['dark', semanticDark]];

  for (const [theme, semantic] of themes) {
    for (const { a, b, min } of SEPARATION_PAIRS) {
      const aValue = semantic[a];
      const bValue = semantic[b];
      if (aValue === undefined || bValue === undefined) {
        /* A missing member is contrast's job to name; separation stays quiet
           so one defect is reported by one gate. */
        continue;
      }
      const deltaE = deltaEOk(aValue, bValue);
      const deltaL = deltaLOk(aValue, bValue);
      if (deltaE === null || deltaL === null) {
        unmeasured.push({ theme, a, b, value: deltaE === null ? aValue : bValue });
        continue;
      }
      const reading = { theme, a, b, aValue, bValue, deltaE: round(deltaE), deltaL: round(deltaL), min };
      readings.push(reading);
      if (deltaE < min) shortfalls.push({ theme, a, b, deltaE: reading.deltaE, min });
    }
  }

  return { ok: shortfalls.length === 0 && unmeasured.length === 0, readings, shortfalls, unmeasured };
}
