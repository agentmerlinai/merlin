/* Generic layout spacing and painted-frame clearance. The probe reads public
   DOM geometry and computed styles, never a component selector list. Spacing
   roles resolve from the live token context inside each measured box, so a
   config or density change moves the expectation with the layout. */

export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface PerimeterViolation {
  rule: 'composition.inset';
  path: string;
  component: string | null;
  side: Side;
  clearance: number;
  text: string;
  box: { top: number; left: number; right: number; bottom: number };
}

export interface SpacingRoles {
  stack: number[];
  inline: number[];
  seam: number;
  grid: number;
}

export interface SpacingBox {
  tag: string;
  cls: string;
  display: string;
  flexDirection: string;
  top: number;
  bottom: number;
  marginTop: number;
  marginBottom: number;
  paddingTop: number;
  paddingBottom: number;
  borderTop: number;
  borderBottom: number;
  rowGap: string;
  columnGap: string;
  spacing: string | null;
  layout: string | null;
  clearance: string | null;
}

export interface SpacingContainer extends SpacingBox {
  roles: SpacingRoles;
  children: SpacingBox[];
}

export interface SpacingProbe {
  perimeter: PerimeterViolation[];
  containers: SpacingContainer[];
}

/* One probe returns the painted-perimeter law and the spacing-model snapshot.
   Keeping both in one browser pass means the route law pays no second visit. */
export const SPACING_PROBE = `(() => {
  const SIDES = ['top', 'right', 'bottom', 'left'];
  const px = (value) => parseFloat(value) || 0;
  const sideKey = (prop, side) => prop + side[0].toUpperCase() + side.slice(1);
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    if (el.closest('[hidden], details:not([open]), .sr-only')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const pathOf = (el) => {
    const tag = el.tagName.toLowerCase();
    const component = el.getAttribute('data-component');
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\\s+/)[0] : '';
    return tag + (component ? '[' + component + ']' : '') + (cls ? '.' + cls : '');
  };
  const boxOf = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      cls: typeof el.className === 'string' ? el.className : '',
      display: s.display,
      flexDirection: s.flexDirection,
      top: r.top, bottom: r.bottom,
      marginTop: px(s.marginBlockStart),
      marginBottom: px(s.marginBlockEnd),
      paddingTop: px(s.paddingBlockStart),
      paddingBottom: px(s.paddingBlockEnd),
      borderTop: px(s.borderBlockStartWidth),
      borderBottom: px(s.borderBlockEndWidth),
      rowGap: s.rowGap,
      columnGap: s.columnGap,
      spacing: el.dataset.spacing || null,
      layout: el.dataset.layout || null,
      clearance: el.dataset.clearance || null,
    };
  };

  /* Resolve spacing roles inside a box, not at the document root: a config or
     component scope can change density or the scale. */
  const roleValue = (host, name) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;height:1px;width:var(' + name + ');';
    host.appendChild(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return width;
  };
  const rolesOf = (host) => {
    const stack = ['xs', 'sm', 'md', 'lg', 'xl'].map((key) => roleValue(host, '--space-stack-' + key)).filter((v) => v > 0);
    const inline = ['xs', 'sm', 'md', 'lg'].map((key) => roleValue(host, '--space-inline-' + key)).filter((v) => v > 0);
    return {
      stack,
      inline,
      seam: roleValue(host, '--space-seam-lg'),
      grid: roleValue(host, '--grid-gap'),
    };
  };

  const perimeter = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue;
    const s = getComputedStyle(el);
    const border = Object.fromEntries(SIDES.map((side) => [side, px(s[sideKey('border', side) + 'Width'])]));
    const borderSides = SIDES.filter((side) => border[side] > 0).length;
    const outlineW = s.outlineStyle === 'none' ? 0 : px(s.outlineWidth);
    const tag = el.tagName.toLowerCase();
    const focusable = ['button', 'input', 'select', 'textarea', 'summary', 'a'].includes(tag);
    if (!(borderSides >= 3 || (outlineW > 0 && !focusable))) continue;
    const r = el.getBoundingClientRect();
    const outlineIn = outlineW > 0 ? Math.max(0, -px(s.outlineOffset)) : 0;
    const edge = {
      top: r.top + Math.max(border.top, outlineIn),
      left: r.left + Math.max(border.left, outlineIn),
      right: r.right - Math.max(border.right, outlineIn),
      bottom: r.bottom - Math.max(border.bottom, outlineIn),
    };
    /* Content that overflows the frame's scrollport is clipped at an edge by
       the scrollport; it is not a zero-inset placement. Content inside the
       frame is measured even when the frame owns the overflow container. */
    const frameInner = {
      top: r.top + border.top, left: r.left + border.left,
      right: r.right - border.right, bottom: r.bottom - border.bottom,
    };
    const overflowsFrame = (rect) => rect.left < frameInner.left - 0.5 || rect.right > frameInner.right + 0.5
      || rect.top < frameInner.top - 0.5 || rect.bottom > frameInner.bottom + 0.5;
    /* Intervening scrollports and clip boxes trim content to its visible rect.
       The inspected frame is the boundary, not a clipper: its own overflow
       must not hide its content from the law. */
    const clippedRect = (rect, start) => {
      let top = rect.top, left = rect.left, right = rect.right, bottom = rect.bottom;
      for (let p = start; p; p = p.parentElement) {
        const ps = getComputedStyle(p);
        const scrollX = ps.overflowX !== 'visible' && p.scrollWidth > p.clientWidth + 0.5;
        const scrollY = ps.overflowY !== 'visible' && p.scrollHeight > p.clientHeight + 0.5;
        if (scrollX || scrollY) return null;
        if (p === el) break;
        const clipX = ps.overflowX !== 'visible';
        const clipY = ps.overflowY !== 'visible';
        if (!clipX && !clipY) continue;
        const b = p.getBoundingClientRect();
        if (clipX) { left = Math.max(left, b.left); right = Math.min(right, b.right); }
        if (clipY) { top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
      }
      return { top, left, right, bottom };
    };
    const content = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      const parent = node.parentElement;
      if (!parent || !visible(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const raw of range.getClientRects()) {
        if (raw.width <= 0.5 || raw.height <= 0.5) continue;
        if (overflowsFrame(raw)) continue;
        const rect = clippedRect(raw, parent);
        if (!rect || rect.right - rect.left <= 0.5 || rect.bottom - rect.top <= 0.5) continue;
        content.push({ text: node.nodeValue.trim().slice(0, 48), ...rect });
      }
    }
    for (const media of el.querySelectorAll('img, canvas, video, iframe, [data-chart-mark]')) {
      if (!visible(media)) continue;
      const raw = media.getBoundingClientRect();
      if (overflowsFrame(raw)) continue;
      const rect = clippedRect(raw, media);
      if (!rect || rect.right - rect.left <= 0.5 || rect.bottom - rect.top <= 0.5) continue;
      const name = media.getAttribute('alt') || media.getAttribute('aria-label') || media.tagName.toLowerCase();
      content.push({ text: name.slice(0, 48), ...rect });
    }
    if (content.length === 0) continue;
    const clearance = {
      top: Math.min(...content.map((c) => c.top)) - edge.top,
      left: Math.min(...content.map((c) => c.left)) - edge.left,
      right: edge.right - Math.max(...content.map((c) => c.right)),
      bottom: edge.bottom - Math.max(...content.map((c) => c.bottom)),
    };
    for (const side of SIDES) {
      if (clearance[side] >= 0.5) continue;
      perimeter.push({
        rule: 'composition.inset',
        path: pathOf(el),
        component: el.getAttribute('data-component'),
        side,
        clearance: +clearance[side].toFixed(1),
        text: content[0].text,
        box: { top: +r.top.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) },
      });
    }
  }

  const childrenOf = (el) => [...el.children].flatMap((child) =>
    getComputedStyle(child).display === 'contents' ? childrenOf(child) : [child]);
  const containers = [...document.querySelectorAll('[data-spacing]')]
    .filter((el) => el.getClientRects().length > 0)
    .map((el) => ({
      ...boxOf(el),
      roles: rolesOf(el),
      children: childrenOf(el).filter((child) => child.getClientRects().length > 0).map(boxOf),
    }));
  return { perimeter, containers };
})()`;

