/* A diagram node is a fixed box on a fixed canvas. The overlap law skips art,
   so a label that grows past its box is invisible to every other gate. This
   probe reads the painted text, not the spec: geometry can be right while the
   label inside it is not. */

export interface DiagramOverflow {
  rule: 'diagram.text-overflow';
  diagram: string;
  node: string;
  over: { top: number; right: number; bottom: number; left: number };
  lines?: number;
  text: string;
}

export const DIAGRAM_PROBE = `(() => {
  const out = [];
  const tolerance = 1;
  const contentBox = (node) => {
    const card = node.querySelector('[data-component="Card"]');
    if (!card) return node.getBoundingClientRect();
    const style = getComputedStyle(card);
    const rect = card.getBoundingClientRect();
    const side = (name) => parseFloat(style.getPropertyValue(name)) || 0;
    return {
      top: rect.top + side('border-top-width') + side('padding-top'),
      right: rect.right - side('border-right-width') - side('padding-right'),
      bottom: rect.bottom - side('border-bottom-width') - side('padding-bottom'),
      left: rect.left + side('border-left-width') + side('padding-left'),
    };
  };
  const lineCount = (range) => {
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 1 && rect.height > 1);
    const tops = [];
    for (const rect of rects.sort((a, b) => a.top - b.top)) {
      if (!tops.some((top) => Math.abs(top - rect.top) <= 1)) tops.push(rect.top);
    }
    return tops.length;
  };
  for (const canvas of document.querySelectorAll('[data-diagram]')) {
    /* The slot paints one reading; the other frame is display:none and has no
       boxes to measure. */
    if (canvas.getClientRects().length === 0) continue;
    for (const node of canvas.querySelectorAll('[data-diagram-node]')) {
      const box = contentBox(node);
      const spans = [...node.querySelectorAll('span')].filter((span) =>
        span.children.length === 0 && (span.textContent || '').trim() !== '');
      const over = { top: 0, right: 0, bottom: 0, left: 0 };
      let wrapped = 0;
      let wrappedText = '';
      const range = document.createRange();
      for (const span of spans) {
        /* A block span can overflow its own box without growing it, so the
           probe measures the text range, not the element border box. */
        range.selectNodeContents(span);
        const r = range.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        over.top = Math.max(over.top, box.top - r.top);
        over.right = Math.max(over.right, r.right - box.right);
        over.bottom = Math.max(over.bottom, r.bottom - box.bottom);
        over.left = Math.max(over.left, box.left - r.left);
        if (span.hasAttribute('data-diagram-text')) {
          const lines = lineCount(range);
          if (lines > wrapped) {
            wrapped = lines;
            wrappedText = (span.textContent || '').trim().slice(0, 80);
          }
        }
      }
      const worst = Math.max(over.top, over.right, over.bottom, over.left);
      if (worst <= tolerance && wrapped <= 1) continue;
      out.push({
        rule: 'diagram.text-overflow',
        diagram: canvas.getAttribute('data-diagram') || '',
        node: node.getAttribute('data-diagram-node') || '',
        over,
        ...(wrapped > 1 ? { lines: wrapped } : {}),
        text: wrappedText || (node.textContent || '').trim().slice(0, 80),
      });
    }
  }
  return out;
})()`;

export interface DiagramScale {
  rule: 'diagram.scale';
  diagram: string;
  problem: 'size' | 'text';
  detail: string;
}

