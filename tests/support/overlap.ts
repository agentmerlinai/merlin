/* The painted overlap law. Roles come from the DOM (`data-role`); the matrix
   and the z order come from the one engine table. The probe reads boxes, the
   hit test, and the focus reserve. It returns plain objects so the test can
   print a typed, actionable violation.

   The subject is a role root, not every element. That keeps the law precise:
   inline text, shadows, and a component's own internals are not layout. */

import { LAYER_ROLES } from '../../packages/theme/layers.ts';
import { kebab } from '../../packages/ui/contract.ts';
import { INTERACTIVE_SELECTOR } from './interaction.ts';

export interface OverlapOwner {
  role: string;
  layout: string;
  component: string;
  slot: string;
  path: string;
}

type Bounds = { l: number; t: number; r: number; b: number; w: number; h: number };
type PaintedBounds = Bounds & { worst: string | null };
type Intersection = { w: number; h: number; l: number; t: number };
type Overlap = { rule: 'layout.overlap'; a: OverlapOwner; b: OverlapOwner; overlap: Intersection };
type Escape = {
  rule: 'layout.escape';
  owner: OverlapOwner;
  box: Bounds;
  painted: PaintedBounds;
  worst: string | null;
  over: { l: number; t: number; r: number; b: number };
};
type Layer = { rule: 'layout.layer'; top: OverlapOwner; low: OverlapOwner; point: { x: number; y: number } };
type Occluded = { rule: 'layout.occluded'; target: OverlapOwner; covering: OverlapOwner };
type FocusHidden = { rule: 'chrome.focus-hidden'; reserve: number; head: number; owners: OverlapOwner[] };
type Inset = { rule: 'layout.inset'; owner: OverlapOwner; box: Bounds; inset: number };
export type OverlapViolation = Overlap | Escape | Layer | Occluded | FocusHidden | Inset;
export interface OverlapContext { page: string; viewport: string }

const ROLES = JSON.stringify(LAYER_ROLES);
const INTERACTIVE = JSON.stringify(INTERACTIVE_SELECTOR);

