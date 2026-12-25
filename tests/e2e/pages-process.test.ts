/* Page contracts: process group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DIAGRAM_COPY_PROBE, formatDiagramCopy } from '../support/diagram-fit.ts';
import type { DiagramCopyIssue } from '../support/diagram-fit.ts';
import { ILLUSTRATION_PROBE, formatIllustrationViolation } from '../support/illustration.ts';
import type { IllustrationViolation } from '../support/illustration.ts';
import { CHAIN_ORDER_PROBE, READ_SHARED_GATES, READ_SHEETS, READ_SPLIT_NOTES, SHEET_PAGES, activePage, delay, errors, evaluate, goto, navigate, registerPagesHarness, setViewport, sharedGateProblems, sheetProblems, waitFor, waitForFonts } from '../support/pages-harness.ts';
import type { ChainOrderProbe, SharedGatesBox, SheetBox, SplitNotes } from '../support/pages-harness.ts';

registerPagesHarness();



/* A long linear flow keeps a folded landscape reading for the docs column.
   The full row stays unreachable there, so falling back to the column would
   waste the page width. */
test('diagrams: doc-roles paints the wrapped landscape reading in the docs column', async () => {
  for (const width of [1084, 1440] as const) {
    await setViewport(width, 900);
    await navigate('/diagrams/');
    const found = await evaluate<{
      reading: number;
      slot: number;
      canvas: { width: number; height: number };
      scroll: number;
      client: number;
    }>(`(() => {
      const figure = document.querySelector('[data-diagram-figure="doc-roles"]');
      const frames = [...figure.querySelectorAll('[data-component="Diagram"]')];
      const painted = frames.find((frame) => frame.getClientRects().length > 0);
      const canvas = painted.querySelector('[data-diagram-canvas]');
      const port = canvas.parentElement;
      const slot = figure.querySelector('[data-diagram-slot]');
      const box = canvas.getBoundingClientRect();
      return {
        reading: Number(painted.getAttribute('data-diagram-reading')),
        slot: slot.clientWidth,
        canvas: { width: box.width, height: box.height },
        scroll: port.scrollWidth,
        client: port.clientWidth,
      };
    })()`);
    assert.ok(!Number.isNaN(Number(found.reading)), `@${width}: the docs column paints a reading (${found.slot}px slot)`);
    assert.ok(found.canvas.width <= found.slot + 0.5, `@${width}: the wrapped reading fits its slot`);
    assert.ok(found.canvas.height < found.slot, `@${width}: the wrapped reading stays compact`);
    assert.ok(found.scroll <= found.client + 1, `@${width}: the wrapped frame holds its drawing`);
  }
});



/* Hovering a route lights that relation and dims the rest of the stage, so a
   dense architecture drawing reads one route at a time. The route centre, a
   point offset inside the invisible hit duplicate, and the route label all
   count as the route; leaving the stage restores the resting drawing. */
test('diagrams: hovering a route dims unrelated nodes and routes', async () => {
  await setViewport(1440, 900);
  await navigate('/batch/');
  const painted = (figureId: string) => `(() => {
    const figure = document.querySelector('[data-diagram-figure="${figureId}"]');
    return [...figure.querySelectorAll('[data-component="Diagram"]')].find((f) => f.getClientRects().length > 0);
  })()`;
  const read = () => evaluate<{
    nodes: string[]; edges: string[]; groups: string[]; labels: string[];
    cacheOpacity: number; nodeTransition: string;
  }>(`(() => {
    const frame = ${painted('batch-architecture')};
    const dimmed = (sel, attr) => [...frame.querySelectorAll(sel)].filter((el) => el.hasAttribute('data-dimmed')).map((el) => el.getAttribute(attr));
    const cache = frame.querySelector('[data-diagram-node="cache"]');
    return {
      nodes: dimmed('[data-diagram-node]', 'data-diagram-node'),
      edges: dimmed('[data-diagram-edge]', 'data-diagram-edge'),
      groups: dimmed('[data-diagram-group]', 'data-diagram-group'),
      labels: dimmed('[data-diagram-edge-label]', 'data-diagram-edge-label'),
      cacheOpacity: parseFloat(getComputedStyle(cache).opacity),
      nodeTransition: getComputedStyle(cache).transitionDuration,
    };
  })()`);
  const edgePoints = () => evaluate<{ x: number; y: number; ox: number; oy: number; lx: number; ly: number }>(`(() => {
    const frame = ${painted('batch-architecture')};
    const label = [...frame.querySelectorAll('[data-diagram-edge-label]')].find((el) => el.textContent.trim() === 'compatible call');
    const g = frame.querySelector('[data-diagram-edge="' + label.getAttribute('data-diagram-edge-label') + '"]');
    const connector = g.querySelector('[data-component="Connector"]');
    const path = [...connector.children].filter((el) => el.tagName === 'path').at(-1);
    const svg = frame.querySelector('svg');
    const ctm = svg.getScreenCTM();
    const toClient = (pt) => new DOMPoint(pt.x, pt.y).matrixTransform(ctm);
    const len = path.getTotalLength();
    const mid = path.getPointAtLength(len / 2);
    const near = path.getPointAtLength(len / 2 + 2);
    const dx = near.x - mid.x; const dy = near.y - mid.y;
    const norm = Math.hypot(dx, dy) || 1;
    const scale = Math.hypot(ctm.a, ctm.b) || 1;
    const centre = toClient(mid);
    const offset = toClient({ x: mid.x + (-dy / norm) * 4 / scale, y: mid.y + (dx / norm) * 4 / scale });
    const box = label.getBoundingClientRect();
    return { x: centre.x, y: centre.y, ox: offset.x, oy: offset.y, lx: box.left + box.width / 2, ly: box.top + box.height / 2 };
  })()`);
  await evaluate(`(() => { const f = ${painted('batch-architecture')}; f.scrollIntoView({ block: 'center' }); })()`);
  await delay(400);
  const rest = await read();
  assert.deepEqual(rest.nodes, [], 'no node dims at rest');
  assert.deepEqual(rest.edges, [], 'no route dims at rest');
  const point = await edgePoints();
  await waitFor(() => evaluate<boolean>(`document.querySelector('[data-diagram-figure="batch-architecture"]').dataset.diagramFocus === 'ready'`), 10000, 'diagram focus enhancer');
  const page = activePage();
  await page.mouse.move(point.x, point.y);
  await waitFor(() => evaluate<boolean>(`(() => { const f = ${painted('batch-architecture')}; return f.querySelector('[data-diagram-node="cache"]').hasAttribute('data-dimmed'); })()`), 5000, 'route hover dims the cache tile');
  const lit = await read();
  assert.ok(lit.nodes.includes('cache') && lit.nodes.includes('credentials'), 'unrelated tiles dim');
  assert.ok(!lit.nodes.includes('proxy') && !lit.nodes.includes('router'), 'route end tiles stay lit');
  assert.ok(!lit.edges.includes('edge-8') && lit.edges.includes('edge-9'), 'the hovered route stays lit and its sibling dims');
  assert.ok(!lit.labels.includes('edge-8'), 'the route label stays lit');
  assert.ok(!lit.groups.includes('vm') && !lit.groups.includes('host') && lit.groups.includes('external'), 'end bands stay lit and unrelated bands dim');
  await page.mouse.move(point.ox, point.oy);
  await delay(300);
  const offset = await read();
  assert.ok(!offset.edges.includes('edge-8'), 'a point inside the hit duplicate still counts as the route');
  await page.mouse.move(point.lx, point.ly);
  await delay(300);
  const labelled = await read();
  assert.ok(!labelled.edges.includes('edge-8'), 'hovering the route label counts as the route');
  await page.mouse.move(8, 8);
  await waitFor(() => evaluate<boolean>(`(() => { const f = ${painted('batch-architecture')}; return f.querySelectorAll('[data-dimmed]').length === 0; })()`), 5000, 'leaving the stage restores every element');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.mouse.move(point.x, point.y);
  await waitFor(() => evaluate<boolean>(`(() => { const f = ${painted('batch-architecture')}; return parseFloat(getComputedStyle(f.querySelector('[data-diagram-node="cache"]')).opacity) < 0.5; })()`), 5000, 'reduced motion lands the dim at once');
  const still = await read();
  assert.ok(parseFloat(still.nodeTransition) < 0.001, 'reduced motion removes the transition but keeps the end state');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await navigate('/diagrams/');
  await waitFor(() => evaluate<boolean>(`document.querySelector('[data-diagram-figure="doc-roles"]').dataset.diagramFocus === 'ready'`), 10000, 'diagram focus enhancer');
  await evaluate(`(() => { const f = ${painted('doc-roles')}; f.querySelector('[data-diagram-node="classifier"] a').focus(); })()`);
  await delay(400);
  const focused = await evaluate<{ dimmed: string[] }>(`(() => {
    const f = ${painted('doc-roles')};
    return { dimmed: [...f.querySelectorAll('[data-diagram-node]')].filter((el) => el.hasAttribute('data-dimmed')).map((el) => el.getAttribute('data-diagram-node')) };
  })()`);
  assert.ok(focused.dimmed.length > 0, 'keyboard focus dims unrelated tiles');
  assert.ok(!focused.dimmed.includes('classifier'), 'the focused tile stays lit');
});

