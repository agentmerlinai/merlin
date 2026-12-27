/* OKLCH solve. Out-of-gamut values clamp; every shade is one typed record so a
   palette entry cannot reach a consumer without its hex and its CSS string. */

export const SHADE_NAMES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
export const LIGHTNESS = [0.97, 0.93, 0.87, 0.78, 0.69, 0.60, 0.51, 0.43, 0.36, 0.29, 0.25];

export type Shade = {
  name: number;
  L: number;
  C: number;
  hue: number;
  hex: string;
  oklch: string;
};

export type OptimalShade = {
  L: number;
  C: number;
  hex: string;
  textColor: string;
  textCR: number;
  score: number;
};

export function chromaCurve(L: number, peakChroma: number, peakL: number): number {
  const spreadL = (0.97 - peakL) / 0.5692;
  const spreadD = (peakL - 0.25) / 0.7000;
  const spread = L >= peakL ? spreadL : spreadD;
  return peakChroma * Math.max(0, 1 - ((L - peakL) / spread) ** 2);
}

/**
 * Convert OKLCH to sRGB hex. Out-of-gamut values are silently clamped to [0,1].
 * Use `maxGamutChroma()` to find the gamut boundary before calling this if precision matters.
 */
export function oklchToHex(L: number, C: number, H: number): string {
  const hRad = H * Math.PI / 180;
  return oklabToHex([L, C * Math.cos(hRad), C * Math.sin(hRad)]);
}

function oklabToHex([L, a, b]: Oklab): string {
  const lp = L + 0.3963377774 * a + 0.2158037573 * b;
  const mp = L - 0.1055613458 * a - 0.0638541728 * b;
  const sp = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = lp ** 3, m = mp ** 3, s = sp ** 3;
  const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const B = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  const gamma = (x: number) => x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const toHex = (x: number) => Math.round(clamp(gamma(clamp(x))) * 255).toString(16).padStart(2, '0');
  return '#' + toHex(R) + toHex(G) + toHex(B);
}

export function oklchStr(L: number, C: number, H: number): string {
  return `oklch(${L.toFixed(2)} ${C.toFixed(3)} ${H})`;
}

/* OKLab coordinates of a resolved token value. Two forms reach a sheet: a
   six-digit hex (every ramp step) and an `oklch()` string (a theme that pins a
   value). Anything else is not a tone this solver can read, so the caller
   must report it instead of guessing. Alpha is ignored: it composites at
   paint, and the pairs this module measures are opaque by contract. */
export type Oklab = readonly [L: number, a: number, b: number];

const hexChannels = (hex: string): [number, number, number] | null => {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const digits = match[1] as string;
  return [
    parseInt(digits.slice(0, 2), 16) / 255,
    parseInt(digits.slice(2, 4), 16) / 255,
    parseInt(digits.slice(4, 6), 16) / 255,
  ];
};

const linearize = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/* sRGB -> OKLab. Ported from Björn Ottosson's reference matrices; the cube
   roots are the only nonlinear step. */