export const OVERLAP_PROBE = `(() => {
  const ROLES = ${ROLES};
  const INTERACTIVE = ${INTERACTIVE};
  const out = [];
  const roleKeys = Object.keys(ROLES);
  const may = (a, b) => {
    if (a === b) return false;
    return ROLES[a].overlaps.includes(b) || ROLES[b].overlaps.includes(a);
  };
  const cs = (el) => getComputedStyle(el);
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
  };
  const visible = (el) => {
    const s = cs(el);
    const r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) !== 0 &&
      r.width > 0 && r.height > 0;
  };
  const inViewport = (r) => r.b > 0 && r.r > 0 && r.t < innerHeight && r.l < innerWidth;
  const area = (a, b) => {
    const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
    const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    return w > 0.5 && h > 0.5 ? { w, h, l: Math.max(a.l, b.l), t: Math.max(a.t, b.t) } : null;
  };
  const label = (el) => {
    const tag = el.tagName.toLowerCase();
    const layout = el.dataset.layout ? '[data-layout="' + el.dataset.layout + '"]' : '';
    const component = el.dataset.component ? '[data-component="' + el.dataset.component + '"]' : '';
    const slot = el.dataset.slot ? ' slot=' + el.dataset.slot : '';
    return tag + layout + component + slot;
  };
  const owner = (el) => ({
    role: el.dataset.role || '',
    layout: el.dataset.layout || '',
    component: el.dataset.component || '',
    slot: el.dataset.slot || '',
    path: label(el),
  });
  const roleOf = (el) => el && el.closest ? el.closest('[data-role]') : null;
  const nested = (a, b) => a !== b && (a.contains(b) || b.contains(a));
  const clipped = (el, stop) => {
    for (let p = el.parentElement; p && p !== stop; p = p.parentElement) {
      const s = cs(p);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') return true;
    }
    return false;
  };
  /* The painted box a flow slot promised. Positioned descendants are overlays;
     a scrollport clips its own content, so neither can escape the slot. */
  const union = (root) => {
    const u = rect(root);
    u.worst = null;
    for (const el of root.querySelectorAll('*')) {
      const s = cs(el);
      if (s.position === 'absolute' || s.position === 'fixed') continue;
      if (el.closest('[data-role="art"]')) continue;
      /* A closed disclosure and a hidden node are not painted. Their client
         rects still report the intrinsic body, which would escape the slot. */
      if (el.closest('[hidden], details:not([open])')) continue;
      if (clipped(el, root)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      u.l = Math.min(u.l, r.left);
      u.t = Math.min(u.t, r.top);
      u.r = Math.max(u.r, r.right);
      u.b = Math.max(u.b, r.bottom);
      if (r.bottom > u.worstBottom || u.worstBottom === undefined) {
        u.worstBottom = r.bottom;
        u.worst = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/)[0] : '') + ' ' + Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
      }
    }
    return u;
  };

  const roots = [...document.querySelectorAll('[data-role]')].filter((el) => {
    if (!roleKeys.includes(el.dataset.role)) return false;
    if (!visible(el)) return false;
    const r = rect(el);
    return inViewport(r);
  }).map((el) => ({ el, role: el.dataset.role, box: rect(el) }));

  /* 1. A flow slot contains its painted descendants. */
  for (const subject of roots) {
    if (subject.role !== 'flow') continue;
    const u = union(subject.el);
    const b = subject.box;
    if (u.l < b.l - 1 || u.t < b.t - 1 || u.r > b.r + 1 || u.b > b.b + 1) {
      out.push({ rule: 'layout.escape', owner: owner(subject.el), box: b, painted: u, worst: u.worst, over: { l: b.l - u.l, t: b.t - u.t, r: u.r - b.r, b: u.b - b.b } });
    }
  }

  /* 2. Two role roots may not intersect unless the table allows it. */
  for (let i = 0; i < roots.length; i += 1) {
    for (let j = i + 1; j < roots.length; j += 1) {
      const a = roots[i];
      const b = roots[j];
      if (nested(a.el, b.el)) continue;
      if (!may(a.role, b.role)) {
        const hit = area(a.box, b.box);
        if (hit) out.push({ rule: 'layout.overlap', a: owner(a.el), b: owner(b.el), overlap: hit });
      }
    }
  }

  /* 3. An allowed intersection must paint the higher role on top. */
  for (let i = 0; i < roots.length; i += 1) {
    for (let j = i + 1; j < roots.length; j += 1) {
      const a = roots[i];
      const b = roots[j];
      if (nested(a.el, b.el)) continue;
      if (!may(a.role, b.role)) continue;
      if (a.role === 'art' || b.role === 'art' || a.role === 'transient' || b.role === 'transient') continue;
      const hit = area(a.box, b.box);
      if (!hit) continue;
      const top = ROLES[a.role].z > ROLES[b.role].z ? a : b;
      const low = top === a ? b : a;
      const node = document.elementFromPoint(hit.l + hit.w / 2, hit.t + hit.h / 2);
      if (node && low.el.contains(node) && !top.el.contains(node)) {
        out.push({ rule: 'layout.layer', top: owner(top.el), low: owner(low.el), point: { x: hit.l + hit.w / 2, y: hit.t + hit.h / 2 } });
      }
    }
  }

  /* 4. A chrome or floating box may not take a target it does not own. */
  for (const target of document.querySelectorAll(INTERACTIVE)) {
    if (!visible(target)) continue;
    if (target.closest('[inert]')) continue;
    const first = [...target.getClientRects()].find((r) => r.width > 0 && r.height > 0);
    if (!first || first.bottom < 0 || first.top > innerHeight) continue;
    const hit = document.elementFromPoint(first.left + first.width / 2, first.top + first.height / 2);
    if (!hit) continue;
    const hitRoot = roleOf(hit);
    const targetRoot = roleOf(target);
    if (!hitRoot || hitRoot === targetRoot) continue;
    if (hitRoot.contains(target)) continue;
    const hitRole = hitRoot.dataset.role;
    const targetRole = targetRoot ? targetRoot.dataset.role : 'flow';
    if (hitRole === 'transient' || targetRole === 'transient') continue;
    if (ROLES[hitRole].z > ROLES[targetRole].z) {
      out.push({ rule: 'layout.occluded', target: owner(target), covering: owner(hitRoot) });
    }
  }

  /* 5. The scroll container reserves the fixed head (WCAG 2.4.11). */
  const rootStyle = getComputedStyle(document.documentElement);
  const pad = parseFloat(rootStyle.scrollPaddingTop) || 0;
  const heads = roots.filter((r) => r.role === 'chrome' && ['fixed', 'sticky'].includes(cs(r.el).position) && r.box.t <= 1);
  const headBottom = Math.max(0, ...heads.map((r) => r.box.b));
  if (headBottom > 0 && pad + 1 < headBottom) {
    out.push({ rule: 'chrome.focus-hidden', reserve: pad, head: headBottom, owners: heads.map((r) => owner(r.el)) });
  }

  /* 6. A floating box keeps its inset and stays in the viewport. */
  for (const subject of roots) {
    if (subject.role !== 'floating') continue;
    const b = subject.box;
    const rawInset = cs(subject.el).getPropertyValue('--float-inset').trim();
    let inset = 0;
    if (rawInset) {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:' + rawInset;
      document.body.appendChild(probe);
      inset = probe.getBoundingClientRect().width;
      probe.remove();
    }
    if (!(inset > 0) || b.l < inset - 1 || b.r > innerWidth - inset + 1 || b.t < inset - 1 || b.b > innerHeight - inset + 1) {
      out.push({ rule: 'layout.inset', owner: owner(subject.el), box: b, inset });
    }
  }

  return out;
})()`;