/* Each diagram owns its detail state. The role, shape, repeat, and truth
   figures live on one page and must select, mark, and link independently. */
test('diagrams: tiles open scoped detail panels independently', async () => {
  await setViewport(1440, 900);
  await navigate('/diagrams/');
  await waitFor(
    () => evaluate(`document.querySelectorAll('[data-diagram-figure][data-detail="ready"]').length >= 4`),
    10000,
    'detail switches',
  );
  const read = () => evaluate<{
    roles: string[]; shapes: string[]; repeats: string[]; truth: string[];
    hash: string; focus: string; marked: string | null; text: string;
  }>(`(() => {
    const figure = (id) => document.querySelector('[data-diagram-figure="' + id + '"]');
    const visible = (id) => [...figure(id).querySelectorAll('[data-detail-panel]')]
      .filter((panel) => panel.getClientRects().length > 0)
      .map((panel) => panel.id);
    const open = figure('doc-roles').querySelector('[data-detail-panel]:not([hidden])');
    const link = [...figure('doc-roles').querySelectorAll('[data-diagram-node="classifier"] a')]
      .find((node) => node.getClientRects().length > 0);
    return {
      roles: visible('doc-roles'),
      shapes: visible('doc-flows'),
      repeats: visible('doc-repeats'),
      truth: visible('doc-inspector'),
      hash: location.hash,
      focus: document.activeElement ? document.activeElement.textContent : '',
      marked: link ? link.getAttribute('aria-current') : null,
      text: open ? open.textContent : '',
    };
  })()`);
  const start = await read();
  assert.deepEqual(start.roles, [], 'no role panel opens before selection');
  assert.deepEqual(start.shapes, [], 'no shape panel opens before selection');
  assert.deepEqual(start.repeats, [], 'no repeat panel opens before selection');
  assert.deepEqual(start.truth, [], 'no truth panel opens before selection');
  assert.equal(start.marked, null, 'no tile is marked before selection');
  await evaluate(`(() => {
    const tile = [...document.querySelectorAll('[data-diagram-figure="doc-roles"] [data-diagram-node="classifier"] a')]
      .find((node) => node.getClientRects().length > 0);
    tile.click();
  })()`);
  const roles = await read();
  assert.deepEqual(roles.roles, ['vocabulary-figure-detail-classifier'], 'the classifier tile opens its role panel');
  assert.deepEqual(roles.truth, [], 'the other diagram keeps its empty rail');
  assert.equal(roles.hash, '#vocabulary-figure-detail-classifier', 'the scoped panel is linkable');
  assert.match(roles.focus, /Classifier/, 'focus lands on the panel heading');
  assert.equal(roles.marked, 'location', 'the chosen tile carries the selection');
  assert.match(roles.text, /Model classifier/, 'the panel carries the role label');
  assert.match(roles.text, /Dotted/, 'the panel carries the channel');
  assert.match(roles.text, /Strong/, 'the panel carries the weight');
  await evaluate(`(() => {
    const tile = [...document.querySelectorAll('[data-diagram-figure="doc-flows"] [data-diagram-node="prepare"] a')]
      .find((node) => node.getClientRects().length > 0);
    tile.click();
  })()`);
  const shapes = await read();
  assert.deepEqual(shapes.shapes, ['rendering-flows-detail-hexagon'], 'the prepare tile opens its shape panel');
  assert.deepEqual(shapes.roles, ['vocabulary-figure-detail-classifier'], 'the roles panel stays selected');
  assert.deepEqual(shapes.repeats, [], 'the repeat panel keeps its empty rail');
  assert.equal(shapes.hash, '#rendering-flows-detail-hexagon', 'the shape panel is linkable');
  assert.match(shapes.focus, /Prepare/, 'focus lands on the shape panel heading');
  const shapeText = await evaluate<string>(`document.querySelector('#rendering-flows-detail-hexagon').textContent`);
  assert.match(shapeText, /Preparation/, 'the shape panel carries the shape label');
  assert.match(shapeText, /notation/, 'the shape panel carries the shape kind');
  assert.match(shapeText, /4/, 'the shape panel carries the key order');
  await evaluate(`(() => {
    const tile = [...document.querySelectorAll('[data-diagram-figure="doc-inspector"] [data-diagram-node="compile"] a')]
      .find((node) => node.getClientRects().length > 0);
    tile.click();
  })()`);
  const both = await read();
  assert.deepEqual(both.roles, ['vocabulary-figure-detail-classifier'], 'the roles panel stays selected');
  assert.deepEqual(both.shapes, ['rendering-flows-detail-hexagon'], 'the shape panel stays selected');
  assert.deepEqual(both.truth, ['truth-figure-detail-compile'], 'the truth panel selects its own target');
  assert.equal(await evaluate('document.querySelectorAll("#vocabulary-roles, #vocabulary-shapes, #vocabulary-kinds").length'), 0, 'the tables are gone');
  assert.deepEqual(errors, []);
});



/* The drawing is the page, so it must keep its four-row wide reading in a
   desktop slot and fall back to the column when the slot is narrower. */