function channelsToOklab([r, g, b]: [number, number, number]): Oklab {
  const R = linearize(r);
  const G = linearize(g);
  const B = linearize(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

export function toOklab(value: string): Oklab | null {
  const hex = hexChannels(value);
  if (hex) return channelsToOklab(hex);
  const match = /^oklch\(\s*([0-9.]+)(%?)\s+([0-9.]+)\s+([0-9.]+)(?:\s*\/\s*[0-9.]+%?)?\s*\)$/i.exec(value.trim());
  if (!match) return null;
  const rawL = Number(match[1]);
  if (!Number.isFinite(rawL)) return null;
  const L = match[2] === '%' ? rawL / 100 : rawL;
  const C = Number(match[3]);
  const H = Number(match[4]);
  if (![L, C, H].every(Number.isFinite)) return null;
  const radians = H * Math.PI / 180;
  return [L, C * Math.cos(radians), C * Math.sin(radians)];
}

/* Perceptual distance between two resolved tones. OKLab is the space the
   engine solves in, so a floor here means the same thing on every hue. */
/* Blend two tones in OKLab: interpolating Cartesian a/b cannot rotate hue
   through the complementary side of the wheel, which `color-mix(in oklch)`
   does when the endpoints sit just past 180 degrees apart. `tint` is the
   weight of `ink` (0 = surface, 1 = ink). */
export function mixOklab(ink: string, surface: string, tint: number): string | null {
  const first = toOklab(ink);
  const second = toOklab(surface);
  if (!first || !second) return null;
  return oklabToHex([
    first[0] * tint + second[0] * (1 - tint),
    first[1] * tint + second[1] * (1 - tint),
    first[2] * tint + second[2] * (1 - tint),
  ]);
}

export function deltaEOk(a: string, b: string): number | null {
  const first = toOklab(a);
  const second = toOklab(b);
  if (!first || !second) return null;
  return Math.hypot(first[0] - second[0], first[1] - second[1], first[2] - second[2]);
}

export function deltaLOk(a: string, b: string): number | null {
  const first = toOklab(a);
  const second = toOklab(b);
  return first && second ? Math.abs(first[0] - second[0]) : null;
}

export function relativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const lin = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(hex1: string, hex2: string): number {
  const Y1 = relativeLuminance(hex1);
  const Y2 = relativeLuminance(hex2);
  return (Math.max(Y1, Y2) + 0.05) / (Math.min(Y1, Y2) + 0.05);
}

export function bestTextColor(bgHex: string): string {
  const Y = relativeLuminance(bgHex);
  return (1.05 / (Y + 0.05)) >= ((Y + 0.05) / 0.05) ? '#ffffff' : '#000000';
}

export function maxGamutChroma(L: number, hue: number): number {
  let lo = 0, hi = 0.4;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const hRad = hue * Math.PI / 180;
    const a = mid * Math.cos(hRad), b = mid * Math.sin(hRad);
    const lp = L + 0.3963377774 * a + 0.2158037573 * b;
    const mp = L - 0.1055613458 * a - 0.0638541728 * b;
    const sp = L - 0.0894841775 * a - 1.2914855480 * b;
    const l = lp ** 3, m = mp ** 3, s = sp ** 3;
    const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const B = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
    if (R >= -0.001 && R <= 1.001 && G >= -0.001 && G <= 1.001 && B >= -0.001 && B <= 1.001) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function trueMaxGamutChroma(hue: number): number {
  let max = 0;
  for (let L = 0.05; L <= 0.99; L += 0.01) max = Math.max(max, maxGamutChroma(L, hue));
  return max;
}

export function generateScale(hue: number, peakChromaFraction: number): Shade[] {
  let peakGamut = 0, peakL = 0.6;
  for (let L = 0.05; L <= 0.99; L += 0.01) {
    const c = maxGamutChroma(L, hue);
    if (c > peakGamut) { peakGamut = c; peakL = L; }
  }
  return SHADE_NAMES.map((name, i) => {
    const L = LIGHTNESS[i] ?? 0;
    const shadeGamut = maxGamutChroma(L, hue);
    const C = Math.min(chromaCurve(L, peakGamut * peakChromaFraction, peakL), shadeGamut * 0.98);
    const hex = oklchToHex(L, C, hue);
    return { name, L, C, hue, hex, oklch: oklchStr(L, C, hue) };
  });
}

/**
 * Find the most chromatic shade for `hue` where the chosen text color achieves
 * WCAG AA (4.5:1). Parameterized by surface background:
 *
 * - Light surfaces: search full L range — no upper cap, vibrancy first.
 * - Dark surfaces: floor the search at bgL + 0.18 so the shade is
 *   distinguishably lighter than the surface (prevents dark-on-dark invisibility).
 *
 * `forceWhiteText` — when true, evaluate contrast against white only. Use for
 * chromatic hues (e.g. purple) where white text is perceptually superior even
 * when black has marginally higher contrast ratio.
 *
 * `chromaFraction` scales the solve toward the role's chroma. 1 keeps the
 * today's fully saturated fill; 0 yields a neutral one. Without it an
 * achromatic brand would still ship a saturated CTA, which silently breaks the
 * chroma axis.
 *
 * Returns {L, C, hex, textColor, textCR, score} or null.
 */
export function computeOptimalShade(
  hue: number,
  bgHex: string,
  forceWhiteText = false,
  chromaFraction = 1,
): OptimalShade | null {
  const bgL = Math.cbrt(relativeLuminance(bgHex)); // OKLCH L ≈ ∛Y (achromatic approx)
  // Normal mode: comfort band that avoids peak-chroma extremes.
  //   Light: [0.60, bgL-0.15] — no near-black shades, no washed-out shades
  //   Dark:  [bgL+0.25, 0.97] — floor above surface so shade stands out
  // forceWhiteText: lower the floor so the search reaches darker shades where
  //   white text can actually achieve 4.5:1 (vibrant CTAs like primary purple).
  const lFloor = forceWhiteText ? 0.35 : (bgL < 0.5 ? bgL + 0.25 : 0.60);
  const lMax = bgL > 0.5 ? bgL - 0.15 : 0.97;

  let best: OptimalShade | null = null;
  for (let L = lFloor; L <= lMax; L += 0.005) {
    const C = maxGamutChroma(L, hue) * 0.98 * Math.min(1, Math.max(0, chromaFraction));
    const hex = oklchToHex(L, C, hue);
    const textColor = forceWhiteText ? '#ffffff' : bestTextColor(hex);
    const textCR = contrastRatio(hex, textColor);
    if (textCR < 4.5) continue;
    if (!best || C > best.score) best = { L, C, hex, textColor, textCR, score: C };
  }
  return best;
}
