/* Real pointer input and hit-test probes. `element.click()` dispatches a
   synthetic event and cannot prove reachability: it skips hit-testing,
   `pointer-events`, and focus. These helpers drive the same CDP input path a
   user does, and read the rendered surface the state gate compares.

   The module owns no page state. It takes the test's `evaluate` closure, so a
   probe measures the same document the test reads. */

/* Both drivers expose an expression-string evaluator: Playwright's
   `page.evaluate` and the suite's CDP helper. The browser result is opaque
   here; each helper asserts the shape its embedded script returns. */
export type Evaluate = (expression: string) => Promise<unknown>;

type Rect = { left: number; top: number; width: number; height: number };
type Box = { visible: boolean; rect: Rect; hit: string; chain: string[]; text: string };
type Point = Box & { x: number; y: number };
type ProbeFailure = { point: string; at?: [number, number]; hit: string; chain: string[] };
type Probe = {
  ok: boolean;
  skipped?: string;
  missing?: boolean;
  centreOk?: boolean;
  rect?: Rect;
  hit?: string;
  failures: ProbeFailure[];
  edgeFailures?: ProbeFailure[];
};
type BulkFailure = { label: string; text: string; failures: ProbeFailure[] };
type ProbeAll = { total: number; failures: BulkFailure[] };
type Snapshot = { props: Record<string, string>; before: Record<string, string> };
type Surface = Snapshot & { surface: string };
type Delta<T> = { on: Surface; off: Surface; original: T };
type AttributeDelta = Delta<string | null>;
type OpenDelta = Delta<boolean>;
type CheckedDelta = Delta<boolean>;
type Attributes = {
  expanded: string | null;
  pressed: string | null;
  current: string | null;
  selected: string | null;
  invalid: string | null;
  disabled: boolean;
  open: boolean;
};
type Description = { label: string; visible: boolean; attrs: Attributes };
type Cdp = { send: (method: string, params?: Record<string, unknown>) => Promise<unknown> };

/* Every element a pointer or keyboard can operate. Inline links are included:
   target size has an inline exemption, reachability does not. */
export const INTERACTIVE_SELECTOR = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const label = `(el) => {
  if (!el) return 'none';
  const cls = typeof el.className === 'string' && el.className.trim()
    ? '.' + el.className.trim().split(/\\s+/).join('.')
    : '';
  return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls;
}`;

