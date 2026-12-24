/* Runtime typefaces are untrusted input. A pack may ship a URL, but the family
   name and the source are validated before the browser sees them, and the
   FontFace API loads the file before the UI applies it. A failed face is a
   visible fallback, never a silent swap. */

export type RuntimeFontOptions = { base?: string };
export type RuntimeFontInput = {
  family?: unknown;
  url?: unknown;
  weight?: unknown;
  style?: unknown;
};
export type ValidRuntimeFont = {
  family: string;
  url: string;
  weight: string;
  style: string;
};
export type RuntimeFontResult = {
  loaded: string[];
  failed: Array<{ family: unknown; reason: string }>;
};

export const FONT_FAMILY_NAME = /^[A-Za-z0-9 _-]{1,64}$/;
const WEIGHT = /^\d{3}(?: \d{3})?$/;
const STYLE = /^(?:normal|italic|oblique(?: -?\d+(?:\.\d+)?deg)?)$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function originOf(base: string): string | null {
  try { return new URL(base).origin; } catch { return null; }
}

export function resolveFontUrl(url: unknown, { base }: RuntimeFontOptions = {}): string {
  if (typeof url !== 'string' || url.length === 0 || url.length > 2048) {
    throw new Error('font url: expected a non-empty string');
  }
  const fallback = base ?? (globalThis as { location?: { href: string } }).location?.href;
  let parsed: URL;
  try { parsed = new URL(url, fallback); } catch { throw new Error(`font url: invalid "${url}"`); }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`font url: unsupported protocol "${parsed.protocol}"`);
  }
  if (parsed.protocol === 'http:' && parsed.origin !== originOf(fallback ?? '')) {
    throw new Error('font url: plain http is allowed only on the same origin');
  }
  return parsed.href;
}

export function validateFontFace(face: unknown, options: RuntimeFontOptions = {}): ValidRuntimeFont {
  if (!isRecord(face)) throw new Error('font: expected { family, url }');
  const family = face['family'];
  if (typeof family !== 'string' || !FONT_FAMILY_NAME.test(family)) {
    throw new Error(`font family: invalid "${typeof family === 'string' ? family : JSON.stringify(family)}"`);
  }
  const weight = face['weight'] ?? '100 900';
  if (typeof weight !== 'string' || !WEIGHT.test(weight)) {
    throw new Error(`font weight: invalid "${typeof weight === 'string' ? weight : JSON.stringify(weight)}"`);
  }
  const style = face['style'] ?? 'normal';
  if (typeof style !== 'string' || !STYLE.test(style)) {
    throw new Error(`font style: invalid "${typeof style === 'string' ? style : JSON.stringify(style)}"`);
  }
  return {
    family,
    url: resolveFontUrl(face['url'], options),
    weight,
    style,
  };
}

export async function loadRuntimeFont(face: unknown, options: RuntimeFontOptions = {}): Promise<string> {
  const valid = validateFontFace(face, options);
  const api = globalThis as {
    FontFace?: new (family: string, source: string, descriptors?: FontFaceDescriptors) => FontFace;
    document?: Document;
  };
  if (api.FontFace === undefined || api.document?.fonts === undefined) {
    throw new Error('font: FontFace API unavailable');
  }
  const fontFace = new api.FontFace(valid.family, `url(${JSON.stringify(valid.url)})`, {
    weight: valid.weight,
    style: valid.style,
  });
  await fontFace.load();
  (api.document.fonts as FontFaceSet & { add(face: FontFace): FontFaceSet }).add(fontFace);
  return valid.family;
}

export async function loadRuntimeFonts(
  faces: unknown[] = [],
  options: RuntimeFontOptions = {},
): Promise<RuntimeFontResult> {
  const loaded: string[] = [];
  const failed: Array<{ family: unknown; reason: string }> = [];
  for (const face of faces) {
    try {
      loaded.push(await loadRuntimeFont(face, options));
    } catch (error) {
      failed.push({
        family: isRecord(face) ? face['family'] : undefined,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { loaded, failed };
}