export const DIAGRAM_SCALE_PROBE = `(() => {
  const out = [];
  const round = (value) => Math.round(value * 100) / 100;
  const tokenSizes = ['--text-label', '--text-caption', '--text-meta'].map((name) => {
    const el = document.createElement('span');
    el.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
    el.style.font = 'var(' + name + ')';
    document.body.append(el);
    const size = parseFloat(getComputedStyle(el).fontSize);
    el.remove();
    return round(size);
  }).filter((size) => Number.isFinite(size));
  for (const canvas of document.querySelectorAll('[data-diagram]')) {
    if (canvas.getClientRects().length === 0) continue;
    const id = canvas.getAttribute('data-diagram') || '';
    const style = getComputedStyle(canvas);
    const width = parseFloat(style.getPropertyValue('--diagram-w')) || 0;
    const height = parseFloat(style.getPropertyValue('--diagram-h')) || 0;
    const presentation = canvas.closest('[data-diagram-figure]')?.getAttribute('data-diagram-presentation') || 'standard';
    const rawScale = presentation === 'abstract'
      ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--diagram-abstract-scale'))
      : 1;
    const scale = Number.isFinite(rawScale) && rawScale > 0 && rawScale <= 1 ? rawScale : 1;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:calc(' + width
      + ' * var(--graphics-unit) * ' + scale + ');block-size:calc(' + height + ' * var(--graphics-unit) * ' + scale + ')';
    document.body.append(probe);
    const expected = probe.getBoundingClientRect();
    probe.remove();
    const zoom = parseFloat(style.zoom) || 1;
    if (Math.abs(zoom - 1) > 0.005) {
      out.push({ rule: 'diagram.scale', diagram: id, problem: 'size', detail: 'zoom ' + zoom });
    }
    const actual = canvas.getBoundingClientRect();
    if (Math.abs(actual.width - expected.width) > 2 || Math.abs(actual.height - expected.height) > 2) {
      out.push({ rule: 'diagram.scale', diagram: id, problem: 'size', detail: actual.width + 'x' + actual.height + ' vs ' + expected.width + 'x' + expected.height });
    }
    for (const span of canvas.querySelectorAll('span')) {
      if (span.children.length > 0) continue;
      const text = (span.textContent || '').trim();
      if (!text) continue;
      const raw = parseFloat(getComputedStyle(span).fontSize);
      const size = round(raw);
      if (!tokenSizes.some((token) => Math.abs(token - size) <= 0.01)) {
        out.push({ rule: 'diagram.scale', diagram: id, problem: 'text', detail: size + 'px "' + text.slice(0, 40) + '"' });
      }
    }
  }
  return out;
})()`;

export function formatDiagramScale(found: DiagramScale, at: string): string {
  return `${at}: diagram ${found.diagram} ${found.problem} leaves the token scale (${found.detail})`;
}

export function formatDiagramOverflow(found: DiagramOverflow, at: string): string {
  const { over } = found;
  const edges = (['top', 'right', 'bottom', 'left'] as const)
    .filter((edge) => over[edge] > 1)
    .map((edge) => `${edge} ${over[edge].toFixed(1)}px`);
  const problems: string[] = [];
  if (edges.length > 0) problems.push(`holds text past its content box (${edges.join(', ')})`);
  if ((found.lines ?? 1) > 1) problems.push(`wraps text onto ${found.lines} lines`);
  return `${at}: diagram ${found.diagram} node ${found.node} ${problems.join('; ') || 'breaks the text fit'} "${found.text}"`;
}

/* The switch is a law, not a look: landscape paints the widest reading whose
   natural measure fits the drawing slot, or the narrowest when none fits;
   portrait always paints the narrowest, centred. The slot is the drawing's own
   column, so an inspector rail never eats the width a reading was measured
   against. The probe reads each frame's natural width from the compiler's
   canvas variables and checks the painted frame against that law. */
export interface DiagramReading {
  rule: 'diagram.reading';
  diagram: string;
  problem: 'frames' | 'orientation' | 'scroll';
  detail: string;
}

/* The smallest supported slot is the document-main column at the lg
   breakpoint (~640px). At or above it a painted reading must never scroll.
   Below it the scrollport is the exempt two-dimensional container the
   reflow law allows for diagrams, so overscroll there is not a failure. */
export const DIAGRAM_MIN_SLOT_PX = 640;