export function formatPerimeter(found: PerimeterViolation, at: string): string {
  const who = found.component ? `${found.path} (${found.component})` : found.path;
  return `${at}: ${found.rule} ${who} ${found.side} sits ${found.clearance.toFixed(1)}px from the painted edge ("${found.text}")\n`
    + '  rule: rendered content clears the painted perimeter; an edge-sharing child declares surface="none"\n'
    + '  fix: add a declared inset to the owning frame or child, not a diagram-specific patch';
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;

/* The CSS collapse formula: largest positive plus most negative. */
function collapse(...margins: number[]): number {
  const positive = margins.filter((margin) => margin > 0);
  const negative = margins.filter((margin) => margin < 0);
  return (positive.length ? Math.max(...positive) : 0) + (negative.length ? Math.min(...negative) : 0);
}

export function spacingModelFailures(probe: SpacingProbe, at: string): string[] {
  const failures: string[] = [];
  for (const container of probe.containers) {
    const name = container.layout || container.cls.split(' ')[0] || container.tag;
    const gap = parseFloat(container.rowGap);
    const hasGap = Number.isFinite(gap) && gap > 0;
    const roles = [container.roles.grid, container.roles.seam, ...container.roles.stack].filter((value) => value > 0);
    const isRole = (value: number): boolean => roles.some((role) => near(role, value));
    if (container.spacing === 'gap') {
      if (!['flex', 'grid', 'inline-flex', 'inline-grid'].includes(container.display)) {
        failures.push(`${at}: gap layout ${name} is ${container.display}`);
      }
      const grid = container.display === 'grid' || container.display === 'inline-grid';
      const columnFlex = container.display.includes('flex') && container.flexDirection.startsWith('column');
      const rowFlex = container.display.includes('flex') && container.flexDirection.startsWith('row');
      const rowGap = grid || columnFlex ? parseFloat(container.rowGap) : 0;
      const colGap = grid || rowFlex ? parseFloat(container.columnGap) : 0;
      if (!(rowGap > 0 || colGap > 0)) {
        failures.push(`${at}: gap layout ${name} declares no active gap`);
      }
      if (rowGap > 0 && !isRole(rowGap)) {
        failures.push(`${at}: gap layout ${name} row gap ${container.rowGap} is not a rhythm role`);
      }
      if (colGap > 0 && !near(colGap, container.roles.grid)
        && !container.roles.inline.some((role) => near(role, colGap))) {
        failures.push(`${at}: gap layout ${name} column gap ${container.columnGap} is not a rhythm role`);
      }
      for (const child of container.children) {
        if (!near(child.marginTop, 0) || !near(child.marginBottom, 0)) {
          failures.push(`${at}: gap layout ${name} child ${child.tag} carries block margin ${child.marginTop}/${child.marginBottom}`);
        }
      }
      /* The role follows the relationship: a band line takes the seam; a pair
         without one takes a stack step. `spacing.roles`. */
      const classes = container.cls.split(' ');
      const bandFrame = ['PageFrame', 'Section'].includes(container.layout ?? '')
        || classes.includes('document-frame__main') || classes.includes('document-frame__flow');
      if (bandFrame) {
        for (let index = 1; index < container.children.length; index += 1) {
          const previous = container.children[index - 1];
          const next = container.children[index];
          const measured = next.top - previous.bottom;
          if (next.borderTop > 0 && !near(measured, container.roles.seam)) {
            failures.push(`${at}: ${name} gap before ${next.cls || next.tag} is ${measured.toFixed(1)}, not the seam ${container.roles.seam}`);
          }
          if (next.borderTop <= 0 && !container.roles.stack.some((role) => near(measured, role))) {
            failures.push(`${at}: ${name} gap before ${next.cls || next.tag} is ${measured.toFixed(1)}, not a stack role`);
          }
        }
      }
    } else if (container.spacing === 'collapse') {
      if (!['flow-root', 'block'].includes(container.display)) {
        failures.push(`${at}: collapse layout ${name} is ${container.display}`);
      }
      if (hasGap) failures.push(`${at}: collapse layout ${name} declares gap ${container.rowGap}`);
      for (const child of container.children) {
        for (const margin of [child.marginTop, child.marginBottom]) {
          if (margin > 0 && !isRole(margin)) {
            failures.push(`${at}: collapse layout ${name} child ${child.tag} margin ${margin} is not a rhythm role`);
          }
        }
      }
      for (let index = 1; index < container.children.length; index += 1) {
        const previous = container.children[index - 1];
        const next = container.children[index];
        const measured = next.top - previous.bottom;
        const collapsed = collapse(previous.marginBottom, next.marginTop);
        if (!near(measured, collapsed)) {
          failures.push(`${at}: collapse layout ${name} gap ${measured.toFixed(1)} is not collapsed ${collapsed.toFixed(1)}`);
        }
      }
      const first = container.children[0];
      const contentTop = container.top + container.borderTop + container.paddingTop;
      if (first && first.marginTop > 0 && first.top - first.marginTop < contentTop - 1) {
        failures.push(`${at}: collapse layout ${name} first margin escapes its flow root`);
      }
      const last = container.children.at(-1);
      const contentBottom = container.bottom - container.borderBottom - container.paddingBottom;
      if (last && last.marginBottom > 0 && last.bottom + last.marginBottom > contentBottom + 1) {
        failures.push(`${at}: collapse layout ${name} last margin escapes its flow root`);
      }
    }
    if (container.layout === 'PageHeader' && container.clearance !== 'self' && container.paddingTop > 0.5) {
      failures.push(`${at}: page header adds ${container.paddingTop}px of clearance`);
    }
    /* Boundaries belong to page bands, not to every bordered component. */
    if (container.layout === 'PageFrame' || container.layout === 'DocumentFrame') {
      for (let index = 1; index < container.children.length; index += 1) {
        const previous = container.children[index - 1];
        const next = container.children[index];
        const measured = next.top - previous.bottom;
        const boundary = hasGap ? gap : collapse(previous.marginBottom, next.marginTop);
        if (previous.borderBottom > 0 && next.borderTop > 0 && measured <= boundary + 1) {
          failures.push(`${at}: double boundary in ${name} (${previous.tag} to ${next.tag})`);
        }
      }
    }
  }
  return failures;
}