test('precommit: the map paints the widest reading that fits the slot', async () => {
  for (const [width, height] of [[1440, 900], [1216, 900], [1024, 900], [375, 812]] as const) {
    await setViewport(width, height);
    await navigate('/process/precommit-review/');
    const reading = await evaluate<{ reading: number; widths: number[]; slot: number; scroll: number; client: number; portrait: boolean }>(`(() => {
      const measure = (canvas) => {
        const style = getComputedStyle(canvas);
        const w = parseFloat(style.getPropertyValue('--diagram-w')) || 0;
        const h = parseFloat(style.getPropertyValue('--diagram-h')) || 0;
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:calc(' + w
          + ' * var(--graphics-unit));block-size:calc(' + h + ' * var(--graphics-unit))';
        document.body.append(probe);
        const box = probe.getBoundingClientRect().width;
        probe.remove();
        return box;
      };
      const figure = document.querySelector('#map [data-diagram-figure]');
      const slotEl = figure.querySelector('[data-diagram-slot]');
      const slot = slotEl ? slotEl.clientWidth : figure.clientWidth;
      const frames = [...figure.querySelectorAll('[data-diagram-reading]')];
      const painted = frames.find((frame) => frame.getClientRects().length > 0);
      const canvas = painted ? painted.querySelector('[data-diagram-canvas]') : null;
      const port = canvas ? canvas.parentElement : null;
      return {
        reading: painted ? Number(painted.getAttribute('data-diagram-reading')) : -1,
        widths: frames.map((frame) => measure(frame.querySelector('[data-diagram-canvas]'))),
        slot,
        scroll: port ? port.scrollWidth : 0,
        client: port ? port.clientWidth : 0,
        portrait: window.matchMedia('(orientation: portrait)').matches,
      };
    })()`);
    const fitting = reading.widths
      .map((widthPx, index) => ({ index, widthPx }))
      .filter((candidate) => candidate.widthPx <= reading.slot + 0.5);
    const expected = reading.portrait || fitting.length === 0
      ? 0
      : fitting.reduce((best, candidate) => candidate.widthPx > best.widthPx ? candidate : best).index;
    assert.equal(reading.reading, expected, `@${width}: the map paints the widest reading that fits (${reading.widths.join('/')} in ${reading.slot})`);
    if ((reading.widths[reading.reading] || 0) <= reading.slot + 0.5) {
      assert.ok(reading.scroll <= reading.client + 1, `@${width}: the selected frame holds its drawing (${reading.scroll} of ${reading.client})`);
    }
    const copy = await evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE);
    assert.deepEqual(copy.map((entry) => formatDiagramCopy(entry, `@${width}`)), [], `@${width}: the map copy shares one column`);
  }
});



/* The tile is the index. One panel opens, the tile states the choice, and the
   choice is linkable, so the page needs no second list of its own. */
test('precommit: a tile opens its step detail beside the drawing', async () => {
  await setViewport(1440, 900);
  await navigate('/process/precommit-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
  const read = () => evaluate<{ visible: string[]; hash: string; focus: string; marked: string | null; rail: boolean }>(`(() => {
    const panels = [...document.querySelectorAll('[data-detail-panel]')];
    const set = document.querySelector('[data-detail-set]');
    const canvas = [...document.querySelectorAll('#map [data-diagram]')].find((node) => node.getClientRects().length);
    const inspector = document.querySelector('[data-diagram-inspector]');
    return {
      visible: panels.filter((panel) => panel.getClientRects().length > 0).map((panel) => panel.id),
      hash: location.hash,
      focus: document.activeElement ? document.activeElement.textContent : '',
      marked: [...document.querySelectorAll('[data-diagram-node="stage"] a')]
        .find((node) => node.getClientRects().length > 0)?.getAttribute('aria-current') ?? null,
      rail: Boolean(set && canvas && inspector
        && inspector.getBoundingClientRect().left > canvas.getBoundingClientRect().right),
    };
  })()`);
  const start = await read();
  assert.deepEqual(start.visible, [], 'no panel opens before selection');
  assert.equal(start.hash, '', 'the page starts without a panel hash');
  assert.equal(start.rail, true, 'the rail sits beside the drawing');
  await evaluate('[...document.querySelectorAll(\'[data-diagram-node="stage"] a\')].find((node) => node.getClientRects().length > 0).click()');
  const opened = await read();
  assert.deepEqual(opened.visible, ['map-diagram-detail-step-stage'], 'the chosen panel replaces the open one');
  assert.equal(opened.hash, '#map-diagram-detail-step-stage', 'the choice is linkable');
  assert.match(opened.focus, /Stage diff/, 'focus lands on the panel heading');
  assert.equal(opened.marked, 'location', 'the chosen tile carries the selection');
  assert.deepEqual(errors, []);
});



test('precommit: the detail panel reads as part of the diagram frame', async () => {
  await setViewport(1440, 900);
  await navigate('/process/precommit-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
  await evaluate('[...document.querySelectorAll(\'[data-diagram-node="detect"] a\')].find((node) => node.getClientRects().length > 0).click()');
  await waitFor(() => evaluate(`(() => {
    const figure = document.querySelector('#map [data-diagram-figure]');
    const inspector = figure.querySelector('[data-diagram-inspector]');
    const body = figure.querySelector('[data-diagram-body]');
    return Math.abs(inspector.getBoundingClientRect().top - body.getBoundingClientRect().top) <= 2;
  })()`), 2000, 'panel rail alignment');
  const read = await evaluate<{
    panelBorder: string; panelBg: string; panelLeft: number; panelRight: number;
    frameLeft: number; frameRight: number; frameBg: string; seam: number;
    inspectorTop: number; bodyTop: number; current: boolean;
    tileRole: string | null; panelRole: string | null;
  }>(`(() => {
    const figure = document.querySelector('#map [data-diagram-figure]');
    const panel = figure.querySelector('[data-detail-panel]:not([hidden])');
    const inspector = figure.querySelector('[data-diagram-inspector]');
    const body = figure.querySelector('[data-diagram-body]');
    const rail = figure.querySelector('[data-diagram-rail]');
    const tile = [...figure.querySelectorAll('[data-diagram-node="detect"] a')]
      .find((node) => node.getClientRects().length > 0);
    const node = tile.closest('[data-diagram-node]');
    const panelBox = panel.getBoundingClientRect();
    const frameBox = body.getBoundingClientRect();
    return {
      panelBorder: getComputedStyle(panel).borderTopWidth,
      panelBg: getComputedStyle(panel).backgroundColor,
      panelLeft: panelBox.left, panelRight: panelBox.right,
      frameLeft: frameBox.left, frameRight: frameBox.right,
      frameBg: getComputedStyle(body).backgroundColor,
      seam: parseFloat(getComputedStyle(rail).borderLeftWidth),
      inspectorTop: inspector.getBoundingClientRect().top,
      bodyTop: body.getBoundingClientRect().top,
      current: panel.hasAttribute('data-current'),
      tileRole: node.getAttribute('data-diagram-role'),
      panelRole: panel.getAttribute('data-diagram-role'),
    };
  })()`);
  assert.equal(read.panelBorder, '0px', 'the rail panel paints no independent border');
  assert.equal(read.panelBg, 'rgba(0, 0, 0, 0)', 'the rail panel paints no independent fill');
  assert.notEqual(read.frameBg, 'rgba(0, 0, 0, 0)', 'the shared diagram frame owns the surface');
  assert.ok(read.seam > 0, 'the shared frame owns one seam between drawing and rail');
  assert.ok(read.panelLeft >= read.frameLeft && read.panelRight <= read.frameRight + 0.5,
    'the panel sits inside the shared frame');
  assert.equal(read.current, true, 'the panel carries the selected state');
  assert.equal(read.panelRole, read.tileRole, 'the panel and its tile carry one role');
  assert.ok(Math.abs(read.inspectorTop - read.bodyTop) <= 2,
    `the rail starts at the diagram body top (${read.inspectorTop} vs ${read.bodyTop})`);
  assert.deepEqual(errors, []);
});



test('precommit: ledger schema pairs copy and code as a hero band', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/process/precommit-review/');
    const probe = await evaluate<{
      overflow: number;
      section: { left: number; right: number };
      header: { left: number; right: number; top: number; bottom: number; width: number };
      code: { left: number; right: number; top: number; bottom: number; width: number };
    } | null>(`(() => {
      const section = document.querySelector('#ledger');
      const header = section ? section.querySelector('[data-component="Header"]') : null;
      const code = section ? section.querySelector('[data-code-block]') : null;
      if (!section || !header || !code) return null;
      const box = (el) => {
        const rect = el.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width };
      };
      return { overflow: document.documentElement.scrollWidth - innerWidth, section: box(section), header: box(header), code: box(code) };
    })()`);
    assert.ok(probe, `@${width}: the ledger section renders its header and code`);
    assert.ok(probe.overflow <= 1, `@${width}: the page has no horizontal overflow`);
    assert.ok(probe.code.left >= probe.section.left - 1 && probe.code.right <= probe.section.right + 1,
      `@${width}: the code stays inside the section`);
    if (width === 1440) {
      assert.ok(Math.abs(probe.header.top - probe.code.top) <= 1,
        `@${width}: copy and code share one top line (${probe.header.top} / ${probe.code.top})`);
      assert.ok(probe.header.right < probe.code.left,
        `@${width}: copy sits left of the code (${probe.header.right} / ${probe.code.left})`);
    } else {
      assert.ok(probe.code.top >= probe.header.bottom - 1,
        `@${width}: code stacks below the copy (${probe.code.top} / ${probe.header.bottom})`);
      assert.ok(Math.abs(probe.code.left - probe.header.left) <= 1,
        `@${width}: stacked copy and code share a left edge`);
    }
  }
  assert.deepEqual(errors, []);
});