export const DIAGRAM_READING_PROBE = `(() => {
  const out = [];
  const measure = (canvas) => {
    const style = getComputedStyle(canvas);
    const width = parseFloat(style.getPropertyValue('--diagram-w')) || 0;
    const height = parseFloat(style.getPropertyValue('--diagram-h')) || 0;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:calc(' + width
      + ' * var(--graphics-unit));block-size:calc(' + height + ' * var(--graphics-unit))';
    document.body.append(probe);
    const box = probe.getBoundingClientRect();
    probe.remove();
    return box;
  };
  for (const figure of document.querySelectorAll('[data-diagram-figure]')) {
    const id = figure.getAttribute('data-diagram-figure') || '';
    const frames = [...figure.querySelectorAll('[data-diagram-reading]')];
    const painted = frames.filter((frame) => frame.getClientRects().length > 0);
    if (painted.length !== 1) {
      out.push({ rule: 'diagram.reading', diagram: id, problem: 'frames', detail: painted.length + ' painted' });
      continue;
    }
    const frame = painted[0];
    const canvas = frame.querySelector('[data-diagram-canvas]');
    if (!canvas) continue;
    const reading = Number(frame.getAttribute('data-diagram-reading'));
    const slotEl = figure.querySelector('[data-diagram-slot]');
    const slot = slotEl ? slotEl.clientWidth : figure.clientWidth;
    const widths = frames.map((candidate) => {
      const candidateCanvas = candidate.querySelector('[data-diagram-canvas]');
      return candidateCanvas ? measure(candidateCanvas).width : 0;
    });
    const portrait = window.matchMedia('(orientation: portrait)').matches;
    let expected = 0;
    if (!portrait) {
      const fitting = frames
        .map((candidate, index) => ({ index, width: widths[index] || 0 }))
        .filter((candidate) => candidate.width <= slot + 0.5);
      if (fitting.length > 0) {
        expected = fitting.reduce((best, candidate) =>
          candidate.width > best.width ? candidate : best).index;
      }
    }
    if (reading !== expected) {
      out.push({
        rule: 'diagram.reading',
        diagram: id,
        problem: 'orientation',
        detail: 'reading ' + reading + ' at slot ' + slot + 'px, expected ' + expected
          + ' (' + widths.map((width) => Math.round(width * 100) / 100).join('/') + ')' + (portrait ? ' in portrait' : ''),
      });
    }
    const port = canvas.parentElement;
    if (slot >= ${DIAGRAM_MIN_SLOT_PX} && port && port.scrollWidth > port.clientWidth + 1) {
      out.push({
        rule: 'diagram.reading',
        diagram: id,
        problem: 'scroll',
        detail: (port.scrollWidth - port.clientWidth) + 'px past ' + port.clientWidth,
      });
    }
  }
  return out;
})()`;

export function formatDiagramReading(found: DiagramReading, at: string): string {
  return `${at}: diagram ${found.diagram} ${found.problem} (${found.detail})`;
}

/* Every diagram frame is centred in its slot, in both orientations. The
   painted box is the scrollport the drawing sits in. */
export interface DiagramPlacement {
  rule: 'diagram.placement';
  diagram: string;
  detail: string;
}

export const DIAGRAM_PLACEMENT_PROBE = `(() => {
  const out = [];
  for (const figure of document.querySelectorAll('[data-diagram-figure]')) {
    /* Abstract motifs are start-aligned by contract; the page owns placement. */
    if (figure.getAttribute('data-diagram-presentation') === 'abstract') continue;
    const id = figure.getAttribute('data-diagram-figure') || '';
    const canvas = [...figure.querySelectorAll('[data-diagram-canvas]')]
      .find((node) => node.getClientRects().length > 0);
    const frame = canvas ? canvas.parentElement : null;
    if (!frame) continue;
    const box = frame.getBoundingClientRect();
    const slotEl = figure.querySelector('[data-diagram-slot]');
    const slot = (slotEl || figure).getBoundingClientRect();
    const start = box.left - slot.left;
    const end = slot.right - box.right;
    if (Math.abs(start - end) > 1) {
      out.push({ rule: 'diagram.placement', diagram: id, detail: 'frame starts ' + start.toFixed(1) + 'px in and ends ' + end.toFixed(1) + 'px short' });
    }
    const body = figure.querySelector('[data-diagram-body]');
    if (body && figure.hasAttribute('data-has-inspector')) {
      const fig = figure.getBoundingClientRect();
      const pair = body.getBoundingClientRect();
      if (pair.width < fig.width - 1) {
        const pairStart = pair.left - fig.left;
        const pairEnd = fig.right - pair.right;
        if (Math.abs(pairStart - pairEnd) > 1) {
          out.push({ rule: 'diagram.placement', diagram: id, detail: 'pair starts ' + pairStart.toFixed(1) + 'px in and ends ' + pairEnd.toFixed(1) + 'px short' });
        }
      }
    }
  }
  return out;
})()`;

export function formatDiagramPlacement(found: DiagramPlacement, at: string): string {
  return `${at}: diagram ${found.diagram} is not centred (${found.detail})`;
}

/* A label is a box, so the painted probe can restate the compiler's law against
   what the browser actually painted. It reads the label span, the text range,
   every tile, every stop, the connector segments, and the other labels. */
