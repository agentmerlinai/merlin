/* A decorative icon prefixes the first line of a heading. The probe measures
   the painted glyph and the title cap height, not the SVG layout box: a kit's
   viewBox padding must not hide a tiny glyph. Expected painted size comes from
   the same metrics that normalize the sprite canvas. */
import { ICON_CANVAS, ICON_KITS, ICON_OPTICAL_KEYLINE } from '../../packages/theme/kits.ts';
import { ICON_METRICS } from '../../scripts/icon-kits/metrics.ts';

export interface PrefixIconSample {
  heading: string;
  symbol: string | null;
  boxRatio: number;
  inkRatio: number;
  offset: number;
  paintError: string | null;
}

export interface PrefixIconContext { page: string; viewport: string }

export const PREFIX_ICON_PROBE = `(async () => {
  const out = [];
  const cache = new Map();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const paintOnce = async (symbol) => {
    const size = 256;
    const outer = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + symbol.getAttribute('viewBox')
      + '" width="' + size + '" height="' + size + '" fill="currentColor" color="#000">' + symbol.innerHTML + '</svg>';
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(outer);
    await img.decode();
    const work = document.createElement('canvas');
    work.width = size;
    work.height = size;
    const wctx = work.getContext('2d');
    wctx.drawImage(img, 0, 0, size, size);
    const data = wctx.getImageData(0, 0, size, size).data;
    let minX = size, minY = size, maxX = -1, maxY = -1;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (data[(y * size + x) * 4 + 3] < 16) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (maxX < minX) throw new Error('zero ink at alpha>=16');
    return { top: minY / size, bottom: (maxY + 1) / size, w: (maxX - minX + 1) / size, h: (maxY - minY + 1) / size };
  };
  /* Cold decode under parallel load can paint blank; retry once, then fail loud.
     A silent full-box default makes inkRatio equal boxRatio and misdirects the fix. */
  const paint = async (symbol) => {
    let failure = 'zero ink at alpha>=16';
    for (let attempt = 0; attempt < 2; attempt++) {
      try { return { ...(await paintOnce(symbol)), error: null }; }
      catch (e) { failure = String(e && e.message ? e.message : e); }
    }
    return { top: 0, bottom: 1, w: 1, h: 1, error: symbol.id + ': ' + failure };
  };
  for (const heading of document.querySelectorAll('[data-type-part="title"]')) {
    const icon = [...heading.children].find((el) => el.getAttribute('aria-hidden') === 'true' && el.querySelector('svg'));
    if (!icon) continue;
    /* A plate is a painted marker with its own box, not a bare prefix glyph. */
    const iconStyle = getComputedStyle(icon);
    const painted = iconStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' && iconStyle.backgroundColor !== 'transparent';
    if (painted || parseFloat(iconStyle.borderTopWidth) > 0) continue;
    const svg = icon.querySelector('svg');
    const glyph = svg.getBoundingClientRect();
    const headingBox = heading.getBoundingClientRect();
    if (glyph.width <= 0 || glyph.height <= 0 || headingBox.width <= 0) continue;
    const cs = getComputedStyle(heading);
    const size = parseFloat(cs.fontSize);
    const line = parseFloat(cs.lineHeight) || size;
    ctx.font = cs.font;
    const cap = ctx.measureText('H').actualBoundingBoxAscent || size * 0.7;
    const use = [...svg.querySelectorAll('use')].find((el) => getComputedStyle(el).display !== 'none');
    const href = use ? (use.getAttribute('href') || use.getAttribute('xlink:href')) : null;
    const symbolId = href ? href.replace(/^#/, '') : null;
    const symbol = symbolId ? document.getElementById(symbolId) : null;
    let ink = { top: 0, bottom: 1, w: 1, h: 1, error: symbolId ? 'symbol not found: ' + symbolId : 'no use href on prefix svg' };
    if (symbol) {
      if (!cache.has(symbolId)) cache.set(symbolId, await paint(symbol));
      ink = cache.get(symbolId);
    }
    const inkTop = glyph.top + ink.top * glyph.height;
    const inkBottom = glyph.top + ink.bottom * glyph.height;
    const lineCentre = headingBox.top + (parseFloat(cs.paddingTop) || 0) + line / 2;
    out.push({
      heading: heading.textContent.trim().slice(0, 60),
      symbol: symbolId,
      boxRatio: +(glyph.height / cap).toFixed(3),
      inkRatio: +((inkBottom - inkTop) / cap).toFixed(3),
      offset: +(((inkTop + inkBottom) / 2 - lineCentre)).toFixed(1),
      paintError: ink.error,
    });
  }
  return out;
})()`;

const BOX_TARGET = ICON_OPTICAL_KEYLINE / ICON_CANVAS.activeFraction;

function expectedInk(symbol: string | null): number | null {
  if (!symbol) return null;
  const kit = Object.values(ICON_KITS).find((entry) => symbol.startsWith(`${entry.sprite}-`));
  if (!kit) return null;
  const key = Object.keys(ICON_KITS).find((k) => ICON_KITS[k]?.sprite === kit.sprite);
  const metrics = key ? ICON_METRICS[key] : undefined;
  const name = symbol.slice(kit.sprite.length + 1);
  const glyph = metrics?.glyphs[name];
  if (!metrics || !glyph) return null;
  return (glyph.ink.h / metrics.side) * ICON_OPTICAL_KEYLINE / metrics.keyline;
}

export function prefixIconFailures(samples: PrefixIconSample[], context: PrefixIconContext): string[] {
  const failures: string[] = [];
  for (const sample of samples) {
    const expected = expectedInk(sample.symbol);
    const badBox = Math.abs(sample.boxRatio - BOX_TARGET) > 0.08;
    const badInk = expected !== null && Math.abs(sample.inkRatio - expected) > Math.max(0.06, expected * 0.08);
    const badAlign = Math.abs(sample.offset) > 1.5;
    const badPaint = sample.paintError !== null;
    if (!badPaint && !badBox && !badInk && !badAlign) continue;
    const lines = [
      'heading.prefix',
      `  ${context.page} ${context.viewport}`,
      `  heading "${sample.heading}"${sample.symbol ? ` (${sample.symbol})` : ''}`,
    ];
    if (badBox) lines.push(`  icon box ${sample.boxRatio.toFixed(2)} cap (expected ${BOX_TARGET.toFixed(2)})`);
    if (badPaint) lines.push(`  painted ink unavailable: ${sample.paintError}`);
    if (!badPaint && badInk) lines.push(`  painted ink ${sample.inkRatio.toFixed(2)} cap (expected ${expected.toFixed(2)})`);
    if (!badPaint && badAlign) lines.push(`  first-line offset ${sample.offset.toFixed(1)}px (expected ±1.5px)`);
    lines.push(badPaint
      ? '  fix: restore the icon symbol/href or its paint; the probe could not measure painted ink'
      : '  fix: size the normalized icon canvas from the title cap height and anchor it to line one');
    failures.push(lines.join('\n'));
  }
  return failures;
}