test('precommit: the ledger panel links to the schema section', async () => {
  for (const width of [1440, 390]) {
    await setViewport(width, 900);
    await navigate('/process/precommit-review/');
    await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
    await evaluate('[...document.querySelectorAll(\'[data-diagram-node="create-ledger"] a\')].find((node) => node.getClientRects().length > 0).click()');
    const panel = await evaluate<{ code: number; link: string }>(`(() => {
      const open = document.querySelector('#map-diagram-detail-step-create-ledger');
      const link = open ? open.querySelector('a[href="#ledger"]') : null;
      return { code: open ? open.querySelectorAll('pre').length : -1, link: link && link.getClientRects().length ? link.textContent : '' };
    })()`);
    assert.equal(panel.code, 0, `@${width}: the panel carries no code block`);
    assert.match(panel.link, /ledger entry shape/i, `@${width}: the panel links to the schema`);
    await evaluate('document.querySelector(\'#map-diagram-detail-step-create-ledger a[href="#ledger"]\').click()');
    await waitFor(() => evaluate('location.hash === "#ledger"'), 5000, 'ledger anchor');
    await waitFor(() => evaluate(`(() => {
      const ledger = document.querySelector('#ledger');
      if (!ledger) return false;
      const rect = ledger.getBoundingClientRect();
      return rect.top < innerHeight && rect.bottom > 0;
    })()`), 5000, 'ledger section in view');
    const target = await evaluate<{ code: string; sheet: boolean }>(`(() => {
      const block = document.querySelector('#ledger pre');
      const set = document.querySelector('[data-detail-set]');
      return {
        code: block ? block.textContent : '',
        sheet: Boolean(set && set.hasAttribute('data-open')),
      };
    })()`);
    assert.match(target.code, /interface LedgerEntry/, `@${width}: ledger interface is in the schema section`);
    assert.match(target.code, /actionFiles: string\[\] \| null/, `@${width}: the interface includes claimed files`);
    assert.equal(target.sheet, false, `@${width}: the sheet closes before the jump`);
  }
  assert.deepEqual(errors, []);
});



test('precommit: the routing figure stays inside the page column', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/process/precommit-review/');
    const probe = await evaluate<{
      overflow: number;
      section: { left: number; right: number } | null;
      header: { bottom: number } | null;
      figure: { left: number; right: number; top: number } | null;
      scene: { left: number; right: number } | null;
    }>(`(() => {
      const box = (el) => {
        const rect = el.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      };
      const section = document.querySelector('#routing');
      const header = section ? section.querySelector('[data-component="Header"]') : null;
      const figure = section ? section.querySelector('[data-component="ArtScene"]') : null;
      const scene = section ? section.querySelector('[data-art]') : null;
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        section: section ? box(section) : null,
        header: header ? box(header) : null,
        figure: figure ? box(figure) : null,
        scene: scene ? box(scene) : null,
      };
    })()`);
    assert.ok(probe.section && probe.header && probe.figure && probe.scene,
      `@${width}: the routing section, header, and figure render`);
    assert.ok(probe.overflow <= 1, `@${width}: the page has no horizontal overflow`);
    assert.ok(probe.figure.left >= probe.section.left - 1 && probe.figure.right <= probe.section.right + 1,
      `@${width}: the routing figure stays inside the section`);
    assert.ok(probe.figure.top >= probe.header.bottom - 1, `@${width}: the figure sits below the section header`);
    assert.ok(probe.scene.left >= probe.figure.left - 1 && probe.scene.right <= probe.figure.right + 1,
      `@${width}: the scene stays inside its frame`);
  }
  assert.deepEqual(errors, []);
});



test('precommit: the routing figure holds one grid, axis, and scene order', async () => {
  for (const width of [1440, 1025, 1024, 768, 390]) {
    await setViewport(width, 900);
    await navigate('/process/precommit-review/');
    const probe = await evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    const at = { page: 'process-precommit-review', viewport: `${width}x900` };
    assert.equal(probe.length, 0, probe.map((found) => formatIllustrationViolation(found, at)).join('\n'));
    const ids = await evaluate<string[]>(
      `[...document.querySelectorAll('#routing [data-art-part]')].map((el) => el.getAttribute('data-art-part') || '')`
    );
    assert.deepEqual(ids, ['classifier', 'review', 'gate', 'fast', 'code'],
      `@${width}: figures keep scene order`);
    assert.ok(await evaluate<boolean>(`Boolean(document.querySelector('#routing [data-illustration-rail]'))`),
      `@${width}: the code rail anchors the scene`);
  }
  assert.deepEqual(errors, []);
});