export interface DiagramLabelIssue {
  rule: 'diagram.label';
  diagram: string;
  label: string;
  problem: 'box' | 'text' | 'node' | 'edge' | 'label' | 'stop' | 'band';
  detail: string;
}

export const DIAGRAM_LABEL_PROBE = `(() => {
  const out = [];
  const tolerance = 1;
  const overlaps = (a, b) => a.left < b.right - tolerance && a.right > b.left + tolerance
    && a.top < b.bottom - tolerance && a.bottom > b.top + tolerance;
  const segmentHits = (a, b, box) => Math.min(a.x, b.x) < box.right - tolerance
    && Math.max(a.x, b.x) > box.left + tolerance
    && Math.min(a.y, b.y) < box.bottom - tolerance
    && Math.max(a.y, b.y) > box.top + tolerance;
  const pointsOf = (path) => {
    const tokens = (path.getAttribute('d') || '').match(/[ML]|-?\\d*\\.?\\d+/g) || [];
    const points = [];
    for (let index = 0; index < tokens.length; index += 1) {
      if (tokens[index] !== 'M' && tokens[index] !== 'L') continue;
      const x = Number(tokens[index + 1]);
      const y = Number(tokens[index + 2]);
      if (Number.isFinite(x) && Number.isFinite(y)) points.push([x, y]);
      index += 2;
    }
    return points;
  };
  for (const canvas of document.querySelectorAll('[data-diagram]')) {
    if (canvas.getClientRects().length === 0) continue;
    const diagram = canvas.getAttribute('data-diagram') || '';
    const svg = canvas.querySelector('svg');
    if (!svg) continue;
    const matrix = svg.getScreenCTM();
    const toScreen = (point) => {
      if (!matrix) return { x: point[0], y: point[1] };
      const screen = svg.createSVGPoint();
      screen.x = point[0];
      screen.y = point[1];
      const placed = screen.matrixTransform(matrix);
      return { x: placed.x, y: placed.y };
    };
    const nodes = [...canvas.querySelectorAll('[data-diagram-node]')].map((node) => ({
      id: node.getAttribute('data-diagram-node') || '', box: node.getBoundingClientRect(),
    }));
    const stops = [...canvas.querySelectorAll('[data-diagram-stop]')].map((stop) => ({
      id: stop.getAttribute('data-diagram-stop') || '', box: stop.getBoundingClientRect(),
    }));
    const bands = [...canvas.querySelectorAll('[data-diagram-group]')].map((band) => ({
      id: band.getAttribute('data-diagram-group') || '', box: band.getBoundingClientRect(),
    }));
    const wires = [];
    for (const edge of canvas.querySelectorAll('[data-diagram-edge]')) {
      const path = [...edge.querySelectorAll('path')].find((candidate) => !candidate.closest('defs'));
      if (!path) continue;
      const points = pointsOf(path).map(toScreen);
      for (let index = 1; index < points.length; index += 1) {
        wires.push({ id: edge.getAttribute('data-diagram-edge') || '', a: points[index - 1], b: points[index] });
      }
    }
    const labels = [...canvas.querySelectorAll('[data-diagram-edge-label]')].map((label) => {
      const range = document.createRange();
      range.selectNodeContents(label);
      return {
        id: label.getAttribute('data-diagram-edge-label') || '',
        text: (label.textContent || '').trim(),
        box: label.getBoundingClientRect(),
        ink: range.getBoundingClientRect(),
      };
    });
    for (const label of labels) {
      if (label.ink.width > 0 && (label.ink.left < label.box.left - tolerance || label.ink.right > label.box.right + tolerance
        || label.ink.top < label.box.top - tolerance || label.ink.bottom > label.box.bottom + tolerance)) {
        out.push({ rule: 'diagram.label', diagram, label: label.id, problem: 'text', detail: 'text escapes its box' });
      }
      for (const node of nodes) {
        if (overlaps(label.box, node.box)) out.push({ rule: 'diagram.label', diagram, label: label.id, problem: 'node', detail: node.id });
      }
      for (const stop of stops) {
        if (overlaps(label.box, stop.box)) out.push({ rule: 'diagram.label', diagram, label: label.id, problem: 'stop', detail: stop.id });
      }
      for (const wire of wires) {
        if (segmentHits(wire.a, wire.b, label.box)) out.push({ rule: 'diagram.label', diagram, label: label.id, problem: 'edge', detail: wire.id });
      }
      for (const other of labels) {
        if (other.id !== label.id && overlaps(label.box, other.box)) out.push({ rule: 'diagram.label', diagram, label: label.id, problem: 'label', detail: other.id });
      }
      for (const band of bands) {
        if (!overlaps(label.box, band.box)) continue;
        const inside = label.box.left >= band.box.left + tolerance && label.box.top >= band.box.top + tolerance
          && label.box.right <= band.box.right - tolerance && label.box.bottom <= band.box.bottom - tolerance;
        if (!inside) out.push({ rule: 'diagram.label', diagram, label: label.id, problem: 'band', detail: band.id });
      }
    }
  }
  return out;
})()`;

