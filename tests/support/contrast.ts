/* Rendered contrast runtime for the WCAG gate. It measures the browser's
   paint stack, not CSS declarations: alpha layers, opacity, uniform gradient
   washes, and SVG fills/strokes are composited onto whatever sits behind.
   Anything that cannot be measured is reported (undecided), never silently
   treated as a pass. The same runtime serves WCAG 1.4.3 text contrast and
   WCAG 2.2 SC 1.4.11 non-text contrast (focus indicators, control boundaries,
   icons, and explicit art marks). */

export interface ContrastIssue {
  selector: string;
  kind: string;
  detail: string;
}

export interface NonTextReport {
  violations: ContrastIssue[];
  undecided: ContrastIssue[];
}

/* Injected during an audit so animations and transitions are frozen at a
   deterministic frame. Fonts are awaited separately by the caller. */
export const A11Y_FREEZE_CSS = `
*, *::before, *::after {
  animation: none !important;
  transition: none !important;
  scroll-behavior: auto !important;
}
`;

/* Browser source. It defines the contrast functions in the enclosing evaluate
   scope. `__name` is supplied by the caller for tsx/esbuild keepNames. */
export const CONTRAST_BROWSER_SOURCE = String.raw`
const contrastSvgNS = 'http://www.w3.org/2000/svg';
const contrastShape = /^(?:rect|circle|ellipse|polygon|polyline|path|line|text|tspan|use)$/;
const contrastCache = new Map();
let contrastCanvas = null;
const contrastOpCache = new Map();

function contrastRgba(value) {
  if (value == null) return null;
  const key = String(value).trim().toLowerCase();
  if (!key || key === 'none') return null;
  if (key === 'transparent') return [0, 0, 0, 0];
  if (contrastCache.has(key)) return contrastCache.get(key);
  const rgb = key.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/);
  if (rgb) {
    const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]) / (rgb[5] ? 100 : 1);
    const out = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), alpha];
    contrastCache.set(key, out);
    return out;
  }
  if (!contrastCanvas) contrastCanvas = document.createElement('canvas');
  const ctx = contrastCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  contrastCanvas.width = 1;
  contrastCanvas.height = 1;
  ctx.fillStyle = '#010203';
  ctx.fillStyle = key;
  if (ctx.fillStyle === '#010203' && key !== '#010203') return null;
  const probe = (base) => {
    ctx.globalCompositeOperation = 'copy';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1, 1);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = key;
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    return [data[0], data[1], data[2]];
  };
  const black = probe('#000000');
  const white = probe('#ffffff');
  let alpha = 1 - ((white[0] - black[0]) + (white[1] - black[1]) + (white[2] - black[2])) / 765;
  let out;
  if (alpha <= 0.004) out = [0, 0, 0, 0];
  else if (alpha >= 0.996) out = [black[0], black[1], black[2], 1];
  else out = [
    Math.max(0, Math.min(255, Math.round(black[0] / alpha))),
    Math.max(0, Math.min(255, Math.round(black[1] / alpha))),
    Math.max(0, Math.min(255, Math.round(black[2] / alpha))),
    Math.round(alpha * 1000) / 1000,
  ];
  contrastCache.set(key, out);
  return out;
}

function contrastLuminance(color) {
  const linear = (channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(color[0]) + 0.7152 * linear(color[1]) + 0.0722 * linear(color[2]);
}

function contrastRatio(a, b) {
  const [high, low] = [contrastLuminance(a), contrastLuminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

function contrastBlend(top, base) {
  const alpha = Math.max(0, Math.min(1, top[3]));
  return [
    top[0] * alpha + base[0] * (1 - alpha),
    top[1] * alpha + base[1] * (1 - alpha),
    top[2] * alpha + base[2] * (1 - alpha),
    1,
  ];
}

function contrastOpacity(el) {
  if (!el || el.nodeType !== 1) return 1;
  if (contrastOpCache.has(el)) return contrastOpCache.get(el);
  const own = Number(getComputedStyle(el).opacity);
  const value = (Number.isFinite(own) ? own : 1) * contrastOpacity(el.parentElement);
  const out = Number.isFinite(value) ? value : 1;
  contrastOpCache.set(el, out);
  return out;
}

function contrastSplitTop(value) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (ch === ',' && depth === 0) {
      parts.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(value.slice(start).trim());
  return parts.filter(Boolean);
}

function contrastColorTokens(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '#') {
      const match = text.slice(i).match(/^#[0-9a-f]{3,8}\b/i);
      if (match) { out.push(match[0]); i += match[0].length; continue; }
    }
    if (/[a-z]/i.test(ch)) {
      let j = i;
      while (j < text.length && /[a-z0-9-]/i.test(text[j])) j += 1;
      const word = text.slice(i, j);
      if (text[j] === '(') {
        let depth = 1;
        let k = j + 1;
        while (k < text.length && depth > 0) {
          if (text[k] === '(') depth += 1;
          else if (text[k] === ')') depth -= 1;
          k += 1;
        }
        const fn = word.toLowerCase();
        if (/^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)$/.test(fn)) out.push(text.slice(i, k));
        i = k;
        continue;
      }
      if (/^(?:transparent|white|black|red|blue|green|yellow|gray|grey)$/i.test(word)) out.push(word);
      i = j;
      continue;
    }
    i += 1;
  }
  return out;
}

function contrastSameColor(a, b) {
  return Math.abs(a[0] - b[0]) < 1 && Math.abs(a[1] - b[1]) < 1
    && Math.abs(a[2] - b[2]) < 1 && Math.abs(a[3] - b[3]) < 0.004;
}

/* A background-image is measurable when every layer is a gradient whose stops
   resolve to one colour (the engine's state wash). Multi-stop gradients or
   image URLs return null: the caller reports them as undecided. */
function contrastBackgroundLayers(style) {
  const image = style.backgroundImage;
  if (!image || image === 'none') return [];
  const layers = contrastSplitTop(image);
  const out = [];
  for (const layer of layers) {
    if (!/^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.test(layer)) return null;
    const open = layer.indexOf('(');
    const close = layer.lastIndexOf(')');
    if (open < 0 || close < open) return null;
    const args = contrastSplitTop(layer.slice(open + 1, close));
    const colors = [];
    for (const arg of args) {
      if (/^(?:to\s+|at\s+|in\s+|-?[\d.]+(?:deg|grad|rad|turn)\b|circle\b|ellipse\b|closest-|farthest-)/i.test(arg)) continue;
      const tokens = contrastColorTokens(arg);
      for (const token of tokens) {
        const color = contrastRgba(token);
        if (!color) return null;
        colors.push(color);
      }
    }
    if (colors.length === 0) return null;
    const uniform = colors.every((color) => contrastSameColor(color, colors[0]));
    if (!uniform) return null;
    out.push(colors[0]);
  }
  return out;
}

function contrastSvgPaint(node) {
  const style = getComputedStyle(node);
  if (style.display === 'none' || style.visibility === 'hidden') return [];
  if (style.mixBlendMode && style.mixBlendMode !== 'normal') return null;
  const resolve = (value) => (String(value).toLowerCase() === 'currentcolor' ? style.color : value);
  const paints = [];
  if (style.fill && style.fill !== 'none') {
    const color = contrastRgba(resolve(style.fill));
    if (!color) return null;
    const fillOpacity = Number(style.fillOpacity);
    paints.push([color[0], color[1], color[2], color[3] * (Number.isFinite(fillOpacity) ? fillOpacity : 1)]);
  }
  const strokeWidth = parseFloat(style.strokeWidth);
  if (style.stroke && style.stroke !== 'none' && Number.isFinite(strokeWidth) && strokeWidth > 0) {
    const color = contrastRgba(resolve(style.stroke));
    if (!color) return null;
    const strokeOpacity = Number(style.strokeOpacity);
    paints.push([color[0], color[1], color[2], color[3] * (Number.isFinite(strokeOpacity) ? strokeOpacity : 1)]);
  }
  return paints;
}

/* Every visible page-owned SVG is measured unless a control owns it (the icon
   probe) or it is a brand logotype. Freeform illustrations cannot opt out by
   omitting a marker attribute. */
function contrastIllustrationSvgs() {
  const out = [];
  for (const svg of document.querySelectorAll('svg')) {
    if (svg.namespaceURI !== contrastSvgNS || !contrastVisible(svg)) continue;
    /* A nested SVG is one part of its figure, not a second figure. */
    if (svg.parentElement?.closest('svg')) continue;
    if (svg.closest('button, a[href], summary, label, [role="button"], input, select, textarea')) continue;
    /* Diagrams and kit Shape canvases are component geometry with their own
       gates, not page-owned freeform illustration. */
    if (svg.closest('[data-diagram]') || svg.querySelector('[data-component]')) continue;
    if (svg.closest('.brand') || svg.classList.contains('brand-mark')) continue;
    /* Sprite <use> glyphs are icon assets, not freeform illustration marks. */
    if (svg.querySelector('use')) continue;
    if (!contrastSvgCandidates(svg).some((node) => node !== svg)) continue;
    out.push(svg);
  }
  return out;
}

/* Decorative SVG art can sit behind text while refusing hit tests. Read its
   painted geometry directly so pointer-events: none cannot hide it from the
   contrast floor. */
function contrastDecorativeSvgLayers(x, y, skipEl, sampled, ownerEl) {
  const point = new DOMPoint(x, y);
  const roots = new Set(contrastIllustrationSvgs());
  const shapes = 'path, rect, circle, ellipse, line, polyline, polygon, use';
  const out = [];
  for (const root of roots) {
    if (root.getClientRects().length === 0) continue;
    const box = root.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
    if (skipEl && (root === skipEl || skipEl.contains(root) || root.contains(skipEl))) continue;
    if (ownerEl && ownerEl.contains(root)) continue;
    for (const shape of root.querySelectorAll(shapes)) {
      if (sampled.has(shape) || !contrastShape.test(shape.tagName)) continue;
      const style = getComputedStyle(shape);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (shape.closest('defs, pattern, clipPath, mask') || shape.hasAttribute('data-chart-pattern')) continue;
      const ctm = typeof shape.getScreenCTM === 'function' ? shape.getScreenCTM() : null;
      const local = ctm ? point.matrixTransform(ctm.inverse()) : point;
      let hit = false;
      if (style.fill !== 'none' && typeof shape.isPointInFill === 'function') {
        try { hit = shape.isPointInFill(local); } catch { hit = false; }
      }
      if (!hit && style.stroke !== 'none' && parseFloat(style.strokeWidth) > 0
        && typeof shape.isPointInStroke === 'function') {
        try { hit = shape.isPointInStroke(local); } catch { hit = false; }
      }
      if (!hit) continue;
      const paints = contrastSvgPaint(shape);
      if (paints === null) return null;
      const opacity = contrastOpacity(shape);
      for (const paint of paints) {
        const effective = [paint[0], paint[1], paint[2], paint[3] * opacity];
        if (effective[3] > 0) out.push(effective);
      }
    }
  }
  return out;
}

function contrastBackdrop(x, y, skipEl, skipDecorativeArt, ownerEl) {
  const stack = document.elementsFromPoint(x, y);
  if (stack.length === 0) return null;
  const layers = [];
  const sampled = new Set();
  let opaqueNode = null;
  for (const node of stack) {
    if (node.nodeType !== 1) continue;
    if (skipEl && (node === skipEl || (skipEl.contains && skipEl.contains(node)))) continue;
    if (ownerEl && node !== ownerEl && ownerEl.contains && ownerEl.contains(node)) continue;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    if (style.mixBlendMode && style.mixBlendMode !== 'normal') return null;
    const decorativeArt = Boolean(skipDecorativeArt && node.closest && node.closest('[data-art]')
      && !node.closest('[data-contrast-mark]'));
    if (style.filter && style.filter !== 'none') {
      if (decorativeArt) continue;
      return null;
    }
    const opacity = contrastOpacity(node);
    const add = (color) => {
      if (!color) return;
      const effective = [color[0], color[1], color[2], color[3] * opacity];
      if (effective[3] > 0) layers.push(effective);
    };
    if (node.namespaceURI === contrastSvgNS) {
      if (!contrastShape.test(node.tagName)) continue;
      const paints = contrastSvgPaint(node);
      if (paints === null) return null;
      sampled.add(node);
      for (const paint of paints) add(paint);
      if (layers.length && layers[layers.length - 1][3] >= 1) { opaqueNode = node; break; }
      continue;
    }
    const images = contrastBackgroundLayers(style);
    if (images === null) {
      if (decorativeArt) continue;
      return null;
    }
    for (const imageColor of images) add(imageColor);
    const bg = contrastRgba(style.backgroundColor);
    if (bg === null) return null;
    add(bg);
    if (layers.length && layers[layers.length - 1][3] >= 1) { opaqueNode = node; break; }
  }
  const base = layers.length === 0
    ? [255, 255, 255, 1]
    : layers.reverse().reduce((below, layer) => contrastBlend(layer, below), [255, 255, 255, 1]);
  if (skipDecorativeArt) return base;
  /* An opaque layer on the measured element already paints above any sibling
     art, so that art cannot change the text contrast. */
  if (ownerEl && opaqueNode && ownerEl.contains(opaqueNode)) return base;
  const art = contrastDecorativeSvgLayers(x, y, skipEl, sampled, ownerEl);
  if (art === null) return null;
  return art.reduce((below, layer) => contrastBlend(layer, below), base);
}

function contrastMeasureText(el) {
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return null;
  if (style.mixBlendMode && style.mixBlendMode !== 'normal') return null;
  const isSvgText = el.namespaceURI === contrastSvgNS && /^(?:text|tspan)$/.test(el.tagName);
  const fg = contrastRgba(isSvgText ? style.fill : style.color);
  if (!fg) return null;
  const opacity = contrastOpacity(el);
  const boxes = [...el.getClientRects()].filter((box) => box.width > 0 && box.height > 0).slice(0, 4);
  if (boxes.length === 0) return null;
  let worst = Number.POSITIVE_INFINITY;
  for (const box of boxes) {
    const left = Math.max(0, box.left);
    const right = Math.min(innerWidth, box.right);
    const top = Math.max(0, box.top);
    const bottom = Math.min(innerHeight, box.bottom);
    if (right - left <= 0 || bottom - top <= 0) return null;
    const y = top + (bottom - top) / 2;
    const xs = right - left < 2
      ? [(left + right) / 2]
      : [left + 1, left + (right - left) * 0.25, (left + right) / 2, left + (right - left) * 0.75, right - 1];
    for (const x of xs) {
      const bg = contrastBackdrop(x, y, null, undefined, el);
      if (!bg) return null;
      const effective = contrastBlend([fg[0], fg[1], fg[2], fg[3] * opacity], bg);
      worst = Math.min(worst, contrastRatio(effective, bg));
    }
  }
  const size = parseFloat(style.fontSize);
  const bold = Number(style.fontWeight) >= 700;
  return { ratio: worst, floor: size >= 24 || (bold && size >= 18.66) ? 3 : 4.5 };
}

function contrastDirectText(el) {
  for (const node of el.childNodes) {
    if (node.nodeType === 3 && (node.nodeValue || '').trim().length > 0) return true;
  }
  return false;
}

function contrastRectsIntersect(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/* axe treats a separate decorative SVG sibling as no background at all. Return
   text that geometrically overlaps one so the paint probe always measures it. */
function contrastArtOverlappedText() {
  const art = contrastIllustrationSvgs()
    .map((root) => ({ root, rect: root.getBoundingClientRect() }));
  if (art.length === 0) return [];
  const selector = 'p, span, a, li, h1, h2, h3, h4, h5, h6, button, label, td, th, dt, dd, strong, em, code, small, summary, figcaption, blockquote';
  const out = [];
  for (const el of document.querySelectorAll(selector)) {
    if (el.closest('svg') || !contrastDirectText(el)) continue;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const boxes = [...el.getClientRects()].filter((box) => box.width > 0 && box.height > 0);
    if (boxes.length === 0) continue;
    const host = el.closest('a, button, label, summary, [role="button"]');
    const hit = art.some(({ root, rect }) => {
      if (el.contains(root) || root.contains(el)) return false;
      if (host && host.contains(root)) return false;
      return boxes.some((box) => contrastRectsIntersect(box, rect));
    });
    if (hit) out.push(el);
  }
  return out;
}

/* ── WCAG 2.2 SC 1.4.11 non-text contrast ─────────────────────────────── */
function contrastDescribe(el) {
  const tag = el.tagName.toLowerCase();
  const id = el.id ? '#' + el.id : '';
  const raw = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '');
  const classes = raw.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((name) => '.' + (window.CSS && CSS.escape ? CSS.escape(name) : name)).join('');
  const attrs = ['data-component', 'data-art-part', 'data-contrast-mark', 'data-diagram-node', 'data-type-part']
    .map((name) => {
      if (!el.hasAttribute(name)) return '';
      const value = el.getAttribute(name);
      return '[' + name + (value ? '="' + value + '"' : '') + ']';
    }).join('');
  return tag + id + classes + attrs;
}

function contrastVisible(el) {
  if (!el || el.nodeType !== 1) return false;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
  if (Number(style.opacity) === 0) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function contrastBringIntoView(el) {
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
}

function contrastSamplePoints(el, requireHit) {
  const rect = el.getBoundingClientRect();
  const left = Math.max(0, rect.left);
  const right = Math.min(innerWidth, rect.right);
  const top = Math.max(0, rect.top);
  const bottom = Math.min(innerHeight, rect.bottom);
  if (right < left || bottom < top) return [];
  if (right - left <= 0 && bottom - top <= 0 && rect.width === 0 && rect.height === 0) return [];
  const width = right - left;
  const height = bottom - top;
  const fractions = [
    [0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75],
    [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8],
  ];
  const points = fractions.map(([fx, fy]) => ({ x: left + width * fx, y: top + height * fy }));
  if (!requireHit) return points;
  const hits = points.filter(({ x, y }) => {
    const stack = document.elementsFromPoint(x, y);
    return stack.some((node) => node === el || (el.contains && el.contains(node))
      || (el.tagName === 'use' && node.namespaceURI === contrastSvgNS && el.ownerSVGElement && el.ownerSVGElement.contains(node))
      || (el.tagName === 'svg' && node.namespaceURI === contrastSvgNS && el.contains(node)));
  });
  return hits;
}

function contrastPushIssue(list, el, kind, detail) {
  const selector = el ? contrastDescribe(el) : 'unknown';
  const key = selector + '|' + kind + '|' + detail;
  if (!list.some((issue) => issue.key === key)) list.push({ key, selector, kind, detail });
}

function contrastCheckColor(el, colorText, opacityExtra, kind, points, skipEl, out, undecided) {
  const color = contrastRgba(colorText);
  if (!color) {
    contrastPushIssue(undecided, el, kind, 'unresolved colour ' + colorText);
    return 'undecided';
  }
  if (color[3] <= 0 || points.length === 0) return 'skip';
  const alpha = color[3] * opacityExtra * contrastOpacity(el);
  if (alpha <= 0.004) return 'skip';
  if (alpha < 0.15 && !(el.closest && el.closest('[data-contrast-mark]'))) return 'skip';
  let worst = Number.POSITIVE_INFINITY;
  for (const point of points) {
    const bg = contrastBackdrop(point.x, point.y, skipEl || null, true);
    if (!bg) {
      contrastPushIssue(undecided, el, kind, 'backdrop could not be sampled');
      return 'undecided';
    }
    const effective = contrastBlend([color[0], color[1], color[2], alpha], bg);
    worst = Math.min(worst, contrastRatio(effective, bg));
  }
  if (worst < 3) {
    contrastPushIssue(out, el, kind, worst.toFixed(2) + ':1 < 3:1');
    return 'fail';
  }
  return 'pass';
}

function contrastCheckSvgInk(el, out, undecided) {
  contrastBringIntoView(el);
  const style = getComputedStyle(el);
  let points = contrastSamplePoints(el, el.namespaceURI === contrastSvgNS && contrastShape.test(el.tagName) && el.tagName !== 'use');
  if (points.length === 0) points = contrastSamplePoints(el, false);
  if (points.length === 0) return;
  const fillOpacity = Number(style.fillOpacity);
  const strokeOpacity = Number(style.strokeOpacity);
  const paints = [];
  const failures = [];
  const undecidedPaints = [];
  /* The illustration is one figure: sibling shapes are not its backdrop.
     Skip the whole SVG root so nested layers composite only over the surface. */
  let skipRoot = el.namespaceURI === contrastSvgNS ? (el.closest('svg') || el) : el;
  if (el.namespaceURI === contrastSvgNS) {
    for (let parent = skipRoot.parentElement; parent; parent = parent.parentElement) {
      if (parent.namespaceURI === contrastSvgNS && parent.tagName.toLowerCase() === 'svg') skipRoot = parent;
    }
  }
  const checkPaint = (colorText, opacityExtra, kind) => {
    const localOut = [];
    const localUndecided = [];
    paints.push(contrastCheckColor(el, colorText, opacityExtra, kind, points, skipRoot, localOut, localUndecided));
    failures.push(...localOut);
    undecidedPaints.push(...localUndecided);
  };
  const fill = style.fill;
  if (fill && fill !== 'none') {
    checkPaint(fill, Number.isFinite(fillOpacity) ? fillOpacity : 1, 'svg-fill');
  }
  const stroke = style.stroke;
  const strokeWidth = parseFloat(style.strokeWidth);
  if (stroke && stroke !== 'none' && Number.isFinite(strokeWidth) && strokeWidth > 0) {
    checkPaint(stroke, Number.isFinite(strokeOpacity) ? strokeOpacity : 1, 'svg-stroke');
  }
  for (const issue of undecidedPaints) contrastPushIssue(undecided, el, issue.kind, issue.detail);
  /* One shape is one mark: a passing outline makes a decorative interior
     wash non-essential. Fail only when no paint holds the mark above 3:1. */
  if (paints.includes('pass')) return;
  for (const issue of failures) contrastPushIssue(out, el, issue.kind, issue.detail);
}

function contrastBorderPoints(el) {
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  const points = [];
  const sides = [
    ['borderTopWidth', 'borderTopStyle', 'borderTopColor', () => ({ x: rect.left + rect.width / 2, y: rect.top + parseFloat(style.borderTopWidth) / 2 })],
    ['borderRightWidth', 'borderRightStyle', 'borderRightColor', () => ({ x: rect.right - parseFloat(style.borderRightWidth) / 2, y: rect.top + rect.height / 2 })],
    ['borderBottomWidth', 'borderBottomStyle', 'borderBottomColor', () => ({ x: rect.left + rect.width / 2, y: rect.bottom - parseFloat(style.borderBottomWidth) / 2 })],
    ['borderLeftWidth', 'borderLeftStyle', 'borderLeftColor', () => ({ x: rect.left + parseFloat(style.borderLeftWidth) / 2, y: rect.top + rect.height / 2 })],
  ];
  const colors = [];
  for (const [widthKey, styleKey, colorKey, point] of sides) {
    const width = parseFloat(style[widthKey]);
    if (!(width > 0) || style[styleKey] === 'none' || style[styleKey] === 'hidden') continue;
    const color = style[colorKey];
    if (!colors.includes(color)) colors.push(color);
    points.push(point());
  }
  return { colors, points };
}

function contrastCheckBorder(el, out, undecided, kind) {
  const { colors } = contrastBorderPoints(el);
  if (colors.length === 0) return false;
  contrastBringIntoView(el);
  const points = contrastBorderPoints(el).points.filter((p) => p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight);
  if (points.length === 0) return true;
  for (const color of colors) {
    contrastCheckColor(el, color, 1, kind, points, el, out, undecided);
  }
  return true;
}

function contrastOutsidePoints(el) {
  const rect = el.getBoundingClientRect();
  const candidates = [
    { x: rect.left - 1, y: rect.top + rect.height / 2 },
    { x: rect.right + 1, y: rect.top + rect.height / 2 },
    { x: rect.left + rect.width / 2, y: rect.top - 1 },
    { x: rect.left + rect.width / 2, y: rect.bottom + 1 },
  ];
  return candidates.filter((p) => p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight);
}

function contrastCheckBackgroundBoundary(el, out, undecided, kind) {
  const style = getComputedStyle(el);
  const bg = contrastRgba(style.backgroundColor);
  if (!bg) {
    contrastPushIssue(undecided, el, kind, 'unresolved background colour ' + style.backgroundColor);
    return;
  }
  if (bg[3] <= 0) return;
  const images = contrastBackgroundLayers(style);
  if (images === null) {
    contrastPushIssue(undecided, el, kind, 'background image could not be measured');
    return;
  }
  contrastBringIntoView(el);
  let fill = bg;
  if (images.length > 0) {
    const top = images[images.length - 1];
    fill = [top[0], top[1], top[2], top[3] + bg[3] * (1 - top[3])];
  }
  const alpha = fill[3] * contrastOpacity(el);
  const points = contrastOutsidePoints(el);
  if (points.length === 0) return;
  let worst = Number.POSITIVE_INFINITY;
  for (const point of points) {
    const bgBehind = contrastBackdrop(point.x, point.y, el);
    if (!bgBehind) {
      contrastPushIssue(undecided, el, kind, 'backdrop could not be sampled');
      return;
    }
    const effective = contrastBlend([fill[0], fill[1], fill[2], alpha], bgBehind);
    worst = Math.min(worst, contrastRatio(effective, bgBehind));
  }
  if (worst < 3) contrastPushIssue(out, el, kind, worst.toFixed(2) + ':1 < 3:1');
}

function contrastSvgCandidates(root) {
  const nodes = [...root.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon, use')];
  if (root.matches && root.matches('svg, path, rect, circle, ellipse, line, polyline, polygon, use')) {
    nodes.unshift(root);
  }
  const seen = new Set();
  return nodes.filter((node) => {
    if (seen.has(node)) return false;
    seen.add(node);
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (node.closest('defs, pattern, clipPath, mask') || node.hasAttribute('data-chart-pattern')) return false;
    const paint = (style.fill && style.fill !== 'none' && style.fill !== 'rgba(0, 0, 0, 0)')
      || (style.stroke && style.stroke !== 'none' && parseFloat(style.strokeWidth) > 0 && style.stroke !== 'rgba(0, 0, 0, 0)');
    return Boolean(paint);
  });
}

function contrastSvgRootPaints(svg) {
  /* The Merlin mark is a logo/brand asset; SC 1.4.11 exempts logotypes. */
  if ([...svg.querySelectorAll('use')].some((use) => (use.getAttribute('href') || '').includes('merlin-mark'))) return [];
  const uses = [...svg.querySelectorAll('use')];
  if (uses.length > 0) return contrastVisible(svg) ? [svg] : [];
  const shapes = contrastSvgCandidates(svg).filter((node) => node !== svg);
  return shapes.length > 0 ? shapes : (contrastVisible(svg) ? [svg] : []);
}

function contrastElementHasVisibleContent(el) {
  if ((el.textContent || '').trim().length > 0) return true;
  return Boolean(el.querySelector && el.querySelector('svg, img, canvas, input, select, textarea'));
}

function contrastCheckArtMarks(out, undecided) {
  const roots = new Set();
  for (const el of document.querySelectorAll('[data-contrast-mark], [data-art] *')) {
    if (el.closest('[data-contrast-mark]')) roots.add(el.closest('[data-contrast-mark]'));
    const art = el.closest('[data-art]');
    if (art && el !== art) roots.add(el);
  }
  for (const svg of contrastIllustrationSvgs()) {
    if (svg.closest('[data-art-backdrop]')) continue;
    roots.add(svg);
  }
  for (const el of roots) {
    if (!contrastVisible(el)) continue;
    const marked = Boolean(el.closest('[data-contrast-mark]'));
    if (el.namespaceURI === contrastSvgNS) {
      if (el.tagName.toLowerCase() === 'use' && (el.getAttribute('href') || '').includes('merlin-mark')) continue;
      if (el.tagName.toLowerCase() === 'svg') {
        for (const ink of contrastSvgRootPaints(el)) contrastCheckSvgInk(ink, out, undecided);
      } else if (contrastShape.test(el.tagName)) {
        contrastCheckSvgInk(el, out, undecided);
      }
      continue;
    }
    if (marked) {
      const borderChecked = contrastCheckBorder(el, out, undecided, 'mark-border');
      if (!borderChecked) contrastCheckBackgroundBoundary(el, out, undecided, 'mark-fill');
      for (const node of contrastSvgCandidates(el)) {
        if (node.tagName.toLowerCase() === 'svg') {
          for (const ink of contrastSvgRootPaints(node)) contrastCheckSvgInk(ink, out, undecided);
        } else {
          contrastCheckSvgInk(node, out, undecided);
        }
      }
      continue;
    }
    if (el.closest('[data-art]')) {
      /* HTML containers under [data-art] are backdrop shapes unless marked;
         only an empty geometric primitive's border is a foreground mark. */
      if (el.childElementCount === 0 && (el.textContent || '').trim().length === 0) {
        contrastCheckBorder(el, out, undecided, 'art-border');
      }
    }
  }
}

function contrastCheckIcons(out, undecided) {
  const selector = 'a[href] svg, button svg, summary svg, [role="button"] svg, label svg';
  const seen = new Set();
  for (const svg of document.querySelectorAll(selector)) {
    if (seen.has(svg)) continue;
    seen.add(svg);
    if (!contrastVisible(svg)) continue;
    if (svg.parentElement && svg.parentElement.closest('svg')) continue;
    /* Logos are exempt from SC 1.4.11; diagram shape canvases are geometry,
       not control icons. */
    if (svg.closest('.brand') || svg.classList.contains('brand-mark')) continue;
    if (svg.closest('[data-diagram-node]')) continue;
    const host = svg.closest('button, [role="button"], a[href], summary, label, input, select, textarea');
    if (host && (host.disabled || host.getAttribute('aria-disabled') === 'true')) continue;
    for (const ink of contrastSvgRootPaints(svg)) contrastCheckSvgInk(ink, out, undecided);
  }
}

function contrastControlNeedsBoundary(el) {
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' && el.getAttribute('type') === 'range') return false;
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return true;
  if (['checkbox', 'radio', 'switch'].includes(el.getAttribute('role') || '')) return true;
  /* Buttons whose visible text or icon already identifies the control do not
     rely on their border for identification; an empty control does. */
  return !contrastElementHasVisibleContent(el);
}

function contrastCheckControls(out, undecided) {
  const selector = 'input:not([type="hidden"]), select, textarea, button, [role="button"], summary, [role="checkbox"], [role="radio"], [role="switch"]';
  for (const el of document.querySelectorAll(selector)) {
    if (!contrastVisible(el)) continue;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    if (!contrastControlNeedsBoundary(el)) continue;
    const borderChecked = contrastCheckBorder(el, out, undecided, 'control-border');
    if (!borderChecked) contrastCheckBackgroundBoundary(el, out, undecided, 'control-fill');
  }
}

function contrastParseBoxShadow(value) {
  if (!value || value === 'none') return [];
  return contrastColorTokens(value).map(contrastRgba).filter(Boolean).filter((color) => color[3] > 0);
}

function contrastCheckFocus(out, undecided) {
  const selector = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';
  const elements = [...document.querySelectorAll(selector)]
    .filter((el) => contrastVisible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
  for (const el of elements) {
    const before = getComputedStyle(el);
    const beforeState = {
      outline: before.outlineColor + '|' + before.outlineWidth + '|' + before.outlineStyle,
      shadow: before.boxShadow,
      border: before.borderTopColor + '|' + before.borderRightColor + '|' + before.borderBottomColor + '|' + before.borderLeftColor,
    };
    try { el.focus({ preventScroll: true }); } catch { continue; }
    if (document.activeElement !== el) continue;
    const after = getComputedStyle(el);
    const outlineWidth = parseFloat(after.outlineWidth);
    const outlineVisible = outlineWidth > 0 && after.outlineStyle !== 'none' && after.outlineStyle !== 'hidden';
    const outlineChanged = beforeState.outline !== after.outlineColor + '|' + after.outlineWidth + '|' + after.outlineStyle;
    const shadowChanged = after.boxShadow !== 'none' && after.boxShadow !== beforeState.shadow;
    const borderChanged = beforeState.border !== after.borderTopColor + '|' + after.borderRightColor + '|' + after.borderBottomColor + '|' + after.borderLeftColor;
    /* One focus indicator is enough: a high-contrast outline or border carries
       the state even when a translucent halo shadow is extra decoration. */
    let focusChecked = false;
    if (outlineVisible && outlineChanged) {
      contrastBringIntoView(el);
      const rect = el.getBoundingClientRect();
      const offset = parseFloat(after.outlineOffset) || 0;
      const width = outlineWidth;
      const center = offset >= 0 ? rect.right + offset + width / 2 : rect.right + offset - width / 2;
      const points = [
        { x: center, y: rect.top + rect.height / 2 },
        { x: rect.left + rect.width / 2, y: offset >= 0 ? rect.bottom + offset + width / 2 : rect.bottom + offset - width / 2 },
      ].filter((p) => p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight);
      contrastCheckColor(el, after.outlineColor, 1, 'focus-outline', points, offset >= 0 ? el : null, out, undecided);
      focusChecked = true;
    } else if (borderChanged) {
      contrastCheckBorder(el, out, undecided, 'focus-border');
      focusChecked = true;
    } else if (shadowChanged) {
      const rect = el.getBoundingClientRect();
      const points = [{ x: Math.min(innerWidth - 1, rect.right + 4), y: rect.top + rect.height / 2 }]
        .filter((p) => p.x >= 0 && p.y >= 0);
      for (const color of contrastParseBoxShadow(after.boxShadow)) {
        contrastCheckColor(el, 'rgba(' + color[0] + ',' + color[1] + ',' + color[2] + ',' + color[3] + ')', 1, 'focus-shadow', points, el, out, undecided);
      }
      focusChecked = true;
    }
    if (!focusChecked) {
      for (const child of el.querySelectorAll('*')) {
        const childStyle = getComputedStyle(child);
        const childWidth = parseFloat(childStyle.outlineWidth);
        if (!(childWidth > 0) || childStyle.outlineStyle === 'none' || childStyle.outlineStyle === 'hidden') continue;
        const childRect = child.getBoundingClientRect();
        const offset = parseFloat(childStyle.outlineOffset) || 0;
        const center = offset >= 0 ? childRect.right + offset + childWidth / 2 : childRect.right + offset - childWidth / 2;
        const points = [
          { x: center, y: childRect.top + childRect.height / 2 },
          { x: childRect.left + childRect.width / 2, y: offset >= 0 ? childRect.bottom + offset + childWidth / 2 : childRect.bottom + offset - childWidth / 2 },
        ].filter((p) => p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight);
        contrastCheckColor(child, childStyle.outlineColor, 1, 'focus-outline', points, offset >= 0 ? el : null, out, undecided);
      }
    }
  }
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

function contrastProbeNonText() {
  const violations = [];
  const undecided = [];
  const finish = (list) => list.map(({ selector, kind, detail }) => ({ selector, kind, detail }));
  contrastCheckControls(violations, undecided);
  contrastCheckIcons(violations, undecided);
  contrastCheckArtMarks(violations, undecided);
  contrastCheckFocus(violations, undecided);
  return { violations: finish(violations), undecided: finish(undecided) };
}
`;