test('precommit: the routing story is visible after the illustration', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/process/precommit-review/');
    const story = await evaluate<{ visible: boolean[]; ordered: boolean; link: string; overflow: number }>(`(() => {
      const section = document.querySelector('#routing');
      const figure = section?.querySelector('[data-component="ArtScene"]');
      const headings = [...(section?.querySelectorAll('h2, h3, h4') || [])];
      const paragraphs = [...(section?.querySelectorAll('p') || [])];
      const titles = ['Choose where judgment matters.', 'Check the evidence, not the claim.', 'Bound the run.'];
      const excerpts = ['A classifier selects', 'Reviewers return structured findings', 'The run stops after'];
      const parts = titles.flatMap((title, i) => [headings.find((el) => el.textContent.trim() === title),
        paragraphs.find((el) => el.textContent.includes(excerpts[i]))]);
      const link = section?.querySelector('a[href="/process/gates/"]');
      const nodes = [figure, ...parts, link];
      return {
        visible: nodes.map((el) => Boolean(el && el.getClientRects().length &&
          getComputedStyle(el).visibility === 'visible' && !el.closest('details:not([open])'))),
        ordered: nodes.every((el, i) => i === 0 || Boolean(nodes[i - 1] && el &&
          (nodes[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))),
        link: link?.textContent || '',
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    })()`);
    assert.ok(story.visible.every(Boolean), `@${width}: the figure, story and gates link are visible`);
    assert.ok(story.ordered, `@${width}: the narrative follows the figure in reading order`);
    assert.match(story.link, /review gates page/i, `@${width}: the story links to the shared gates`);
    assert.ok(story.overflow <= 1, `@${width}: the story does not widen the page`);
  }
  assert.deepEqual(errors, []);
});



/* The drawing is taller than the viewport. A reader who reaches the proof band
   must still see the detail for that tile without losing the tile itself. */