export function formatDiagramLabel(found: DiagramLabelIssue, at: string): string {
  return `${at}: diagram ${found.diagram} label ${found.label} hits ${found.problem} (${found.detail})`;
}

/* The drawing's copy stack is one column. The key, footer, and caption share
   one measure and one start edge. A landscape reading matches the painted
   frame, and a narrow or portrait reading drops to the page column. Reads
   boxes, not a particular wrapper class, so a refactor cannot hide a split
   origin. */
export interface DiagramCopyIssue {
  rule: 'diagram.copy';
  diagram: string;
  problem: 'column' | 'overflow' | 'key';
  detail: string;
}

export const DIAGRAM_COPY_PROBE = `(() => {
  const out = [];
  const tolerance = 1;
  const box = (el) => {
    const b = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      left: b.left,
      right: b.right,
      width: b.width,
      contentLeft: b.left + (parseFloat(cs.paddingLeft) || 0),
      contentRight: b.right - (parseFloat(cs.paddingRight) || 0),
    };
  };
  for (const figure of document.querySelectorAll('[data-diagram-figure]')) {
    const id = figure.getAttribute('data-diagram-figure') || '';
    const frame = [...figure.querySelectorAll('[data-component="Diagram"]')]
      .find((candidate) => candidate.getClientRects().length > 0);
    const canvas = frame ? frame.querySelector('[role="group"]') : null;
    const slot = figure.querySelector('[data-diagram-slot]');
    if (!frame || !canvas || !slot) continue;
    const copies = [...frame.querySelectorAll('[data-art-slot]')]
      .filter((candidate) => candidate.getClientRects().length > 0);
    if (copies.length === 0) continue;
    const first = box(copies[0]);
    const stack = [...frame.querySelectorAll('[data-art-copy]')]
      .find((candidate) => candidate.getClientRects().length > 0);
    const column = stack ? box(stack) : first;
    const abstract = figure.getAttribute('data-diagram-presentation') === 'abstract';
    const split = copies.slice(1).map(box).find((next) =>
      Math.abs(next.left - first.left) > tolerance
      || Math.abs(next.right - first.right) > tolerance
      || Math.abs(next.contentLeft - first.contentLeft) > tolerance
      || Math.abs(next.contentRight - first.contentRight) > tolerance);
    if (split) {
      out.push({
        rule: 'diagram.copy',
        diagram: id,
        problem: 'column',
        detail: 'copy edges ' + first.left.toFixed(1) + '-' + first.right.toFixed(1)
          + ' vs ' + split.left.toFixed(1) + '-' + split.right.toFixed(1),
      });
      continue;
    }
    const frameBox = canvas.getBoundingClientRect();
    const slotBox = slot.getBoundingClientRect();
    if (first.left < slotBox.left - tolerance || first.right > slotBox.right + tolerance) {
      out.push({
        rule: 'diagram.copy',
        diagram: id,
        problem: 'overflow',
        detail: 'copy ' + first.left.toFixed(1) + '-' + first.right.toFixed(1)
          + ' outside slot ' + slotBox.left.toFixed(1) + '-' + slotBox.right.toFixed(1),
      });
      continue;
    }
    if (!abstract && column.width < slotBox.width - tolerance
      && (Math.abs(column.left - frameBox.left) > tolerance || Math.abs(column.right - frameBox.right) > tolerance)) {
      out.push({
        rule: 'diagram.copy',
        diagram: id,
        problem: 'column',
        detail: 'copy ' + column.left.toFixed(1) + '-' + column.right.toFixed(1)
          + ' vs frame ' + frameBox.left.toFixed(1) + '-' + frameBox.right.toFixed(1),
      });
    }
    const legend = frame.querySelector('[data-diagram-legend]');
    const items = legend
      ? [...legend.children]
          .filter((child) => child.getClientRects().length > 0)
          .map((child) => child.getBoundingClientRect())
      : [];
    if (items.length > 0) {
      const rows = [];
      for (const item of items) {
        const mid = (item.top + item.bottom) / 2;
        const row = rows.find((candidate) => Math.abs(candidate.mid - mid) <= tolerance);
        if (row) row.items.push(item);
        else rows.push({ mid, items: [item] });
      }
      const drifted = rows.find((row) =>
        Math.abs(Math.min(...row.items.map((item) => item.left)) - first.left) > tolerance);
      const overflows = items.some((item) => item.right > first.right + tolerance);
      if (drifted) {
        out.push({
          rule: 'diagram.copy',
          diagram: id,
          problem: 'key',
          detail: 'key row starts at ' + Math.min(...drifted.items.map((item) => item.left)).toFixed(1)
            + ' vs copy edge ' + first.left.toFixed(1),
        });
      } else if (overflows) {
        out.push({
          rule: 'diagram.copy',
          diagram: id,
          problem: 'overflow',
          detail: 'key ends at ' + Math.max(...items.map((item) => item.right)).toFixed(1)
            + ' past copy edge ' + first.right.toFixed(1),
        });
      }
    }
  }
  return out;
})()`;

