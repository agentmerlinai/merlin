/* Runtime typefaces are untrusted input. A pack may ship a URL, but the family
   name and the source are validated before the browser sees them, and the
   FontFace API loads the file before the UI applies it. A failed face is a
   visible fallback, never a silent swap. */

export const FONT_FAMILY_NAME = /^[A-Za-z0-9 _-]{1,64}$/;
const WEIGHT = /^\d{3}(?: \d{3})?$/;
const STYLE = /^(?:normal|italic|oblique(?: -?\d+(?:\.\d+)?deg)?)$/;

function originOf(base) {
  try { return new URL(base).origin; } catch { return null; }
}

export function resolveFontUrl(url, { base } = {}) {
  if (typeof url !== 'string' || url.length === 0 || url.length > 2048) {
    throw new Error('font url: expected a non-empty string');
  }
  const fallback = base ?? globalThis.location?.href;
  let parsed;
  try { parsed = new URL(url, fallback); } catch { throw new Error(`font url: invalid "${url}"`); }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`font url: unsupported protocol "${parsed.protocol}"`);
  }
  if (parsed.protocol === 'http:' && parsed.origin !== originOf(fallback)) {
    throw new Error('font url: plain http is allowed only on the same origin');
  }
  return parsed.href;
}

export function validateFontFace(face, options = {}) {
  if (!face || typeof face !== 'object') throw new Error('font: expected { family, url }');
  if (!FONT_FAMILY_NAME.test(face.family ?? '')) throw new Error(`font family: invalid "${face.family}"`);
  const weight = face.weight ?? '100 900';
  if (!WEIGHT.test(String(weight))) throw new Error(`font weight: invalid "${weight}"`);
  const style = face.style ?? 'normal';
  if (!STYLE.test(String(style))) throw new Error(`font style: invalid "${style}"`);
  return {
    family: face.family,
    url: resolveFontUrl(face.url, options),
    weight: String(weight),
    style: String(style),
  };
}

export async function loadRuntimeFont(face, options = {}) {
  const valid = validateFontFace(face, options);
  if (typeof FontFace === 'undefined' || !globalThis.document?.fonts) {
    throw new Error('font: FontFace API unavailable');
  }
  const fontFace = new FontFace(valid.family, `url(${JSON.stringify(valid.url)})`, {
    weight: valid.weight,
    style: valid.style,
  });
  await fontFace.load();
  globalThis.document.fonts.add(fontFace);
  return valid.family;
}

export async function loadRuntimeFonts(faces = [], options = {}) {
  const loaded = [];
  const failed = [];
  for (const face of faces) {
    try {
      loaded.push(await loadRuntimeFont(face, options));
    } catch (error) {
      failed.push({ family: face?.family, reason: error.message });
    }
  }
  return { loaded, failed };
}
