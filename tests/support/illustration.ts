/* Illustration composition law. A figure is a bounded grid cell: its body,
   badge, wash, link mark, and copy stay in their lanes, share one axis, hold
   the graphics grid, and clear every other cell. The page overlap law skips
   art; this probe reads the declared illustration markers instead. */

import { ILLUSTRATION_DETAILS } from '../../packages/ui/illustration-contract.ts';

export type IllustrationRule =
  | 'illustration.escape'
  | 'illustration.overlap'
  | 'illustration.order'
  | 'illustration.axis'
  | 'illustration.grid'
  | 'illustration.orientation'
  | 'illustration.text'
  | 'illustration.rank'
  | 'illustration.copy'
  | 'illustration.icon'
  | 'illustration.link'
  | 'illustration.wash'
  | 'illustration.balance'
  | 'illustration.detail';

export interface IllustrationViolation {
  rule: IllustrationRule;
  scene: string;
  part: string;
  detail: string;
}

export interface IllustrationContext { page: string; viewport: string }

export const ILLUSTRATION_PROBE = `(() => {
  const out = [];
  const TOL = 0.6;
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
  };
  const px = (value) => parseFloat(value) || 0;
  const borderX = (el, side) => px(getComputedStyle(el)[side === 'left' ? 'borderLeftWidth' : 'borderRightWidth']);
  const borderTop = (el) => px(getComputedStyle(el).borderTopWidth);
  const strokeX = (el, side) => {
    const r = rectOf(el);
    const w = borderX(el, side);
    return side === 'left' ? r.l + w / 2 : r.r - w / 2;
  };
  const topStrokeY = (el) => rectOf(el).t + borderTop(el) / 2;
  const centreX = (r) => (r.l + r.r) / 2;
  const centreY = (r) => (r.t + r.b) / 2;
  const visible = (el) => {
    if (!el) return false;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const overlap = (a, b) => {
    const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
    const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    return w > TOL && h > TOL ? { w, h } : null;
  };
  const within = (inner, outer, tol = TOL) => (
    inner.l >= outer.l - tol && inner.r <= outer.r + tol
    && inner.t >= outer.t - tol && inner.b <= outer.b + tol
  );
  const inside = (a, b) => a === b || a.contains(b) || b.contains(a);
  const ownerOf = (el) => el.closest('[data-art-part], [data-art-link], [data-illustration-rail]');
  const labelOf = (el) => {
    const owner = ownerOf(el);
    return el.getAttribute('data-art-part') || el.getAttribute('data-art-mark') || el.getAttribute('data-art-badge') || el.getAttribute('data-art-link')
      || owner?.getAttribute('data-art-part') || owner?.getAttribute('data-art-mark') || owner?.getAttribute('data-art-link') || el.tagName.toLowerCase();
  };
  const push = (rule, scene, part, detail) => out.push({ rule, scene, part, detail });
  const unitOf = (scene) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:var(--graphics-unit);block-size:var(--graphics-unit);pointer-events:none';
    scene.append(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return width > 0.01 ? width : 1;
  };
  const gridOf = (scene, unit) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:var(--illustration-grid);block-size:var(--illustration-grid);pointer-events:none';
    scene.append(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return width > 0.01 ? width : 4 * unit;
  };
  const transformBad = (el) => {
    const raw = getComputedStyle(el).transform;
    if (!raw || raw === 'none') return false;
    const m = new DOMMatrixReadOnly(raw);
    return Math.abs(m.a - 1) > 0.005 || Math.abs(m.d - 1) > 0.005
      || Math.abs(m.b) > 0.001 || Math.abs(m.c) > 0.001
      || Math.abs(m.e) > 0.001 || Math.abs(m.f) > 0.001;
  };
  const format = (value) => Math.round(value * 10) / 10;
  const checkCentre = (fail, name, routeX, arrowX) => {
    const drift = Math.abs(routeX - arrowX);
    if (drift > TOL) fail(name + ' drifts ' + format(drift) + 'px off its route');
  };
  const checkBypassPaint = (route, arrow, stacked, fail) => {
    if (!arrow) return;
    const colours = stacked
      ? [getComputedStyle(route).borderLeftColor]
      : ['bar', 'start', 'end'].map((part) => {
        const el = route.querySelector('[data-art-drop="' + part + '"]');
        if (!el) return '';
        const style = getComputedStyle(el);
        if (part === 'bar') return style.backgroundColor;
        return part === 'start' ? style.borderLeftColor : style.borderRightColor;
      });
    colours.push(getComputedStyle(arrow).backgroundColor);
    if (colours.some((colour) => !colour || colour === 'rgba(0, 0, 0, 0)')) {
      fail('bypass is missing a visible route or arrow paint');
      return;
    }
    if (new Set(colours).size !== 1) fail('bypass parts paint different colors: ' + colours.join(', '));
  };
  const checkBypassStacked = (route, fail) => {
    const arrow = route.querySelector('[data-art-bypass-arrow]');
    if (!visible(arrow)) {
      fail('stacked bypass is missing a visible arrowhead');
      return null;
    }
    checkCentre(fail, 'stacked arrowhead', strokeX(route, 'left'), centreX(rectOf(arrow)));
    return arrow;
  };
  const checkBypassJoin = (fail, name, drop, bar) => {
    const dropEdge = name === 'start' ? rectOf(drop).r : rectOf(drop).l;
    const barEdge = name === 'start' ? rectOf(bar).l : rectOf(bar).r;
    if (Math.abs(dropEdge - barEdge) > TOL) fail(name + ' route drop leaves a seam at the bar');
    if (Math.abs(topStrokeY(drop) - centreY(rectOf(bar))) > TOL) fail(name + ' route drop top border drifts from the bar centreline');
  };
  const checkBypassRoute = (route, fail) => {
    const bar = route.querySelector('[data-art-drop="bar"]');
    const start = route.querySelector('[data-art-drop="start"]');
    const end = route.querySelector('[data-art-drop="end"]');
    if (![bar, start, end].every(visible)) {
      fail('bypass route is missing a visible bar or drop');
      return null;
    }
    checkBypassJoin(fail, 'start', start, bar);
    checkBypassJoin(fail, 'end', end, bar);
    return { startK: start, endK: end };
  };
  const checkBypassArrow = (route, endK, fail) => {
    const arrow = route.querySelector('[data-art-bypass-arrow]');
    if (!visible(arrow)) {
      fail('bypass is missing a visible arrowhead');
      return null;
    }
    checkCentre(fail, 'arrowhead', strokeX(endK, 'right'), centreX(rectOf(arrow)));
    return arrow;
  };
  const pseudoHeight = (el, name) => {
    if (!el) return 0;
    const pseudo = getComputedStyle(el, name);
    if (pseudo.content === 'none' || pseudo.display === 'none') return 0;
    return px(pseudo.height);
  };
  const anchorGap = (part) => (
    pseudoHeight(part, '::before') + pseudoHeight(part.querySelector('[data-art-paint]'), '::before')
  );
  const checkBypassContact = (startK, coreArrow, flowBodies, fail) => {
    const nearest = (x) => flowBodies
      .map((body) => ({ body, box: rectOf(body) }))
      .sort((a, b) => Math.abs(centreX(a.box) - x) - Math.abs(centreX(b.box) - x))[0];
    const source = nearest(strokeX(startK, 'left'));
    const target = nearest(coreArrow ? centreX(rectOf(coreArrow)) : centreX(rectOf(startK)));
    const srcPart = source?.body.closest('[data-art-part]');
    const dstPart = target?.body.closest('[data-art-part]');
    if (!srcPart?.hasAttribute('data-art-bypass-anchor') || !dstPart?.hasAttribute('data-art-bypass-anchor')) {
      fail('bypass endpoints are not anchored to their figures');
      return;
    }
    const sourceReach = rectOf(startK).b + anchorGap(srcPart);
    if (Math.abs(sourceReach - source.box.t) > TOL) fail('bypass source drop does not reach its figure');
    if (coreArrow) {
      const targetReach = rectOf(coreArrow).b + anchorGap(dstPart);
      if (targetReach < target.box.t - TOL) fail('bypass arrow does not reach its figure');
      else if (targetReach > target.box.t + TOL) fail('bypass arrow enters its figure border');
      const expected = getComputedStyle(coreArrow).backgroundColor;
      const bridgeColours = (part) => [part, part.querySelector('[data-art-paint]')].filter(Boolean).flatMap((node) => {
        const pseudo = getComputedStyle(node, '::before');
        if (pseudo.content === 'none' || pseudo.display === 'none') return [];
        return [pseudo.backgroundColor];
      });
      if ([...bridgeColours(srcPart), ...bridgeColours(dstPart)].some((colour) => colour !== expected)) {
        fail('bypass anchor bridge paints a different color');
      }
    }
  };
  const DETAIL_ROLES = ${JSON.stringify(Object.fromEntries(Object.entries(ILLUSTRATION_DETAILS).map(([id, doc]) => [id, doc.owner])))};
  const DETAIL_OWNERS = {
    body: '[data-art-body]',
    figure: '[data-art-part]',
    hero: '[data-art-part][data-illustration-kind="hero"]',
    badge: '[data-art-badge]',
    draft: '[data-illustration-template="draft"]',
    page: '[data-illustration-template="page"]',
    link: '[data-art-link]',
    bypass: '[data-art-link-bypass]',
    milestone: '[data-art-mark-kind="milestone"]',
    threshold: '[data-art-mark-kind="threshold"]',
    horizon: '[data-art-mark-kind="horizon"]',
    epoch: '[data-art-mark-kind="epoch"]',
    axis: '[data-art-axis]',
    'future-axis': '[data-art-axis-future]',
  };
  for (const layout of document.querySelectorAll('[data-illustration-layout]')) {
    if (!visible(layout)) continue;
    const sceneEl = layout.closest('[data-art]') || layout;
    const scene = sceneEl.getAttribute('aria-label')?.trim().slice(0, 40) || sceneEl.id || 'illustration';
    const sceneBox = rectOf(sceneEl);
    const track = layout.querySelector('[data-illustration-track]') || layout;
    const trackBox = rectOf(track);
    const stage = layout.closest('[data-illustration-stage]') || layout;
    const unit = unitOf(sceneEl);
    const grid = gridOf(sceneEl, unit);
    const stacked = getComputedStyle(track).flexDirection === 'column';
    const parts = [...layout.querySelectorAll('[data-art-part]')].filter((el) => visible(el));
    const rails = [...layout.querySelectorAll('[data-illustration-rail]')].filter((el) => visible(el));
    const railPart = (el) => Boolean(el.closest('[data-illustration-rail]'));
    const flowParts = parts.filter((el) => !railPart(el));
    const allLinks = [...layout.querySelectorAll('[data-art-link]')].filter((el) => visible(el));
    const bypassLinks = allLinks.filter((el) => el.hasAttribute('data-art-link-bypass'));
    const flowLinks = allLinks.filter((el) => !el.hasAttribute('data-art-link-bypass'));
    const timelineMarks = [...layout.querySelectorAll('[data-art-mark]')].filter((el) => visible(el));

    /* 1. Every drawn mark and cell stays inside the scene and its own cell. */
    const allNodes = [...layout.querySelectorAll(
      '[data-art-part], [data-art-link], [data-art-mark], [data-art-mark-label], [data-art-mark-node], [data-art-body], [data-art-badge], [data-art-link-mark], [data-art-link-copy], [data-art-glyph], [data-art-text], [data-art-wash], [data-art-ornament], [data-art-detail], [data-art-bridge]'
    )].filter((el) => visible(el));
    for (const el of allNodes) {
      const box = rectOf(el);
      if (!within(box, sceneBox, 1)) {
        push('illustration.escape', scene, labelOf(el), 'leaves the scene bounds');
      }
    }
    for (const part of parts) {
      const partBox = rectOf(part);
      for (const node of part.querySelectorAll('[data-art-body], [data-art-badge], [data-art-wash], [data-art-ornament]')) {
        if (!visible(node)) continue;
        if (!within(rectOf(node), partBox)) {
          push('illustration.escape', scene, part.getAttribute('data-art-part') || 'figure', node.getAttribute('data-art-badge') !== null ? 'badge leaves its figure cell' : node.getAttribute('data-art-wash') !== null ? 'wash leaves its figure cell' : node.getAttribute('data-art-ornament') !== null ? 'ornament leaves its figure cell' : 'body leaves its figure cell');
        }
      }
    }
    for (const link of flowLinks) {
      const linkBox = rectOf(link);
      for (const node of link.querySelectorAll('[data-art-link-mark], [data-art-link-copy]')) {
        if (!visible(node)) continue;
        if (!within(rectOf(node), linkBox)) {
          push('illustration.escape', scene, link.getAttribute('data-art-link') || 'link', node.getAttribute('data-art-link-mark') !== null ? 'link mark leaves its lane' : 'link copy leaves its lane');
        }
      }
    }
    for (const link of bypassLinks) {
      const linkBox = rectOf(link);
      for (const node of link.querySelectorAll('[data-art-bridge], [data-art-link-copy], [data-art-bypass-arrow]')) {
        if (!visible(node)) continue;
        if (!within(rectOf(node), linkBox)) {
          const detail = node.hasAttribute('data-art-bridge') ? 'bypass mark leaves its lane'
            : node.hasAttribute('data-art-bypass-arrow') ? 'bypass arrow leaves its lane'
            : 'link copy leaves its lane';
          push('illustration.escape', scene, link.getAttribute('data-art-link') || 'bypass', detail);
        }
      }
    }

    /* 2. Cells and visible content never overlap across owners. */
    const cells = [...flowParts, ...flowLinks, ...bypassLinks, ...rails, ...timelineMarks];
    for (let i = 0; i < cells.length; i += 1) {
      for (let j = i + 1; j < cells.length; j += 1) {
        if (inside(cells[i], cells[j])) continue;
        const hit = overlap(rectOf(cells[i]), rectOf(cells[j]));
        if (!hit) continue;
        push('illustration.overlap', scene, labelOf(cells[i]), 'overlaps ' + labelOf(cells[j]) + ' by ' + format(hit.w) + 'x' + format(hit.h) + 'px');
      }
    }
    const content = [...layout.querySelectorAll('[data-art-body], [data-art-badge], [data-art-link-mark], [data-art-link-copy], [data-art-mark-label], [data-art-mark-node], [data-art-ornament]')]
      .filter((el) => visible(el));
    for (let i = 0; i < content.length; i += 1) {
      for (let j = i + 1; j < content.length; j += 1) {
        if (inside(content[i], content[j])) continue;
        const hit = overlap(rectOf(content[i]), rectOf(content[j]));
        if (!hit) continue;
        push('illustration.overlap', scene, labelOf(content[i]), 'overlaps ' + labelOf(content[j]) + ' by ' + format(hit.w) + 'x' + format(hit.h) + 'px');
      }
    }

    /* 3. Scene order holds in both row and stack modes. In stacked bypass
       scenes, skipped retired figures anchor below the active flow. */
    const ordered = [...flowParts, ...flowLinks].sort((a, b) => (
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
    ));
    if (stacked) {
      const footnote = (el) => bypassLinks.length > 0 && el.getAttribute('data-art-state') === 'retired';
      const active = ordered.filter((el) => !footnote(el));
      const footnotes = ordered.filter(footnote);
      const checkStack = (list) => {
        for (let i = 1; i < list.length; i += 1) {
          if (rectOf(list[i]).t < rectOf(list[i - 1]).b - TOL) {
            push('illustration.order', scene, labelOf(list[i]), 'does not stack after ' + labelOf(list[i - 1]));
          }
        }
      };
      checkStack(active);
      checkStack(footnotes);
      const activeBottom = Math.max(0, ...active.map((el) => rectOf(el).b));
      for (const note of footnotes) {
        if (rectOf(note).t < activeBottom - TOL) {
          push('illustration.order', scene, labelOf(note), 'does not sit below the active flow as a footnote');
        }
      }
    } else {
      for (let i = 1; i < ordered.length; i += 1) {
        if (rectOf(ordered[i]).l < rectOf(ordered[i - 1]).r - TOL) {
          push('illustration.order', scene, labelOf(ordered[i]), 'does not follow ' + labelOf(ordered[i - 1]) + ' on the track');
        }
      }
    }
    for (const rail of rails) {
      const railBox = rectOf(rail);
      const flowBottom = Math.max(0, ...ordered.map((el) => rectOf(el).b));
      if (railBox.t < flowBottom - TOL) {
        push('illustration.order', scene, 'rail', 'rail does not anchor below the flow');
      }
      if (Math.abs(railBox.l - trackBox.l) > 1.5 || Math.abs(railBox.r - trackBox.r) > 1.5) {
        push('illustration.grid', scene, 'rail', 'rail does not span the flow grid');
      }
    }

    /* 4. Every flow body and link mark shares one axis; badges clear the body. */
    const flowBodies = flowParts.map((part) => part.querySelector('[data-art-body]')).filter((el) => visible(el));
    const marks = flowLinks.flatMap((link) => [...link.querySelectorAll('[data-art-link-mark]')].filter((el) => visible(el)));
    const axis = stacked ? 'l' : 't';
    const centre = (r) => stacked ? (r.l + r.r) / 2 : (r.t + r.b) / 2;
    const bodyRects = flowBodies.map(rectOf);
    const markRects = marks.map(rectOf);
    const axes = [...bodyRects, ...markRects].map(centre);
    if (axes.length > 1) {
      const spread = Math.max(...axes) - Math.min(...axes);
      if (spread > TOL) {
        push('illustration.axis', scene, 'flow', (stacked ? 'horizontal' : 'vertical') + ' axis drifts ' + format(spread) + 'px across figures and links');
      }
    }
    for (const part of flowParts) {
      const badge = part.querySelector('[data-art-badge]');
      const body = part.querySelector('[data-art-body]');
      if (!visible(badge) || !visible(body)) continue;
      const b = rectOf(badge);
      const box = rectOf(body);
      if (overlap(b, box) || b.b > box.t + TOL) {
        push('illustration.axis', scene, part.getAttribute('data-art-part') || 'figure', 'badge does not sit clear above its body');
      }
    }

    /* 4b. Flow silhouettes hug their content; flow columns stay balanced and
       bypass drops stay centred on the figure silhouettes they join. */
    for (const part of flowParts) {
      const body = part.querySelector('[data-art-body]');
      if (!visible(body)) continue;
      const kids = [...body.children].filter((el) => visible(el));
      if (kids.length === 0) continue;
      const bodyBox = rectOf(body);
      const kidBoxes = kids.map(rectOf);
      const cs = getComputedStyle(body);
      const padL = px(cs.paddingLeft) + px(cs.borderLeftWidth);
      const padR = px(cs.paddingRight) + px(cs.borderRightWidth);
      const leading = Math.min(...kidBoxes.map((box) => box.l)) - bodyBox.l;
      const trailing = bodyBox.r - Math.max(...kidBoxes.map((box) => box.r));
      if (Math.abs(leading - padL) > TOL || Math.abs(trailing - padR) > TOL) {
        push('illustration.balance', scene, part.getAttribute('data-art-part') || 'figure',
          'body does not hug its content (left slack ' + format(leading - padL) + 'px, right slack ' + format(trailing - padR) + 'px)');
      }
    }
    if (!stacked && layout.getAttribute('data-illustration-layout') === 'story' && flowBodies.length > 1) {
      const boxes = flowBodies.map(rectOf);
      const leftGap = Math.min(...boxes.map((box) => box.l)) - trackBox.l;
      const rightGap = trackBox.r - Math.max(...boxes.map((box) => box.r));
      if (Math.abs(leftGap - rightGap) > TOL) {
        push('illustration.balance', scene, 'flow',
          'flow is off centre by ' + format(leftGap - rightGap) + 'px');
      }
    }
    if (flowBodies.length > 0) {
      for (const link of bypassLinks) {
        const label = link.getAttribute('data-art-link') || 'bypass';
        const fail = (detail) => push('illustration.link', scene, label, detail);
        const route = link.querySelector('[data-art-bypass-paint="route"]');
        if (!visible(route)) {
          fail('bypass is missing a visible route layer');
          continue;
        }
        if (stacked) {
          const arrow = checkBypassStacked(route, fail);
          checkBypassPaint(route, arrow, true, fail);
          continue;
        }
        const geometry = checkBypassRoute(route, fail);
        if (!geometry) continue;
        const arrow = checkBypassArrow(route, geometry.endK, fail);
        checkBypassPaint(route, arrow, false, fail);
        checkBypassContact(geometry.startK, arrow, flowBodies, fail);
      }
    }

    if (!stacked) {
      const markNodes = [...layout.querySelectorAll('[data-art-mark-kind="milestone"] [data-art-mark-node]')].filter((el) => visible(el));
      const centres = markNodes.map((el) => centre(rectOf(el)));
      if (centres.length > 1) {
        const drift = Math.max(...centres) - Math.min(...centres);
        if (drift > TOL) push('illustration.axis', scene, 'timeline', 'milestone nodes drift ' + format(drift) + 'px across the axis');
      }
    }

    /* 5. No content transform; spacing reads the graphics grid. */
    const transformed = [...layout.querySelectorAll(
      '[data-art-part], [data-art-body], [data-art-badge], [data-art-paint], [data-art-link], [data-art-link-mark], [data-art-link-copy], [data-art-mark], [data-art-mark-node], [data-art-glyph], [data-art-text]'
    )].filter((el) => visible(el) && transformBad(el));
    for (const el of transformed) {
      push('illustration.orientation', scene, labelOf(el), 'carries a transform; content stays axis-aligned');
    }
    const spacing = [
      'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
      'rowGap', 'columnGap',
    ];
    for (const el of [stage, ...layout.querySelectorAll('[data-art-part], [data-art-body], [data-art-badge], [data-art-paint], [data-art-link], [data-art-link-copy], [data-art-mark], [data-art-lane]')]) {
      if (!el || !visible(el)) continue;
      const cs = getComputedStyle(el);
      for (const prop of spacing) {
        const value = parseFloat(cs[prop]) || 0;
        if (value <= 0.01) continue;
        const steps = value / grid;
        if (Math.abs(steps - Math.round(steps)) > 0.05) {
          push('illustration.grid', scene, labelOf(el), cs[prop] + ' ' + format(value) + 'px is off the ' + format(grid) + 'px grid');
        }
      }
    }

    /* 6. Text stays inside its owner and never clips. */
    for (const text of layout.querySelectorAll('[data-art-text]')) {
      if (!visible(text)) continue;
      const owner = text.closest('[data-art-body], [data-art-link-copy], [data-art-badge], [data-art-mark]') || text;
      const ownerBox = rectOf(owner);
      const range = document.createRange();
      range.selectNodeContents(text);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
      const leaked = rects.some((r) => !within({ l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }, ownerBox));
      if (leaked) push('illustration.text', scene, labelOf(text), 'text leaves its owner box');
      const role = text.getAttribute('data-art-role');
      const tops = rects.map((r) => Math.round(r.top)).sort((a, b) => a - b);
      let lines = 0;
      let last = -Infinity;
      for (const top of tops) {
        if (top - last > 1) { lines += 1; last = top; }
      }
      if ((role === 'link-label' || role === 'link-detail') && lines > 2) {
        push('illustration.copy', scene, labelOf(text), role + ' wraps to ' + lines + ' lines; maximum is 2');
      }
    }

    /* 6b. Art type rank stays below the page heading and keeps scene hierarchy. */
    const typeSize = (token) => {
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;font:var(' + token + ')';
      sceneEl.append(probe);
      const size = parseFloat(getComputedStyle(probe).fontSize);
      probe.remove();
      return size;
    };
    const titleSize = new Map();
    for (const text of [...layout.querySelectorAll('[data-art-text][data-art-role="title"]')].filter((el) => visible(el))) {
      const part = text.closest('[data-art-part]');
      const kind = part?.getAttribute('data-illustration-kind') || 'artifact';
      if (!titleSize.has(kind)) titleSize.set(kind, parseFloat(getComputedStyle(text).fontSize));
    }
    const heroTitle = titleSize.get('hero');
    if (heroTitle) {
      const section = layout.closest('section');
      const heading = [...(section?.querySelectorAll('h1, h2, h3, h4, h5, h6') ?? [])]
        .filter((el) => visible(el) && rectOf(el).b <= trackBox.t + 1)
        .at(-1);
      const headingSize = heading ? parseFloat(getComputedStyle(heading).fontSize) : typeSize('--text-subhead');
      if (heroTitle > headingSize + TOL) {
        push('illustration.rank', scene, 'hero', 'figure title is ' + format(heroTitle) + 'px, not below the ' + format(headingSize) + 'px heading');
      }
      for (const kind of ['support', 'artifact', 'accent']) {
        const size = titleSize.get(kind);
        if (typeof size === 'number' && heroTitle <= size + TOL) {
          push('illustration.rank', scene, 'hero', 'figure title is not larger than ' + kind);
        }
      }
    }
    const supportTitle = titleSize.get('support');
    if (supportTitle) {
      for (const kind of ['artifact', 'accent']) {
        const size = titleSize.get(kind);
        if (typeof size === 'number' && supportTitle <= size + TOL) {
          push('illustration.rank', scene, 'support', 'support title is not larger than ' + kind);
        }
      }
    }

    for (const badge of layout.querySelectorAll('[data-art-badge]')) {
      if (!visible(badge)) continue;
      if (badge.scrollWidth > badge.clientWidth + 1 || badge.scrollHeight > badge.clientHeight + 1) {
        push('illustration.text', scene, labelOf(badge), 'badge text clips or overflows');
      }
    }

    /* 7. Icons keep the figure scale, fit the medallion, and center optically. */
    const MIN_ICON = { hero: 20, support: 16, artifact: 14, accent: 14 };
    for (const glyph of layout.querySelectorAll('[data-art-glyph]')) {
      if (!visible(glyph)) continue;
      const svg = glyph.querySelector('svg');
      const part = glyph.closest('[data-art-part]');
      const kind = part?.getAttribute('data-illustration-kind') || 'artifact';
      const label = part?.getAttribute('data-art-part') || kind;
      if (!svg || !visible(svg)) {
        push('illustration.icon', scene, label, 'figure glyph has no painted svg');
        continue;
      }
      const svgBox = rectOf(svg);
      const min = (MIN_ICON[kind] || 14) * unit;
      if (svgBox.w < min - TOL || svgBox.h < min - TOL) {
        push('illustration.icon', scene, label, 'glyph is ' + format(svgBox.w) + 'x' + format(svgBox.h) + 'px, under ' + format(min) + 'u minimum');
      }
      if (Math.abs(svgBox.w - svgBox.h) > TOL) {
        push('illustration.icon', scene, label, 'glyph box is not square');
      }
      const body = glyph.closest('[data-art-body]');
      if (body && !within(svgBox, rectOf(body))) {
        push('illustration.icon', scene, label, 'glyph leaves its body');
      }
      if (kind === 'hero' || kind === 'support') {
        const medallion = rectOf(glyph);
        if (!within(svgBox, medallion)) {
          push('illustration.icon', scene, label, 'glyph leaves its medallion');
        }
        const pad = Math.min(svgBox.l - medallion.l, medallion.r - svgBox.r, svgBox.t - medallion.t, medallion.b - svgBox.b);
        if (pad < 2 * unit - TOL) {
          push('illustration.icon', scene, label, 'medallion ring is ' + format(pad) + 'px, under 2u');
        }
        const dx = Math.abs((svgBox.l + svgBox.r) / 2 - (medallion.l + medallion.r) / 2);
        const dy = Math.abs((svgBox.t + svgBox.b) / 2 - (medallion.t + medallion.b) / 2);
        if (dx > TOL || dy > TOL) {
          push('illustration.icon', scene, label, 'glyph is off the medallion centre');
        }
      }
    }

    /* 8. Link marks keep one viewBox scale in their lane. */
    for (const link of flowLinks) {
      const mark = [...link.querySelectorAll('[data-art-link-mark]')].filter((el) => visible(el));
      if (mark.length !== 1) {
        push('illustration.link', scene, link.getAttribute('data-art-link') || 'link', 'expected one visible link mark, found ' + mark.length);
        continue;
      }
      const svg = mark[0];
      const box = rectOf(svg);
      const vb = (svg.getAttribute('viewBox') || '').trim().split(/\\s+/).map(Number);
      const orientation = svg.getAttribute('data-art-link-mark');
      const expected = orientation === 'vertical' ? 0.5 : 2;
      if (vb.length !== 4 || Math.abs(box.w / box.h - expected) > 0.06) {
        push('illustration.link', scene, link.getAttribute('data-art-link') || 'link', 'link mark aspect ratio drifts from its orientation');
      }
      if (vb.length === 4 && vb[2] > 0) {
        const scale = box.w / (vb[2] * unit);
        if (Math.abs(scale - 1) > 0.08) {
          push('illustration.link', scene, link.getAttribute('data-art-link') || 'link', 'link mark user units scale by ' + format(scale) + '; stroke and marker drift');
        }
      }
    }

    /* 9. Washes stay in their cell, clear badges, and never stretch. */
    for (const wash of layout.querySelectorAll('[data-art-wash]')) {
      if (!visible(wash)) continue;
      const part = wash.closest('[data-art-part]');
      const label = part?.getAttribute('data-art-part') || 'wash';
      if (wash.getAttribute('preserveAspectRatio') === 'none') {
        push('illustration.wash', scene, label, 'wash stretches with preserveAspectRatio="none"');
      }
      const washBox = rectOf(wash);
      if (part && !within(washBox, rectOf(part))) {
        push('illustration.wash', scene, label, 'wash leaves its figure cell');
      }
      const badge = part?.querySelector('[data-art-badge]');
      if (visible(badge) && overlap(washBox, rectOf(badge))) {
        push('illustration.wash', scene, label, 'wash intersects its badge');
      }
      for (const node of layout.querySelectorAll('[data-art-body], [data-art-link-mark], [data-art-link-copy]')) {
        if (!visible(node)) continue;
        if (part && part.contains(node)) continue;
        const hit = overlap(washBox, rectOf(node));
        if (hit) {
          push('illustration.wash', scene, label, 'wash overlaps ' + labelOf(node) + ' by ' + format(hit.w) + 'x' + format(hit.h) + 'px');
        }
      }
    }

    /* 10. Decorative details are a closed semantic vocabulary: every visible
       detail names a known role and sits inside its legal owner. Free-floating
       ornament is not part of the grammar. */
    for (const ornament of [...layout.querySelectorAll('[data-art-ornament]')].filter((el) => visible(el))) {
      push('illustration.detail', scene, labelOf(ornament), 'free-floating ornament has no semantic role');
    }
    for (const detail of [...layout.querySelectorAll('[data-art-detail]')].filter((el) => visible(el))) {
      const role = detail.getAttribute('data-art-detail') || '';
      if (!(role in DETAIL_ROLES)) {
        push('illustration.detail', scene, labelOf(detail), 'unknown detail role "' + role + '"');
        continue;
      }
      const owner = DETAIL_ROLES[role];
      const selector = DETAIL_OWNERS[owner];
      if (!selector || !detail.closest(selector)) {
        push('illustration.detail', scene, labelOf(detail), 'detail "' + role + '" sits outside its ' + owner + ' owner');
      }
    }
    const rings = [...layout.querySelectorAll('[data-art-detail="focus-ring"]')].filter((el) => visible(el));
    if (rings.length > 1) {
      push('illustration.detail', scene, 'hero', 'scene paints ' + rings.length + ' focus rings; one focal boundary is allowed');
    }
  }
  return out;
})()`;

export function formatIllustrationViolation(found: IllustrationViolation, at: IllustrationContext): string {
  return `${at.page} ${at.viewport}: ${found.rule} in "${found.scene}" (${found.part}): ${found.detail}`;
}