export function formatDiagramCopy(found: DiagramCopyIssue, at: string): string {
  return `${at}: diagram ${found.diagram} copy ${found.problem} (${found.detail})`;
}

/* A diagram inspector is a narrow reading rail. The probe reads its rendered
   text measure and whether a sticky rail hides content inside its own box.
   Painted-perimeter clearance is the generic spacing law's job, not a
   diagram-specific margin check. */
export interface InspectorBox {
  tag: string; text: string; width: number; ch: number; measure: number;
  size: number; leading: number; weight: string; track: number; family: string;
}

export interface InspectorRail {
  sticky: boolean; overflow: number;
  beside: boolean; railCh: number; drawingCh: number; capCh: number | null;
  boxes: InspectorBox[];
}

export const INSPECTOR_PROBE = `(() => {
  const visible = (el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 0;
  const chOf = (el, cs) => {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
    probe.style.font = cs.font;
    probe.style.inlineSize = '1ch';
    document.body.appendChild(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return width;
  };
  return [...document.querySelectorAll('[data-diagram-inspector]')].filter(visible).map((inspector) => {
    const figure = inspector.closest('[data-diagram-figure]');
    const rail = inspector.closest('[data-diagram-rail]');
    const slot = figure ? figure.querySelector('[data-diagram-slot]') : null;
    const figureStyle = figure ? getComputedStyle(figure) : null;
    const figureCh = figure && figureStyle ? chOf(figure, figureStyle) : 0;
    const railBox = rail ? rail.getBoundingClientRect() : null;
    const slotBox = slot ? slot.getBoundingClientRect() : null;
    const capRaw = figureStyle ? figureStyle.getPropertyValue('--measure-reading').trim() : '';
    const capMatch = /^([0-9.]+)ch$/.exec(capRaw);
    return {
      sticky: getComputedStyle(inspector).position === 'sticky',
      overflow: inspector.scrollHeight - inspector.clientHeight,
      beside: Boolean(railBox && slotBox && railBox.left >= slotBox.right - 1),
      railCh: figureCh > 0 && railBox ? railBox.width / figureCh : 0,
      drawingCh: figureCh > 0 && slotBox ? slotBox.width / figureCh : 0,
      capCh: capMatch ? Number(capMatch[1]) : null,
      boxes: [...inspector.querySelectorAll('[data-type-part="body"]')].filter(visible).map((el) => {
        const cs = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        const width = rect.width;
        const ch = chOf(el, cs);
        return {
          tag: el.tagName.toLowerCase(),
          text: el.textContent.trim().slice(0, 32),
          width,
          ch,
          measure: ch > 0 ? width / ch : 0,
          size: parseFloat(cs.fontSize),
          leading: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize),
          weight: cs.fontWeight,
          track: (parseFloat(cs.letterSpacing) || 0) / parseFloat(cs.fontSize),
          family: cs.fontFamily.split(',')[0].trim().replace(/^['"]|['"]$/g, ''),
        };
      }),
    };
  });
})()`;