export function interaction({ cdp, evaluate }: { cdp: Cdp; evaluate: Evaluate }) {
  /* Scroll the element into view, then return its first line box. A wrapped
     inline link owns several rects; the first line is the one a reader aims
     at, and a bounding box over the whole paragraph would hit the gaps. */
  async function boxes(selector: string, index = 0): Promise<Box | null> {
    return (await evaluate(`(() => {
      const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const visible = el.checkVisibility({ visibilityProperty: true });
      const rects = [...el.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      const r = rects[0] || el.getBoundingClientRect();
      const chain = [];
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      for (const start of [el, hit]) {
        for (let node = start; node; node = node.parentElement) {
          const name = (${label})(node);
          if (getComputedStyle(node).pointerEvents === 'none' && !chain.includes(name)) chain.push(name);
        }
      }
      return {
        visible,
        rect: { left: r.left, top: r.top, width: r.width, height: r.height },
        hit: (${label})(hit),
        chain,
        text: (el.textContent || '').trim().slice(0, 48),
      };
    })()`)) as Box | null;
  }

  /* One point on the surface. Used for hover, press, and click. */
  async function point(selector: string, index = 0): Promise<Point | null> {
    const box = await boxes(selector, index);
    if (!box) return null;
    return { x: box.rect.left + box.rect.width / 2, y: box.rect.top + box.rect.height / 2, ...box };
  }

  /* One element probe, shared by the single and bulk paths. The corners are
     deliberately absent: a pill radius makes a corner point land on the
     parent. */
  const PROBE = `(el) => {
    if (!el) return { ok: false, missing: true, failures: [{ point: 'element', hit: 'none' }] };
    /* An inert preview is intentionally outside the interaction tree; it is
       not a control a reader can reach, and the markup says so. */
    if (el.closest('[inert]')) return { ok: true, skipped: 'inert' };
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    if (!el.checkVisibility({ visibilityProperty: true })) {
      return { ok: true, skipped: 'hidden' };
    }
    const rects = [...el.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    const r = rects[0] || el.getBoundingClientRect();
    /* A skip link parked above the fold is a keyboard affordance, not a
       resting pointer target. Offscreen is not a hit-test failure. */
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) {
      return { ok: true, skipped: 'offscreen', rect: { left: r.left, top: r.top, width: r.width, height: r.height } };
    }
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const points = [['centre', x, y]];
    /* An inline link wraps across lines; its first rect can end inside a
       neighbouring word. The centre is the honest aim. */
    const inline = getComputedStyle(el).display === 'inline';
    if (!inline && r.width >= 4) points.push(['left', r.left + 1, y], ['right', r.right - 1, y]);
    if (!inline && r.height >= 4) points.push(['top', x, r.top + 1], ['bottom', x, r.bottom - 1]);
    const describe = ${label};
    const failures = [];
    let hitPoint = null;
    let centreOk = true;
    for (const [name, px, py] of points) {
      const hit = document.elementFromPoint(px, py);
      if (!hitPoint) hitPoint = hit;
      const inside = !!hit && (hit === el || el.contains(hit));
      if (name === 'centre') centreOk = inside;
      if (!inside) {
        const chain = [];
        for (const start of [el, hit]) {
          for (let node = start; node; node = node.parentElement) {
            const label = describe(node);
            if (getComputedStyle(node).pointerEvents === 'none' && !chain.includes(label)) chain.push(label);
          }
        }
        failures.push({ point: name, at: [Math.round(px), Math.round(py)], hit: describe(hit), chain });
      }
    }
    /* The action point is the centre, the same point Playwright's Receives
       Events check uses. Edge misses are coverage evidence: a composed hero can
       let a page layer cover the top pixel while the control stays usable. */
    return {
      ok: centreOk,
      centreOk,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
      hit: describe(hitPoint),
      failures: centreOk ? [] : failures,
      edgeFailures: failures.filter((failure) => failure.point !== 'centre'),
    };
  }`;

  async function probe(selector: string, index = 0): Promise<Probe> {
    return (await evaluate(`(() => {
      const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      return (${PROBE})(el);
    })()`)) as Probe;
  }

  /* One round trip for the whole sweep: the law probes every control on a
     route, and a call per element would dominate the suite. Each element still
     gets the same centre-and-edges test. */
  async function probeAll(selector: string): Promise<ProbeAll> {
    return (await evaluate(`(() => {
      const describe = ${label};
      const all = document.querySelectorAll(${JSON.stringify(selector)});
      const failures = [];
      for (const el of all) {
        const result = (${PROBE})(el);
        if (!result.ok) {
          failures.push({
            label: describe(el),
            text: (el.textContent || '').trim().slice(0, 48),
            failures: result.failures,
          });
        }
      }
      return { total: all.length, failures };
    })()`)) as ProbeAll;
  }

  async function realClick(selector: string, index = 0): Promise<Point> {
    const p = await point(selector, index);
    if (!p) throw new Error(`${selector}[${index}]: missing`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    return p;
  }

  async function hover(selector: string, index = 0): Promise<Point> {
    const p = await point(selector, index);
    if (!p) throw new Error(`${selector}[${index}]: missing`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none' });
    return p;
  }

  async function press(p: Point): Promise<void> {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  }

  async function release(p: Point): Promise<void> {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  }

  /* The pose a pointer sees. The surface owner is the control's marked box, or
     the control itself. `::before` is part of the pose: a current-row marker
     lives there, and a snapshot that ignored it would call the state silent. */
  const SNAPSHOT = `(surface) => {
    const cs = getComputedStyle(surface);
    const before = getComputedStyle(surface, '::before');
    return {
      props: {
        color: cs.color,
        fontWeight: cs.fontWeight,
        backgroundColor: cs.backgroundColor,
        backgroundImage: cs.backgroundImage,
        borderTopColor: cs.borderTopColor,
        borderTopWidth: cs.borderTopWidth,
        boxShadow: cs.boxShadow,
        outlineColor: cs.outlineColor,
        outlineStyle: cs.outlineStyle,
        outlineWidth: cs.outlineWidth,
        opacity: cs.opacity,
        transform: cs.transform,
        textDecorationLine: cs.textDecorationLine,
        filter: cs.filter,
        fill: cs.fill,
        stroke: cs.stroke,
        strokeWidth: cs.strokeWidth,
        strokeDasharray: cs.strokeDasharray,
      },
      before: {
        content: before.content,
        backgroundColor: before.backgroundColor,
        width: before.width,
        opacity: before.opacity,
      },
    };
  }`;

  async function style(selector: string, index = 0): Promise<Surface | null> {
    return (await evaluate(`(() => {
      const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      if (!el) return null;
      const surface = el.querySelector('[data-surface]') || el;
      return { surface: (${label})(surface), ...(${SNAPSHOT})(surface) };
    })()`)) as Surface | null;
  }

  /* Compare the same surface with and without one attribute. The attribute is
     set and restored in one evaluation, so a render cannot land between the
     two reads. The caller compares both the resting and hovered poses: a state
     that only differs at rest can still be a copy of hover. */
  /* A state probe injects a transition killer for the synchronous read. Under
     reduced motion Chromium still returns the outgoing pose for a 0.01ms
     transition; waiting a frame fixes that but lets a hydrated island re-render
     the node between reads. Killing the transition keeps both reads in one
     task, so the surface cannot be replaced and the pose cannot be stale. */
  const KILL = `(() => {
    const kill = document.createElement('style');
    kill.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
    document.head.append(kill);
    return kill;
  })()`;

  async function attributeDelta(
    selector: string,
    index: number,
    attribute: string,
    onValue: string | null = 'true',
  ): Promise<AttributeDelta | null> {
    return (await evaluate(`(() => {
      const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      if (!el) return null;
      const surface = el.querySelector('[data-surface]') || el;
      const snapshot = ${SNAPSHOT};
      const kill = ${KILL};
      try {
        const original = el.getAttribute(${JSON.stringify(attribute)});
        const readAt = (value) => {
          if (value === null) el.removeAttribute(${JSON.stringify(attribute)});
          else el.setAttribute(${JSON.stringify(attribute)}, value);
          return snapshot(surface);
        };
        const off = readAt(null);
        const on = readAt(${JSON.stringify(onValue)});
        if (original === null) el.removeAttribute(${JSON.stringify(attribute)});
        else el.setAttribute(${JSON.stringify(attribute)}, original);
        return { on, off, original };
      } finally {
        kill.remove();
      }
    })()`)) as AttributeDelta | null;
  }

  async function openDelta(selector: string, index = 0): Promise<OpenDelta | null> {
    return (await evaluate(`(() => {
      const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      if (!el) return null;
      const details = el.closest('details') || el;
      const surface = el.querySelector('[data-surface]') || el;
      const snapshot = ${SNAPSHOT};
      const kill = ${KILL};
      try {
        const original = details.open;
        const readAt = (value) => {
          details.open = value;
          return snapshot(surface);
        };
        const off = readAt(false);
        const on = readAt(true);
        details.open = original;
        return { on, off, original };
      } finally {
        kill.remove();
      }
    })()`)) as OpenDelta | null;
  }

  async function checkedDelta(selector: string, index = 0): Promise<CheckedDelta | null> {
    return (await evaluate(`(() => {
      const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      if (!el) return null;
      const surface = el.querySelector('[data-surface]') || el;
      const snapshot = ${SNAPSHOT};
      const kill = ${KILL};
      try {
        const original = el.checked;
        const readAt = (value) => {
          el.checked = value;
          return snapshot(surface);
        };
        const off = readAt(false);
        const on = readAt(true);
        el.checked = original;
        return { on, off, original };
      } finally {
        kill.remove();
      }
    })()`)) as CheckedDelta | null;
  }

  async function count(selector: string): Promise<number> {
    return (await evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`)) as number;
  }

  async function describe(selector: string, index = 0): Promise<Description | null> {
    return (await evaluate(`(() => {
      const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      const describe = ${label};
      return el ? {
        label: describe(el),
        visible: el.checkVisibility({ visibilityProperty: true }),
        attrs: {
          expanded: el.getAttribute('aria-expanded'),
          pressed: el.getAttribute('aria-pressed'),
          current: el.getAttribute('aria-current'),
          selected: el.getAttribute('aria-selected'),
          invalid: el.getAttribute('aria-invalid'),
          disabled: el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true',
          open: el.hasAttribute('open') || !!el.closest('details[open]'),
        },
      } : null;
    })()`)) as Description | null;
  }

  return {
    boxes, point, probe, probeAll, realClick, hover, press, release,
    style, attributeDelta, openDelta, checkedDelta, count, describe,
  };
}