test('precommit: a bottom tile keeps its detail in view', async () => {
  await setViewport(1440, 900);
  await navigate('/process/precommit-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
  const before = await evaluate<{ scrolled: number; top: number }>(`(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length > 0);
    tile.scrollIntoView({ block: 'center', behavior: 'instant' });
    return { scrolled: window.scrollY, top: tile.getBoundingClientRect().top };
  })()`);
  assert.ok(before.scrolled > 0, 'the bottom tile is reached by scrolling');
  await evaluate('[...document.querySelectorAll(\'[data-diagram-node="tests"] a\')].find((node) => node.getClientRects().length > 0).click()');
  const after = await evaluate<{ visible: string[]; top: number; bottom: number; pin: number; tileTop: number; sticky: string }>(`(() => {
    const inspector = document.querySelector('[data-diagram-inspector]');
    const panel = [...document.querySelectorAll('[data-detail-panel]')].find((node) => node.getClientRects().length);
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length > 0);
    return {
      visible: [panel?.id ?? ''],
      top: Math.round(inspector.getBoundingClientRect().top),
      bottom: Math.round(inspector.getBoundingClientRect().bottom),
      pin: parseFloat(getComputedStyle(inspector).top),
      tileTop: Math.round(tile.getBoundingClientRect().top),
      sticky: getComputedStyle(inspector).position,
    };
  })()`);
  assert.deepEqual(after.visible, ['map-diagram-detail-step-tests'], 'the proof tile opens its panel');
  assert.equal(after.sticky, 'sticky', 'the inspector stays pinned in its column');
  assert.ok(Math.abs(after.top - after.pin) <= 2, `the inspector starts at its sticky top (${after.top} vs ${after.pin})`);
  assert.ok(after.bottom <= 900, `the inspector stays inside the viewport (${after.bottom})`);
  assert.ok(after.tileTop >= 0, `the chosen tile stays visible (${after.tileTop})`);
  assert.deepEqual(errors, []);
});



/* The tile states are one interaction language: hover and press wash the role
   fill, selection adds a hairline keyline, and a shape paints the state on its
   contour instead of its bounding box. */
test('precommit: diagram tiles paint distinct pointer and selection states', async () => {
  await setViewport(1440, 900);
  const target = activePage();
  await target.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await navigate('/process/precommit-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');

  const read = (nodeId: string) => evaluate<{
    bg: string; border: string; fill: string; stroke: string; strokeWidth: string; outline: string;
    transition: string; box: number[]; current: string | null;
  }>(`(() => {
    const link = [...document.querySelectorAll('[data-diagram-node="${nodeId}"] a')]
      .find((node) => node.getClientRects().length > 0);
    const surface = link.querySelector('[data-surface]');
    const linkStyle = getComputedStyle(link);
    const style = getComputedStyle(surface);
    const box = link.getBoundingClientRect();
    return {
      bg: style.backgroundImage,
      border: style.borderTopColor,
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth,
      outline: linkStyle.outlineStyle,
      transition: style.transitionProperty,
      box: [box.left, box.top, box.width, box.height],
      current: link.getAttribute('aria-current'),
    };
  })()`);

  const pointOf = (nodeId: string) => evaluate<{ x: number; y: number }>(`(() => {
    const link = [...document.querySelectorAll('[data-diagram-node="${nodeId}"] a')]
      .find((node) => node.getClientRects().length > 0);
    link.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = link.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  })()`);

  const cardRest = await read('prove');
  assert.match(cardRest.transition, /--_state|border-color/, 'the card state rides the motion timeline');
  const cardPoint = await pointOf('prove');
  await target.mouse.move(cardPoint.x, cardPoint.y);
  await delay(250);
  const cardHover = await read('prove');
  assert.notEqual(cardHover.bg, cardRest.bg, 'hover washes the card fill');
  await target.mouse.down();
  await delay(250);
  const cardPress = await read('prove');
  assert.notEqual(cardPress.bg, cardHover.bg, 'press deepens the card wash');
  await target.mouse.up();
  await target.mouse.move(1, 1);
  await delay(250);

  const shapeRest = await read('gate');
  assert.match(shapeRest.transition, /fill/, 'the shape state rides the motion timeline');
  assert.equal(shapeRest.outline, 'none', 'a contour owns no rectangular outline at rest');
  const shapePoint = await pointOf('gate');
  await target.mouse.move(shapePoint.x, shapePoint.y);
  await delay(250);
  const shapeHover = await read('gate');
  assert.notEqual(shapeHover.fill, shapeRest.fill, 'hover washes the contour fill');
  await target.mouse.down();
  await delay(250);
  const shapePress = await read('gate');
  assert.notEqual(shapePress.fill, shapeHover.fill, 'press deepens the contour wash');
  await target.mouse.up();
  await waitFor(() => evaluate(`[...document.querySelectorAll('[data-diagram-node="gate"] a')]
    .find((node) => node.getClientRects().length > 0)?.getAttribute('aria-current') === 'location'`), 5000, 'shape selection');
  await delay(250);
  const shapeSelected = await read('gate');
  assert.notEqual(shapeSelected.stroke, shapeRest.stroke, 'selection moves the contour keyline');
  assert.notEqual(shapeSelected.fill, shapeRest.fill, 'selection washes the contour fill');
  assert.equal(shapeSelected.outline, 'none', 'a contour selection paints no rectangular outline');
  assert.deepEqual(shapeSelected.box.slice(2), shapeRest.box.slice(2), 'state paint does not move the tile');
  assert.deepEqual(errors, []);
});



/* A narrow diagram block cannot hold a rail beside the drawing, so the detail
   becomes a dismissible sheet. It opens on a tap, keeps the chosen tile visible,
   and returns focus to that tile when closed. */
test('precommit: a narrow block opens the step sheet', async () => {
  await setViewport(375, 812);
  await navigate('/process/precommit-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
  const closed = await evaluate<{ display: string; fixed: string }>(`(() => {
    const set = document.querySelector('[data-detail-set]');
    return { display: getComputedStyle(set).display, fixed: getComputedStyle(set).position };
  })()`);
  assert.equal(closed.display, 'none', 'the sheet starts closed');
  assert.equal(closed.fixed, 'fixed', 'the narrow detail is the sheet pose');
  const targets = await evaluate<{ tile: number; close: number; touch: string }>(`(() => {
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length);
    const close = document.querySelector('[data-detail-panel] [data-detail-close]');
    return {
      tile: tile ? Math.min(tile.getBoundingClientRect().width, tile.getBoundingClientRect().height) : 0,
      close: close ? Math.min(close.getBoundingClientRect().width, close.getBoundingClientRect().height) : 0,
      touch: tile ? getComputedStyle(tile).touchAction : '',
    };
  })()`);
  assert.ok(targets.tile >= 44, `the tile is a touch target (${targets.tile})`);
  assert.equal(targets.touch, 'manipulation', 'the tile removes the double-tap delay');
  await evaluate(`(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length > 0);
    tile.scrollIntoView({ block: 'center', behavior: 'instant' });
    tile.click();
  })()`);
  const opened = await evaluate<{ open: boolean; role: string | null; sheetTop: number; tileBottom: number; close: number; focus: string }>(`(() => {
    const set = document.querySelector('[data-detail-set]');
    const panel = [...document.querySelectorAll('[data-detail-panel]')].find((node) => node.getClientRects().length);
    const close = panel.querySelector('[data-detail-close]');
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length);
    return {
      open: set.hasAttribute('data-open'),
      role: set.getAttribute('data-role'),
      sheetTop: Math.round(set.getBoundingClientRect().top),
      tileBottom: Math.round(tile.getBoundingClientRect().bottom),
      close: Math.min(close.getBoundingClientRect().width, close.getBoundingClientRect().height),
      focus: document.activeElement ? document.activeElement.textContent : '',
    };
  })()`);
  assert.equal(opened.open, true, 'the tap opens the sheet');
  assert.equal(opened.role, 'transient', 'the sheet declares its transient role');
  assert.ok(opened.close >= 44, `the close control is a touch target (${opened.close})`);
  assert.ok(opened.tileBottom <= opened.sheetTop, `the chosen tile stays above the sheet (${opened.tileBottom} > ${opened.sheetTop})`);
  assert.match(opened.focus, /Run tests/, 'focus lands on the panel heading');
  await evaluate(`document.querySelector('[data-detail-panel]:not([hidden]) [data-detail-close]').click()`);
  const restored = await evaluate<{ open: boolean; display: string; focus: string; current: string | null }>(`(() => {
    const set = document.querySelector('[data-detail-set]');
    const tile = [...document.querySelectorAll('[data-diagram-node="tests"] a')]
      .find((node) => node.getClientRects().length);
    return {
      open: set.hasAttribute('data-open'),
      display: getComputedStyle(set).display,
      focus: document.activeElement ? document.activeElement.textContent : '',
      current: tile?.getAttribute('aria-current') ?? null,
    };
  })()`);
  assert.equal(restored.open, false, 'the close control dismisses the sheet');
  assert.equal(restored.display, 'none', 'the closed sheet paints nothing');
  assert.match(restored.focus, /Run tests/, 'focus returns to the chosen tile');
  assert.equal(restored.current, 'location', 'the chosen tile keeps its selection');
  assert.deepEqual(errors, []);
});



/* Without script the page is the whole document: every panel reads in order,
   and every tile link resolves to one of them. */
test('precommit: every step detail reads without script', async () => {
  await setViewport(1440, 900);
  await navigate('/process/precommit-review/', { scripts: false });
  const page = await evaluate<{ visible: number; total: number; unresolved: string[]; phrases: string; code: string; link: string }>(`(() => {
    const map = document.querySelector('#map');
    const panels = [...document.querySelectorAll('[data-detail-panel]')];
    const anchors = [...document.querySelectorAll('[data-diagram-node] a, #map-diagram-detail-step-create-ledger a[href^="#"]')];
    const ledgerLink = document.querySelector('#map-diagram-detail-step-create-ledger a[href="#ledger"]');
    const code = document.querySelector('#ledger pre');
    return {
      total: panels.length,
      visible: panels.filter((panel) => panel.getClientRects().length > 0).length,
      unresolved: anchors
        .map((link) => link.getAttribute('href'))
        .filter((hash) => !document.querySelector(hash)),
      phrases: map ? map.textContent : '',
      link: ledgerLink ? ledgerLink.textContent : '',
      code: code ? code.textContent : '',
    };
  })()`);
  assert.ok(page.total > 0, 'step panels exist');
  assert.equal(page.visible, page.total, 'every panel reads without script');
  assert.deepEqual(page.unresolved, [], 'every tile and panel link resolves');
  assert.match(page.link, /ledger entry shape/i, 'the ledger link reads without script');
  assert.match(page.code, /interface LedgerEntry/, 'the ledger structure reads without script');
  for (const phrase of [/baseline/i, /sweep/i, /ledger/i, /out-of-scope/i, /full suite/i, /approved/i, /stopped/i]) {
    assert.match(page.phrases, phrase, `the map explains ${phrase}`);
  }
  assert.deepEqual(errors, []);
});



test('pr review: a tile opens its step detail beside the drawing', async () => {
  await setViewport(1440, 900);
  await navigate('/process/pr-review/');
  await waitFor(() => evaluate(`Boolean(document.querySelector('[data-diagram-figure][data-detail="ready"]'))`), 10000, 'detail switch');
  const read = () => evaluate<{ visible: string[]; hash: string; focus: string; marked: string | null; rail: boolean }>(`(() => {
    const panels = [...document.querySelectorAll('[data-detail-panel]')];
    const set = document.querySelector('[data-detail-set]');
    const canvas = [...document.querySelectorAll('#map [data-diagram]')].find((node) => node.getClientRects().length);
    const inspector = document.querySelector('[data-diagram-inspector]');
    return {
      visible: panels.filter((panel) => panel.getClientRects().length > 0).map((panel) => panel.id),
      hash: location.hash,
      focus: document.activeElement ? document.activeElement.textContent : '',
      marked: [...document.querySelectorAll('[data-diagram-node="select"] a')]
        .find((node) => node.getClientRects().length > 0)?.getAttribute('aria-current') ?? null,
      rail: Boolean(set && canvas && inspector
        && inspector.getBoundingClientRect().left > canvas.getBoundingClientRect().right),
    };
  })()`);
  const start = await read();
  assert.deepEqual(start.visible, [], 'no panel opens before selection');
  assert.equal(start.hash, '', 'the page starts without a panel hash');
  assert.equal(start.rail, true, 'the rail sits beside the drawing');
  await evaluate('[...document.querySelectorAll(\'[data-diagram-node="select"] a\')].find((node) => node.getClientRects().length > 0).click()');
  const opened = await read();
  assert.deepEqual(opened.visible, ['map-diagram-detail-step-select'], 'the chosen panel replaces the open one');
  assert.equal(opened.hash, '#map-diagram-detail-step-select', 'the choice is linkable');
  assert.match(opened.focus, /Select gates/, 'focus lands on the panel heading');
  assert.equal(opened.marked, 'location', 'the chosen tile carries the selection');
  assert.deepEqual(errors, []);
});



test('pr review: every step detail reads without script', async () => {
  await setViewport(1440, 900);
  await navigate('/process/pr-review/', { scripts: false });
  const page = await evaluate<{ visible: number; unresolved: string[]; phrases: string }>(`(() => {
    const map = document.querySelector('#map');
    return {
      visible: [...document.querySelectorAll('[data-detail-panel]')]
        .filter((panel) => panel.getClientRects().length > 0).length,
      unresolved: [...document.querySelectorAll('[data-diagram-node] a')]
        .map((link) => link.getAttribute('href'))
        .filter((hash) => !document.querySelector(hash)),
      phrases: map ? map.textContent : '',
    };
  })()`);
  assert.equal(page.visible, 17, 'every panel reads without script');
  assert.deepEqual(page.unresolved, [], 'every tile link resolves');
  for (const phrase of [/classifier/i, /parallel/i, /unify/i, /report/i, /Critical/i, /intent/i]) {
    assert.match(page.phrases, phrase, `the map explains ${phrase}`);
  }
  assert.deepEqual(errors, []);
});



test('pr review: the harness scene labels both stances and stays inside its column', async () => {
  for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/process/pr-review/');
    const probe = await evaluate<{
      parts: Array<{ name: string; text: string; inside: boolean }>;
      sides: Array<{
        top: number;
        left: number;
        rows: number[];
        nodes: Array<{ width: number; height: number }>;
      }>;
      width: number;
      column: number;
      overflow: number;
    }>(`(() => {
      const scene = document.querySelector('#harness [data-art]');
      const section = document.querySelector('#harness');
      if (!scene || !section) return { parts: [], sides: [], width: 0, column: 0, overflow: 0 };
      const box = scene.getBoundingClientRect();
      const column = section.getBoundingClientRect();
      const parts = [...scene.querySelectorAll('[data-art-part]')].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: el.getAttribute('data-art-part') || '',
          text: (el.textContent || '').trim(),
          inside: r.width > 0 && r.height > 0
            && r.left >= box.left - 1 && r.right <= box.right + 1
            && r.top >= box.top - 1 && r.bottom <= box.bottom + 1,
        };
      });
      const sides = [...scene.querySelectorAll('.harness-side')].map((side) => {
        const rect = side.getBoundingClientRect();
        const rows = [
          side.querySelector('.harness-side__head'),
          side.querySelector('.harness-flow'),
          ...[...side.querySelectorAll('.harness-fact')],
        ].map((row) => row ? row.getBoundingClientRect().top : NaN);
        const nodes = [...side.querySelectorAll('.harness-node')].map((node) => {
          const r = node.getBoundingClientRect();
          return { width: r.width, height: r.height };
        });
        return { top: rect.top, left: rect.left, rows, nodes };
      });
      return { parts, sides, width: box.width, column: column.width, overflow: scene.scrollWidth - scene.clientWidth };
    })()`);
    assert.ok(probe.parts.length >= 7, `${width}: harness declares its labeled parts`);
    for (const part of probe.parts) {
      assert.ok(part.text.length > 0, `${width}: part "${part.name}" carries visible text`);
      assert.ok(part.inside, `${width}: part "${part.name}" stays inside the scene`);
    }
    assert.ok(probe.width <= probe.column + 1, `${width}: the scene stays inside its section column`);
    assert.ok(probe.overflow <= 1, `${width}: the scene does not overflow its slot`);
    const [left, right] = probe.sides;
    if (left && right && Math.abs(left.top - right.top) < 1 && right.left > left.left) {
      for (let i = 0; i < left.rows.length; i++) {
        assert.ok(Math.abs(left.rows[i] - right.rows[i]) < 1,
          `${width}: row ${i} starts at the same height in both sides`);
      }
      for (const side of [left, right]) {
        assert.ok(Math.abs(side.nodes[0].height - side.nodes[1].height) < 1,
          `${width}: flow nodes share one height`);
      }
      assert.ok(Math.abs(left.nodes[0].width - right.nodes[0].width) < 1
        && Math.abs(left.nodes[1].width - right.nodes[1].width) < 1,
        `${width}: matching flow nodes share one width across sides`);
    }
  }
  assert.deepEqual(errors, []);
});



/* The design chain opens with its diagram, then the steps it names. */
test('process: the design chain diagram leads the steps', async () => {
  for (const [width, height] of [[1280, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await goto('/process/design/');
    const order = await evaluate<ChainOrderProbe>(CHAIN_ORDER_PROBE);
    assert.equal(order.present, true, `${width}: the chain paints a diagram and steps`);
    assert.equal(order.dom, true, `${width}: the diagram precedes the steps in reading order`);
    assert.equal(order.visual, true, `${width}: the diagram paints above the steps`);
  }
});



/* The chain-order law must fail when the diagram moves below the steps. */
test('process: the chain order law catches a diagram below the steps', async () => {
  await setViewport(1280, 900);
  await goto('/process/design/');
  await evaluate(`(() => {
    const section = document.querySelector('#chain');
    const diagram = section?.querySelector('[data-diagram-figure]');
    const steps = section?.querySelector('ol');
    const wide = diagram?.closest('.section-wide');
    if (wide && steps) steps.after(wide);
  })()`);
  const order = await evaluate<ChainOrderProbe>(CHAIN_ORDER_PROBE);
  assert.equal(order.dom, false, 'the law catches the diagram after the steps');
  assert.equal(order.visual, false, 'the law catches the diagram below the steps');
});



/* The closing quote and the steps read on one measure. */
test('process: prose keeps the measure', async () => {
  await setViewport(1280, 900);
  await goto('/process/design/');
  const box = await evaluate<{
    steps: [number, number] | null; quote: [number, number] | null;
  }>(`(() => {
    const read = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return [b.left, b.right];
    };
    const section = document.querySelector('#sheets');
    return {
      steps: read(document.querySelector('#chain ol')),
      quote: read(section?.querySelector('blockquote')),
    };
  })()`);
  assert.ok(box.steps && box.quote, 'the page paints the steps and the quote');
  const [stepsLeft, stepsRight] = box.steps;
  const [quoteLeft, quoteRight] = box.quote;
  assert.ok(Math.abs(quoteLeft - stepsLeft) <= 1,
    `the quote keyline sits ${quoteLeft - stepsLeft}px off the section text edge`);
  assert.ok(Math.abs(quoteRight - stepsRight) <= 1,
    `the quote measure ends ${quoteRight - stepsRight}px off the steps measure`);
});



/* Paired field ledgers share the section band as measured columns. Below the
   stack rung they become one column. */
test('process: paired sheets use measured columns', async () => {
  for (const [width, height] of [[1440, 900], [768, 1024], [720, 900], [375, 812]] as const) {
    await setViewport(width, height);
    for (const [pathName, sectionId] of SHEET_PAGES) {
      await goto(pathName);
      await waitForFonts();
      await evaluate(`window.__sheetSection = ${JSON.stringify(sectionId)}`);
      const box = await evaluate<SheetBox>(READ_SHEETS);
      const problems = sheetProblems(box, width > 720);
      assert.deepEqual(problems, [], `${pathName} ${width}: ${problems.join('; ')}`);
    }
  }
  assert.deepEqual(errors, []);
});



/* The law must see a single-column stretch: the paired sheets stop sharing a
   row and equal columns. */
test('process: the sheet-column law catches a stretched ledger', async () => {
  await setViewport(1440, 900);
  await goto('/process/design/');
  await evaluate(`window.__sheetSection = '#sheets'`);
  await evaluate(`document.querySelector('#sheets .layout-grid')?.style.setProperty('grid-template-columns', '1fr')`);
  const stretched = await evaluate<SheetBox>(READ_SHEETS);
  assert.ok(sheetProblems(stretched, true).some((failure) => failure.includes('do not share a row')),
    'the law catches a ledger stretched into one column');
});



/* The shared gates are one cross-cutting band, not a third pair of angles.
   Both gates share a plate, a start keyline, a marker on the band content
   edge, and equal columns that stack on the narrow rung. */
test('process: shared gates form one aligned band', async () => {
  for (const [width, height] of [[1440, 900], [768, 1024], [720, 900], [375, 812]] as const) {
    await setViewport(width, height);
    await goto('/process/gates/');
    await waitForFonts();
    const box = await evaluate<SharedGatesBox>(READ_SHARED_GATES);
    const problems = sharedGateProblems(box, width > 720);
    assert.deepEqual(problems, [], `/process/gates/ ${width}: ${problems.join('; ')}`);
  }
  assert.deepEqual(errors, []);
});



/* The shared-gate law must see a stretched pair, a drifting heading, and a
   band that loses its shared keyline. */
test('process: the shared-gate law catches drift', async () => {
  await setViewport(1440, 900);
  await goto('/process/gates/');
  await waitForFonts();
  await evaluate(`document.querySelector('#shared .layout-grid')?.style.setProperty('grid-template-columns', '1fr')`);
  assert.ok(sharedGateProblems(await evaluate<SharedGatesBox>(READ_SHARED_GATES), true)
    .some((failure) => failure.includes('do not share a row')), 'the law catches a stretched shared band');
  await evaluate(`(() => {
    document.querySelector('[data-surface-el="shared-band"]')?.style.setProperty('border-inline-start-width', '1px');
    document.querySelector('#shared .layout-grid > .layout-stack:first-child > .layout-cluster')?.style.setProperty('margin-inline-start', '24px');
  })()`);
  /* Reduced-motion gives every property a 0.01ms transition; settle a frame so
     computed style reflects the mutation. */
  await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
  const drifted = sharedGateProblems(await evaluate<SharedGatesBox>(READ_SHARED_GATES), true);
  assert.ok(drifted.some((failure) => failure.includes('no start keyline')), `the law catches a lost keyline: ${drifted.join('; ')}`);
  assert.ok(drifted.some((failure) => failure.includes('heading leaves its ledger edge')), `the law catches a drifting gate head: ${drifted.join('; ')}`);
});



/* The split inspector notes name the two halves, so each note top starts on
   its band top while the painted reading stacks the bands. Other readings and
   narrow blocks keep flow. */
test('process: split notes align with the diagram bands', async () => {
  const measure = async (width: number, height: number): Promise<SplitNotes> => {
    await setViewport(width, height);
    await goto('/process/');
    await evaluate('document.fonts.ready.then(() => { window.scrollTo(0, 0); return true; })');
    return evaluate<SplitNotes>(READ_SPLIT_NOTES);
  };
  const wide = await measure(1440, 900);
  assert.equal(wide.reading, 2, 'the wide block paints the stacked landscape reading');
  assert.equal(wide.notes.length, 2, 'the inspector paints two band notes');
  for (const note of wide.notes) {
    const band = wide.bands[note.group];
    assert.ok(band, `the painted drawing holds the ${note.group} band`);
    assert.ok(Math.abs(note.top - band.top) <= 1.5,
      `the ${note.group} note top sits ${(note.top - band.top).toFixed(1)}px off its band top`);
  }
  assert.ok((wide.notes[0]?.bottom ?? Infinity) <= (wide.notes[1]?.top ?? -Infinity) + 1, 'the two notes do not overlap');
  assert.ok(wide.inspector && wide.canvas && wide.inspector.left > wide.canvas.right, 'the inspector sits beside the drawing');
  assert.equal(wide.sticky, 'static', 'row notes scroll with their diagram rows');
  await evaluate('window.scrollTo(0, 200)');
  const scrolled = await evaluate<SplitNotes>(READ_SPLIT_NOTES);
  for (const note of scrolled.notes) {
    const band = scrolled.bands[note.group];
    const before = wide.bands[note.group];
    const original = wide.notes.find((entry) => entry.group === note.group);
    assert.ok(band && before && original, `the scrolled drawing holds the ${note.group} band`);
    assert.ok(Math.abs((note.top - band.top) - (original.top - before.top)) <= 1.5,
      `the ${note.group} note keeps its row offset while scrolling`);
  }

  const portrait = await measure(1000, 1400);
  assert.equal(portrait.portrait, true, 'the viewport is portrait');
  assert.equal(portrait.reading, 0, 'portrait paints the narrow reading');
  for (const note of portrait.notes) {
    const band = portrait.bands[note.group];
    assert.ok(band, `the portrait drawing holds the ${note.group} band`);
    assert.ok(Math.abs(note.top - band.top) <= 1.5,
      `the portrait ${note.group} note top sits ${(note.top - band.top).toFixed(1)}px off its band top`);
  }

  const side = await measure(900, 800);
  assert.equal(side.reading, 1, 'the medium block paints the side-by-side reading');
  assert.ok((side.notes[0]?.bottom ?? Infinity) <= (side.notes[1]?.top ?? -Infinity) + 1,
    'the side-by-side reading keeps the notes in flow');
  assert.ok(Math.abs((side.notes[0]?.top ?? 0) - (side.inspector?.top ?? 0)) <= 1.5,
    'the side-by-side inspector keeps its natural flow without band offsets');

  const narrow = await measure(375, 812);
  assert.ok(narrow.inspector && narrow.canvas && narrow.inspector.top >= narrow.canvas.bottom - 1,
    'a narrow block places the inspector after the drawing');
  assert.ok((narrow.notes[0]?.bottom ?? Infinity) <= (narrow.notes[1]?.top ?? -Infinity) + 1, 'the notes stack in flow');
  assert.deepEqual(errors, []);
});