export function ownerFile(owner: OverlapOwner): string {
  if (owner.layout) return `packages/ui/src/layouts/${owner.layout}.tsx`;
  if (owner.component) {
    return `packages/ui/src/components/${kebab(owner.component)}/${owner.component}.tsx`;
  }
  return '';
}

const box = (r: Bounds): string => `x=${Math.round(r.l)} y=${Math.round(r.t)} ${Math.round(r.w)}x${Math.round(r.h)}`;

export function formatOverlap(v: OverlapViolation, context: OverlapContext): string {
  const at = `  ${context.page} ${context.viewport}`;
  const who = (o: OverlapOwner): string => `  ${o.role.padEnd(9)} ${o.path}${o.layout || o.component ? `  ${ownerFile(o)}` : ''}`;
  if (v.rule === 'layout.overlap') {
    return `${v.rule}\n${at}\n${who(v.a)}\n${who(v.b)}\n  overlap ${Math.round(v.overlap.w)}x${Math.round(v.overlap.h)} at ${Math.round(v.overlap.l)},${Math.round(v.overlap.t)}\n  rule: roles may not intersect unless the layer table allows it\n  fix: give each box its own slot, or declare the higher box a role that may overlap`;
  }
  if (v.rule === 'layout.escape') {
    const o = v.over ? `  overflow l=${v.over.l.toFixed(1)} t=${v.over.t.toFixed(1)} r=${v.over.r.toFixed(1)} b=${v.over.b.toFixed(1)}\n  worst ${v.worst}\n` : '';
    return `${v.rule}\n${at}\n${who(v.owner)}\n  box ${box(v.box)}\n  painted ${box(v.painted)}\n${o}  rule: a flow slot contains its in-flow descendants\n  fix: give the slot its declared span, or reduce the child measure`;
  }
  if (v.rule === 'layout.layer') {
    return `${v.rule}\n${at}\n${who(v.top)}\n${who(v.low)}\n  rule: the higher layer must be the hit at the intersection\n  fix: read the role's layer token; do not raise a local z-index`;
  }
  if (v.rule === 'layout.occluded') {
    return `${v.rule}\n${at}\n${who(v.covering)}\n  target ${v.target.path}  ${ownerFile(v.target)}\n  rule: an overlay may not take a target it does not own\n  fix: move the target or the overlay, or add the shell inset`;
  }
  if (v.rule === 'chrome.focus-hidden') {
    return `${v.rule}\n${at}\n  scroll-padding-top ${v.reserve}px < head ${v.head}px\n  rule: the scroll container reserves the fixed head\n  fix: set scroll-padding-top from --chrome-h`;
  }
  if (v.rule === 'layout.inset') {
    return `${v.rule}\n${at}\n${who(v.owner)}\n  box ${box(v.box)}  inset ${v.inset}px\n  rule: a floating box keeps its inset\n  fix: set --float-inset and keep the box inside the viewport`;
  }
  /* Every declared rule has a branch above; this keeps an unknown payload
     printable instead of throwing inside the failure reporter. */
  const fallback = v as OverlapViolation;
  return `${fallback.rule}\n${at}\n  ${JSON.stringify(fallback)}`;
}
