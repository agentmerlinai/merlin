/* The painted boundary law. A boundary is one line: a child that reaches its
   container's inner border edge may not paint a second band on the container's
   edge. Two 1px bands that touch read as one 2px rule, the defect the law
   forbids.

   The probe reads boxes and computed borders, never a selector list. Two
   severities decide what a doubled edge costs:
   - error: the child fills the container (reaches all four inner edges) and
     paints a band on a shared side. A sheet that fills a stack and adds its
     own bottom rule is this case, even when it paints one side.
   - warning: the child paints a band >=95% of the container's inner edge
     along that side without filling it. A band that stops short of a fill
     still doubles the edge. */

export type EdgeBand = [start: number, end: number];

export interface EdgeViolation {
  rule: 'composition.boundary';
  severity: 'error' | 'warning';
  side: 'top' | 'right' | 'bottom' | 'left';
  child: { path: string; band: EdgeBand };
  parent: { path: string; band: EdgeBand };
  union: number;
}

export interface EdgeContext { page: string; viewport: string }

export const EDGE_PROBE = `(() => {
  const SIDES = ['top', 'right', 'bottom', 'left'];
  const px = (value) => parseFloat(value) || 0;
  const key = (side) => 'border' + side[0].toUpperCase() + side.slice(1) + 'Width';
  /* The painted band on one side, in viewport coordinates. */
  const band = (rect, side, width) => {
    if (side === 'top') return [rect.top, rect.top + width];
    if (side === 'bottom') return [rect.bottom - width, rect.bottom];
    if (side === 'left') return [rect.left, rect.left + width];
    return [rect.right - width, rect.right];
  };
  const label = (el) => {
    const name = typeof el.className === 'string' ? el.className.trim().split(/\\s+/)[0] : '';
    return el.tagName.toLowerCase() + (name ? '.' + name : '');
  };
  /* A box paints nothing when it is hidden or has no client rect: a closed
     dialog lives in the DOM with a zero box at the origin. */
  const paints = (el) => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    if (el.getClientRects().length === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  };
  const subjects = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (!paints(el)) continue;
    const style = getComputedStyle(el);
    const widths = {};
    let strokes = 0;
    for (const side of SIDES) {
      widths[side] = px(style[key(side)]);
      if (widths[side] > 0) strokes += 1;
    }
    if (strokes > 0) subjects.push({ el, rect: el.getBoundingClientRect(), widths });
  }
  const out = [];
  for (const subject of subjects) {
    for (let node = subject.el.parentElement; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      const border = {};
      let strokes = 0;
      for (const side of SIDES) {
        border[side] = px(style[key(side)]);
        if (border[side] > 0) strokes += 1;
      }
      if (!strokes) continue;
      const rect = node.getBoundingClientRect();
      /* The container's padding box. A child that covers all four sides of it
         reaches the container's own border; a flush grid does not. */
      const inner = {
        top: rect.top + border.top,
        left: rect.left + border.left,
        right: rect.right - border.right,
        bottom: rect.bottom - border.bottom,
      };
      const r = subject.rect;
      const reaches = r.left <= inner.left + 0.5 && r.top <= inner.top + 0.5
        && r.right >= inner.right - 0.5 && r.bottom >= inner.bottom - 0.5;
      /* The painted band runs across the edge it doubles. Its coverage comes
         from the child box: a fill is the error tier, a full-width band that
         stops short of the fill is the warning tier. */
      const span = {
        top: (r.right - r.left) / Math.max(1, inner.right - inner.left),
        bottom: (r.right - r.left) / Math.max(1, inner.right - inner.left),
        left: (r.bottom - r.top) / Math.max(1, inner.bottom - inner.top),
        right: (r.bottom - r.top) / Math.max(1, inner.bottom - inner.top),
      };
      for (const side of SIDES) {
        if (!subject.widths[side] || !border[side]) continue;
        const childBand = band(r, side, subject.widths[side]);
        const parentBand = band(rect, side, border[side]);
        const touches = childBand[0] <= parentBand[1] + 0.5 && parentBand[0] <= childBand[1] + 0.5;
        if (!touches) continue;
        const severity = reaches ? 'error' : span[side] >= 0.95 ? 'warning' : null;
        if (!severity) continue;
        const union = Math.max(childBand[1], parentBand[1]) - Math.min(childBand[0], parentBand[0]);
        out.push({
          rule: 'composition.boundary',
          severity,
          side,
          child: { path: label(subject.el), band: childBand.map((n) => +n.toFixed(1)) },
          parent: { path: label(node), band: parentBand.map((n) => +n.toFixed(1)) },
          union: +union.toFixed(2),
        });
      }
    }
  }
  return out;
})()`;

export function formatEdge(v: EdgeViolation, context: EdgeContext): string {
  const band = (b: EdgeBand): string => `[${b[0].toFixed(1)}, ${b[1].toFixed(1)}]`;
  return `${v.rule} [${v.severity}]
  ${context.page} ${context.viewport}
  ${v.side.padEnd(6)} ${v.child.path}  ${band(v.child.band)}
  parent ${v.parent.path}  ${band(v.parent.band)}
  union ${v.union.toFixed(1)}px on one physical edge
  rule: one boundary paints one line; a child that reaches the inner edge owns no outer edge
  fix: drop the child's border on that side, or let the container own the edge`;
}
