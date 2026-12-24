/* Page contracts: law-canary group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ICON_CANVAS, ICON_OPTICAL_KEYLINE } from '../../packages/theme/kits.ts';
import { interaction } from '../support/interaction.ts';
import { OVERLAP_PROBE } from '../support/overlap.ts';
import type { OverlapViolation } from '../support/overlap.ts';
import { DIAGRAM_COPY_PROBE, DIAGRAM_LABEL_PROBE, DIAGRAM_PLACEMENT_PROBE, DIAGRAM_PROBE, INSPECTOR_PROBE } from '../support/diagram-fit.ts';
import type { DiagramCopyIssue, DiagramOverflow, DiagramPlacement, DiagramLabelIssue, InspectorRail } from '../support/diagram-fit.ts';
import { EDGE_PROBE } from '../support/edge.ts';
import { PREFIX_ICON_PROBE, prefixIconFailures } from '../support/prefix-icon.ts';
import { SURFACE_PROBE } from '../support/surface.ts';
import { SPACING_PROBE, spacingModelFailures } from '../support/spacing.ts';
import type { SpacingProbe } from '../support/spacing.ts';
import type { SurfaceViolation } from '../support/surface.ts';
import type { PrefixIconSample } from '../support/prefix-icon.ts';
import { icons } from '../../scripts/icons.ts';
import { ART_SCENE_PROBE } from '../support/art.ts';
import type { ArtViolation } from '../support/art.ts';
import { ILLUSTRATION_PROBE } from '../support/illustration.ts';
import type { IllustrationViolation } from '../support/illustration.ts';
import type { EdgeViolation } from '../support/edge.ts';
import { asCdp, evaluate, goto, headGapFailures, registerPagesHarness, setViewport, sharedBrowser, waitFor } from '../support/pages-harness.ts';
import type { HeadProbe, SlotViolation, TargetProbe } from '../support/pages-harness.ts';

registerPagesHarness();



/* The boundary gate must fail on a doubled edge. A fill is four errors; a
   filled sheet that adds one rule is one error; a full-width band that doubles
   one side is a warning; a child that paints no border is silent. */
/* The heading prefix gate must fail on a fixed small icon and on an icon that
   centres across a wrapped block, and pass on a first-line prefix. */
test('law canary: the heading icon gate catches a small or block-centred icon', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  /* Size the clean icon from the cap this browser actually paints, measured
     the same way the gate measures it. A hard-coded Georgia ratio oversizes
     the icon wherever Georgia is absent and a fallback serif paints instead. */
  const cap = await page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) throw new Error('canary needs a 2d canvas context');
    ctx.font = '600 30px Georgia,serif';
    return ctx.measureText('H').actualBoundingBoxAscent;
  });
  assert.ok(cap > 0, 'canary needs a measurable cap height');
  const box = +((ICON_OPTICAL_KEYLINE / ICON_CANVAS.activeFraction) * cap).toFixed(2);
  const sheet = 'html,body{margin:0}h2{font:600 30px/37.5px Georgia,serif;margin:0;display:flex;width:260px}'
    + '.text{display:block;min-inline-size:0}.bad{align-items:center}.bad svg{width:16px;height:16px}'
    + `.good{align-items:flex-start}.good .icon{display:inline-flex;align-items:center;block-size:37.5px}.good svg{width:${box}px;height:${box}px}`;
  const glyph = icons['ph-notebook'];
  assert.ok(glyph, 'the canary needs the normalized notebook glyph');
  const sprite = `<svg style="position:absolute;width:0;height:0"><symbol id="ph-notebook" viewBox="${glyph.viewBox}">${glyph.content}</symbol></svg>`;
  const draw = (variant: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style>${sprite}<h2 data-type-part="title" class="${variant}">`
    + `<span class="icon" aria-hidden="true"><svg><use href="#ph-notebook"></use></svg></span><span class="text">Each entry carries its own history and its own place in the ledger.</span></h2>`));
  const context = { page: 'canary', viewport: 'static' };
  try {
    await draw('bad');
    const broken = prefixIconFailures(await page.evaluate<PrefixIconSample[]>(PREFIX_ICON_PROBE), context);
    assert.equal(broken.length, 1, 'a 16px icon centred across two lines is a violation');
    await draw('good');
    const samples = await page.evaluate<PrefixIconSample[]>(PREFIX_ICON_PROBE);
    assert.deepEqual(prefixIconFailures(samples, context), [], 'a first-line scaled icon is clean');
  } finally {
    await page.context().close();
  }
});



test('law canary: the surface gate catches a nested painted surface', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const probe = (markup: string): Promise<SurfaceViolation[]> =>
    page.setContent(`<!doctype html><body>${markup}</body>`).then(() => page.evaluate<SurfaceViolation[]>(SURFACE_PROBE));
  try {
    const nested = await probe('<div data-surface-role="panel"><div data-surface-role="well"><div data-surface-role="plate"></div></div></div>');
    assert.equal(nested.length, 1, 'a third painted surface is a violation');
    assert.deepEqual(nested[0]?.chain, ['panel', 'well', 'plate']);
    const lifted = await probe('<div data-surface-role="well"><div data-surface-role="panel"></div></div>');
    assert.equal(lifted.length, 1, 'a panel lifts only off the page');
    const clean = await probe('<div data-surface-role="panel"><div data-surface-role="plate"></div></div>');
    assert.deepEqual(clean, [], 'two painted surfaces are the bound');
  } finally {
    await page.context().close();
  }
});



test('law canary: the boundary gate catches a doubled edge', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const base = '.frame{position:absolute;left:20px;top:20px;width:200px;height:100px;border:1px solid #888;box-sizing:border-box}';
  try {
    await page.goto('data:text/html,' + encodeURIComponent(
      `<!doctype html><style>html,body{margin:0}${base}.child{position:absolute;inset:0;border:1px solid #888;box-sizing:border-box}</style><div class="frame"><div class="child"></div></div>`));
    const fill = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
    assert.equal(fill.filter((v) => v.severity === 'error').length, 4, 'a fill doubles every side');

    /* A sheet that fills the stack and adds one bottom rule: the defect the
       law was written for. It fills, so it is an error even though it paints
       one side. */
    await page.goto('data:text/html,' + encodeURIComponent(
      `<!doctype html><style>html,body{margin:0}${base}.child{position:absolute;inset:0;border-bottom:1px solid #888;box-sizing:border-box}</style><div class="frame"><div class="child"></div></div>`));
    const sheet = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
    assert.deepEqual(sheet.filter((v) => v.severity === 'error').map((v) => v.side), ['bottom'],
      'a filled sheet that adds one rule is an error on that side');

    /* A band that spans the edge but does not fill the box is the warning
       tier: it still doubles the line, but it is not the fill defect. */
    await page.goto('data:text/html,' + encodeURIComponent(
      `<!doctype html><style>html,body{margin:0}${base}.child{position:absolute;left:0;right:0;bottom:0;height:20px;border-bottom:1px solid #888;box-sizing:border-box}</style><div class="frame"><div class="child"></div></div>`));
    const band = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
    assert.equal(band.filter((v) => v.severity === 'error').length, 0, 'a partial band is not a fill');
    assert.ok(band.some((v) => v.severity === 'warning' && v.side === 'bottom'), 'the doubling band is a warning');

    await page.goto('data:text/html,' + encodeURIComponent(
      `<!doctype html><style>html,body{margin:0}${base}.child{position:absolute;inset:0;box-sizing:border-box}</style><div class="frame"><div class="child"></div></div>`));
    const clean = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
    assert.deepEqual(clean, [], 'a borderless child adds no stroke');
  } finally {
    await page.context().close();
  }
});



/* The placement gate must fail when a drawing is pinned to the inline start,
   in either orientation. */
test('law canary: the placement gate catches a start-pinned diagram', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const draw = (centered: boolean): Promise<unknown> => page.setContent(
    `<!doctype html><style>html,body{margin:0}[data-diagram-figure]{width:400px}[data-diagram-canvas]{height:10px}.shot{width:200px;height:40px${centered ? ';margin-inline:auto' : ''}}</style>`
    + '<div data-diagram-figure="canary"><div data-diagram-reading="0"><div class="shot"><div data-diagram-canvas></div></div></div></div>');
  try {
    await draw(false);
    const found = await page.evaluate<DiagramPlacement[]>(DIAGRAM_PLACEMENT_PROBE);
    assert.deepEqual(found.map((entry) => entry.diagram), ['canary'], 'a start-pinned frame is a violation');

    await draw(true);
    assert.deepEqual(await page.evaluate<DiagramPlacement[]>(DIAGRAM_PLACEMENT_PROBE), [], 'a centred frame is clean');
  } finally {
    await page.context().close();
  }
});



/* The diagram gate must fail when a label leaves its fixed node. A clean node
   stays silent, so the probe cannot pass everything. */
test('law canary: the diagram gate catches text past its node', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const sheet = '.canvas{position:relative;width:300px;height:160px}.node{position:absolute;left:0;top:0;width:120px;height:40px}.node span{display:block;font:16px/1.2 sans-serif}';
  const draw = (label: string, wrap: boolean): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>html,body{margin:0}${sheet}.node span{white-space:${wrap ? 'normal' : 'nowrap'}}</style><div class="canvas" data-diagram="canary"><div class="node" data-diagram-node="one"><span>${label}</span></div></div>`));
  try {
    await draw('A label that cannot fit', false);
    const found = await page.evaluate<DiagramOverflow[]>(DIAGRAM_PROBE);
    assert.deepEqual(found.map((entry) => entry.node), ['one'], 'a label past its node is a violation');

    await draw('Short', true);
    assert.deepEqual(await page.evaluate<DiagramOverflow[]>(DIAGRAM_PROBE), [], 'a label inside its node is clean');
  } finally {
    await page.context().close();
  }
});



/* A wrapped label can stay inside the node border while breaking the tile
   rhythm. The gate also reads the content box and the painted line count. */
test('law canary: the diagram gate catches wrapped and padded text', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const sheet = '.canvas{position:relative;width:300px;height:160px}.node{position:absolute;left:0;top:0;width:120px;height:60px}.card{box-sizing:border-box;width:100%;height:100%;padding:10px;border:1px solid #000}.card span{display:block;font:11px/1.4 sans-serif}';
  const draw = (content: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>html,body{margin:0}${sheet}</style><div class="canvas" data-diagram="canary"><div class="node" data-diagram-node="one"><div class="card" data-component="Card">${content}</div></div></div>`));
  try {
    await draw('<span data-diagram-text="meta" style="white-space:normal;overflow-wrap:anywhere">human behavior architecture</span>');
    const wrapped = await page.evaluate<DiagramOverflow[]>(DIAGRAM_PROBE);
    assert.ok((wrapped[0]?.lines ?? 1) > 1, 'a wrapped label is a violation');

    await draw('<span data-diagram-text="meta" style="white-space:nowrap;letter-spacing:1px">123456789012345</span>');
    const padded = await page.evaluate<DiagramOverflow[]>(DIAGRAM_PROBE);
    assert.ok(padded.some((entry) => entry.over.right > 1), 'text inside the border but past the padding is a violation');
  } finally {
    await page.context().close();
  }
});



/* The copy gate must fail when the key, footer, and caption leave one column
   or the key items drift off the column start edge. A clean stack stays silent,
   so the probe cannot pass everything. */
test('law canary: the diagram copy gate catches split origins', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const sheet = 'body{margin:0}.figure{width:400px}[data-art-slot]{box-sizing:border-box;height:20px}';
  const draw = (offset: number): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style><div data-diagram-figure="canary"><div data-diagram-slot><div data-component="Diagram"><div role="group" style="width:300px;height:80px"></div><div data-art-slot="legend" style="width:300px;margin-left:${offset}px"></div><div data-art-slot="caption" style="width:300px;margin-left:0"></div></div></div></div>`));
  try {
    await draw(40);
    const found = await page.evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE);
    assert.equal(found[0]?.problem, 'column', 'split copy edges are a violation');

    await draw(0);
    assert.deepEqual(await page.evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE), [], 'one copy column is clean');
  } finally {
    await page.context().close();
  }
});



test('law canary: the diagram copy gate catches an off-start key', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const sheet = 'body{margin:0}[data-art-copy]{width:300px}[data-art-slot]{box-sizing:border-box;width:100%}'
    + '[data-diagram-legend]{display:flex}[data-diagram-legend]>span{width:100px}';
  const draw = (align: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style><div data-diagram-figure="canary"><div data-diagram-slot><div data-component="Diagram"><div role="group" style="width:300px;height:80px"></div><div data-art-copy><div data-art-slot="legend"><div data-diagram-legend style="justify-content:${align}"><span>A</span><span>B</span></div></div></div></div></div></div>`));
  try {
    await draw('center');
    const found = await page.evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE);
    assert.equal(found[0]?.problem, 'key', 'a centred key is a violation');

    await draw('flex-start');
    assert.deepEqual(await page.evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE), [], 'a start-aligned key is clean');
  } finally {
    await page.context().close();
  }
});



/* The reading gate must fail on a narrow rail with oversized copy, flush
   content, and on a sticky inspector that hides content inside its viewport. */
test('law canary: the reading gate catches a narrow rail or oversized inspector', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const body = `<!doctype html><style>html,body{margin:0}:root{--inspector-pad:16px}.rail{position:sticky;padding:16px;box-sizing:border-box;overflow:auto}.text{margin:0}</style><div data-diagram-inspector class="rail"><p data-type-part="body" class="text">${'word '.repeat(80)}</p></div>`;
  try {
    await page.setContent(body.replace('.rail{', '.rail{width:224px;max-height:120px;'));
    await page.addStyleTag({ content: '.text{font:17px/1.6 sans-serif}' });
    const bad = await page.evaluate<InspectorRail[]>(INSPECTOR_PROBE);
    assert.ok((bad[0]?.boxes[0]?.measure ?? 99) < 30, 'a 224px rail at body size falls below 30ch');
    assert.ok((bad[0]?.overflow ?? 0) > 1, 'a sticky rail that hides content reports overflow');

    await page.setContent(body.replace('.rail{', '.rail{width:320px;max-height:400px;'));
    await page.addStyleTag({ content: '.text{font:14px/1.6 sans-serif}' });
    const clean = await page.evaluate<InspectorRail[]>(INSPECTOR_PROBE);
    assert.ok((clean[0]?.boxes[0]?.measure ?? 0) >= 30, 'a 320px note voice keeps a readable measure');
    assert.ok((clean[0]?.overflow ?? 1) <= 1, 'a panel that fits reports no hidden content');
  } finally {
    await page.context().close();
  }
});



/* The generic inset law must see an outline-only frame and flush text. A
   padded frame stays clean, so the probe cannot pass everything. */
test('law canary: the inset gate catches content touching a painted frame', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const sheet = 'html,body{margin:0}.frame{box-sizing:border-box;width:220px;margin:8px}';
  const draw = (style: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style><div class="frame" style="${style}">Flush copy</div>`));
  try {
    await draw('outline:1px solid #000;outline-offset:-1px;padding:0');
    const flush = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.ok(flush.perimeter.some((entry) => entry.side === 'top' || entry.side === 'left' || entry.side === 'bottom'),
      'outline-only flush content is a violation');

    await draw('border:1px solid #000;padding:0');
    const bordered = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.ok(bordered.perimeter.length > 0, 'border-only flush content is a violation');

    await draw('border:1px solid #000;padding:8px');
    const clean = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.deepEqual(clean.perimeter, [], 'padded content clears the frame');
  } finally {
    await page.context().close();
  }
});



/* The spacing model canary proves the role check sees a raw gap and a child
   margin, while a token gap and a margin-free child stay clean. */
test('law canary: the spacing model gate catches a non-role gap', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const sheet = 'html,body{margin:0}:root{--space-stack-md:16px;--space-inline-md:12px;--space-seam-lg:40px;--grid-gap:20px}';
  const draw = (gap: string, child: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style><div data-spacing="gap" data-layout="Test" style="display:flex;flex-direction:column;gap:${gap};width:300px"><div style="${child}">one</div><div>two</div></div>`));
  try {
    await draw('16px', 'margin:0');
    const clean = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.deepEqual(spacingModelFailures(clean, 'canary'), [], 'a declared stack role gap is clean');

    await draw('7px', 'margin:0');
    const badGap = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.ok(spacingModelFailures(badGap, 'canary').some((failure) => failure.includes('row gap')),
      'a raw gap is a violation');

    await draw('16px', 'margin:4px 0');
    const badMargin = await page.evaluate<SpacingProbe>(SPACING_PROBE);
    assert.ok(spacingModelFailures(badMargin, 'canary').some((failure) => failure.includes('block margin')),
      'a gap-layout child margin is a violation');
  } finally {
    await page.context().close();
  }
});



test('law canary: the illustration gate catches overlap, rotation, grid drift, tiny icons, link scale, type rank, copy wrap, unowned details, and bypass paint, drift, gap, and border penetration', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const style = 'html,body{margin:0}'
    + '.scene{--graphics-unit:1px;--illustration-grid:4px;--text-subhead:600 20px/1.4 serif;position:relative;width:400px;height:180px}'
    + '.layout{width:400px;height:180px}.track{display:grid;width:400px;height:180px}'
    + '.figure{position:relative;grid-column:1;grid-row:1}'
    + '.body{position:absolute;left:10px;top:40px;width:100px;height:60px}'
    + '.badge{position:absolute;left:10px;top:10px;width:60px;height:20px}'
    + '.glyph{position:absolute;left:10px;top:100px;width:40px;height:40px}'
    + '.link{position:relative;width:80px;height:100px}.mark{position:absolute;left:0;top:10px}';
  const draw = (markup: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${style}</style>${markup}`));
  const base = '<figure><div class="scene" data-art role="img" aria-label="canary"><div class="layout" data-illustration-layout="focus"><div class="stage" data-illustration-stage><div class="track" data-illustration-track>'
    + '<div class="figure" data-art-part="hero" data-illustration-kind="hero"><div class="paint" data-art-paint><div class="body" data-art-body>Hero</div></div></div>'
    + '</div></div></div></div></figure>';
  try {
    await draw(base);
    assert.deepEqual(await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE), [], 'a clean illustration passes');

    await draw(base.replace('<div class="body" data-art-body>', '<div class="body" data-art-body style="transform:rotate(4deg)">'));
    const rotated = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(rotated.some((entry) => entry.rule === 'illustration.orientation'), 'a rotated body is caught');

    await draw(base.replace('<div class="body" data-art-body>Hero</div>', '<div class="body" data-art-body style="width:300px"><span>Hero</span></div>'));
    const stretched = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(stretched.some((entry) => entry.rule === 'illustration.balance'), 'a stretched body is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<div class="badge" data-art-badge style="position:absolute;left:20px;top:50px">Badge</div></div></div></div></div></figure>'));
    const overlapped = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(overlapped.some((entry) => entry.rule === 'illustration.overlap' || entry.rule === 'illustration.axis'), 'an overlapping badge is caught');

    await draw(base.replace('Hero</div>', 'Hero<svg class="icon" width="4" height="4"></svg></div>').replace('<div class="body" data-art-body>', '<div class="body" data-art-body><span data-art-glyph><svg width="4" height="4"></svg></span>'));
    const tiny = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(tiny.some((entry) => entry.rule === 'illustration.icon'), 'a tiny glyph is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<div class="link" data-art-link="link"><svg class="mark" data-art-link-mark="horizontal" viewBox="0 0 48 24" style="width:60px;height:24px"></svg></div></div></div></div></div></figure>'));
    const scaled = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(scaled.some((entry) => entry.rule === 'illustration.link'), 'a drifted link viewBox scale is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<div class="body" data-art-body data-art-detail="horizon" style="position:absolute;left:10px;top:40px;width:100px;height:60px">Horizon</div></div></div></div></div></figure>'));
    const misplaced = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(misplaced.some((entry) => entry.rule === 'illustration.detail'), 'a detail outside its owner is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<div class="body" data-art-body data-art-detail="sparkle" style="position:absolute;left:10px;top:40px;width:100px;height:60px">Sparkle</div></div></div></div></div></figure>'));
    const unknown = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(unknown.some((entry) => entry.rule === 'illustration.detail'), 'an unknown detail role is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<span data-art-ornament="dot" style="display:inline-block;position:absolute;left:10px;top:120px;width:6px;height:6px"></span></div></div></div></div></figure>'));
    const ornament = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(ornament.some((entry) => entry.rule === 'illustration.detail'), 'a free-floating ornament is caught');

    await draw('<figure><div class="scene" data-art role="img" aria-label="rank"><div class="layout" data-illustration-layout="focus"><div class="stage" data-illustration-stage><div class="track" data-illustration-track>'
      + '<div class="figure" data-art-part="hero" data-illustration-kind="hero"><div class="paint" data-art-paint><div class="body" data-art-body><span data-art-text data-art-role="title" style="font-size:30px">Hero</span></div></div></div>'
      + '</div></div></div></div></figure>');
    const rank = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(rank.some((entry) => entry.rule === 'illustration.rank'), 'a figure title above the heading cap is caught');

    await draw(base.replace('</div></div></div></div></figure>', '<div class="link" data-art-link="link" style="width:80px;height:160px"><svg class="mark" data-art-link-mark="horizontal" viewBox="0 0 48 24" style="width:48px;height:24px;position:absolute;left:0;top:0"></svg><span data-art-link-copy style="position:absolute;left:0;top:30px;width:18px;display:flex;flex-direction:column"><span data-art-text data-art-role="link-label" style="display:block">Compact validated record</span></span></div></div></div></div></div></figure>'));
    const wrapped = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(wrapped.some((entry) => entry.rule === 'illustration.copy'), 'link copy beyond two lines is caught');

    const bypassStyle = style
      + '.bypass{position:relative;width:300px;height:80px}'
      + '.bridge{display:block;position:relative;width:300px;height:80px}'
      + '.paint{position:absolute;inset:0}'
      + '.route{--w:3px;--ahalf:6px;--ah:10px;color:#111}'
      + '.bar{position:absolute;left:60px;right:60px;top:10px;height:var(--w);background:currentColor}'
      + '.start{position:absolute;left:20px;top:10px;width:40px;height:60px;border-left:var(--w) solid currentColor}'
      + '.end{position:absolute;right:20px;top:10px;width:40px;height:60px;border-right:var(--w) solid currentColor}'
      + '.arrow{position:absolute;right:calc(-1 * var(--ahalf) - var(--w) / 2);bottom:-12px;width:calc(2 * var(--ahalf));height:var(--ah);background:currentColor;clip-path:polygon(50% 100%,0 0,100% 0)}'
      + '.mismatch .arrow{color:#777}'
      + '.shifted .arrow{right:calc(-1 * var(--ahalf) - var(--w) / 2 - 30px)}'
      + '.body{position:absolute;width:2px;height:2px}';
    const bypassMarkup = '<figure><div class="scene" data-art role="img" aria-label="bypass canary"><div class="layout" data-illustration-layout="focus"><div class="stage" data-illustration-stage><div class="track" data-illustration-track>'
      + '<div class="figure" data-art-part="left"><div class="body" data-art-body style="left:19px;top:20px"></div></div>'
      + '<div class="figure" data-art-part="right"><div class="body" data-art-body style="left:279px;top:20px"></div></div>'
      + '<div class="bypass" data-art-link="bad" data-art-link-bypass=""><span class="bridge" data-art-bridge data-art-detail="bypass">'
      + '<span class="paint route" data-art-bypass-paint="route">'
      + '<span class="bar" data-art-drop="bar"></span><span class="start" data-art-drop="start"></span>'
      + '<span class="end" data-art-drop="end"><span class="arrow" data-art-bypass-arrow=""></span></span>'
      + '</span></span></div></div></div></div></div></figure>';
    await page.goto('data:text/html,' + encodeURIComponent('<!doctype html><style>' + bypassStyle + '</style>' + bypassMarkup.replace('class="bypass"', 'class="bypass mismatch"')));
    const mismatched = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(mismatched.some((entry) => entry.rule === 'illustration.link' && entry.detail.includes('paint different colors')),
      'bypass parts with different paint colors are caught');

    await page.goto('data:text/html,' + encodeURIComponent('<!doctype html><style>' + bypassStyle + '</style>' + bypassMarkup.replace('class="bypass"', 'class="bypass shifted"')));
    const shifted = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(shifted.some((entry) => entry.rule === 'illustration.link' && entry.detail.includes('off its route')),
      'an arrowhead off its drop centreline is caught');

    const anchored = bypassMarkup
      .replace('data-art-part="left"', 'data-art-part="left" data-art-bypass-anchor=""')
      .replace('data-art-part="right"', 'data-art-part="right" data-art-bypass-anchor=""')
      .replace('style="left:279px;top:20px"', 'style="left:279px;top:120px;width:20px;height:20px;border:3px solid #111;box-sizing:border-box"')
      .replace('class="bypass"', 'class="bypass detached"');
    await page.goto('data:text/html,' + encodeURIComponent('<!doctype html><style>' + bypassStyle + '.detached .arrow{bottom:60px}' + '</style>' + anchored));
    const detached = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(detached.some((entry) => entry.rule === 'illustration.link' && entry.detail.includes('arrow does not reach')),
      'an arrow that stops above its target figure is caught');

    const overshot = anchored.replace('class="bypass detached"', 'class="bypass overshot"');
    await page.goto('data:text/html,' + encodeURIComponent('<!doctype html><style>' + bypassStyle + '.overshot .arrow{bottom:-60px}' + '</style>' + overshot));
    const penetrating = await page.evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
    assert.ok(penetrating.some((entry) => entry.rule === 'illustration.link' && entry.detail.includes('enters its figure border')),
      'an arrowhead that enters the target border band is caught');
  } finally {
    await page.context().close();
  }
});



test('law canary: the art gate catches occlusion, escape, and bad names', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const sheet = 'html,body{margin:0}.scene{position:relative;width:300px;height:200px}.occluder{position:absolute;left:100px;top:60px;width:60px;height:60px}.part{position:absolute;width:40px;height:40px}@keyframes slide{from{left:10px}to{left:120px}}';
  const draw = (markup: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style>${markup}`));
  try {
    await draw('<figure><div class="scene" data-art role="img" aria-label="canary"><div class="occluder" data-art-occluder="core"></div><div class="part" data-art-part="ok" style="left:10px;top:10px"></div><div class="part" data-art-part="under" style="left:120px;top:70px"></div><div class="part" data-art-part="escape" style="left:270px;top:10px"></div></div></figure>');
    const found = await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE);
    assert.ok(found.some((entry) => entry.rule === 'art.occluded' && entry.part === 'under'), 'a part under the occluder is caught');
    assert.ok(found.some((entry) => entry.rule === 'art.escape' && entry.part === 'escape'), 'a part outside the scene is caught');

    await draw('<figure><div class="scene" data-art role="img" aria-label="moving"><div class="occluder" data-art-occluder="core"></div><div class="part" data-art-part="mover" style="left:10px;top:70px;animation:slide 2s linear infinite"></div></div></figure>');
    const moving = await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE);
    assert.ok(moving.some((entry) => entry.rule === 'art.occluded' && entry.part === 'mover'), 'a moving part crossing the occluder is caught');

    await draw('<figure><div class="scene" data-art role="img" aria-label="clean"><div class="occluder" data-art-occluder="core"></div><div class="part" data-art-part="ok" style="left:10px;top:10px"></div></div></figure>');
    assert.deepEqual(await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE), [], 'a clean scene passes');

    await draw('<figure><div class="scene" data-art></div></figure>');
    const unnamed = await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE);
    assert.ok(unnamed.some((entry) => entry.rule === 'art.unnamed'), 'an unnamed scene is caught');
  } finally {
    await page.context().close();
  }
});



test('law canary: the label gate catches a box over a tile', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const sheet = 'html,body{margin:0}.canvas{position:relative;width:300px;height:160px}.tile{position:absolute;left:100px;top:0;width:60px;height:40px}.label{position:absolute;top:5px;width:40px;height:15px;font:12px/15px sans-serif;white-space:nowrap}';
  const draw = (left: number): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>${sheet}</style><div class="canvas" data-diagram="canary"><svg style="position:absolute;inset:0"></svg><div class="tile" data-diagram-node="fix"></div><span class="label" style="left:${left}px" data-diagram-edge-label="edge-0">ok</span></div>`));
  try {
    await draw(90);
    const found = await page.evaluate<DiagramLabelIssue[]>(DIAGRAM_LABEL_PROBE);
    assert.ok(found.some((entry) => entry.problem === 'node' && entry.detail === 'fix'), 'a label over a tile is a violation');

    await draw(0);
    assert.deepEqual(await page.evaluate<DiagramLabelIssue[]>(DIAGRAM_LABEL_PROBE), [], 'a label clear of the tile is clean');
  } finally {
    await page.context().close();
  }
});



test('law canary: the overlap gate catches every declared role rule', async () => {
  const inject = (html: string): Promise<unknown> => evaluate(`(() => { document.body.insertAdjacentHTML('beforeend', ${JSON.stringify(html)}); return true; })()`);
  const clear = () => evaluate(`(() => { document.querySelectorAll('[data-canary]').forEach((el) => el.remove()); return true; })()`);
  const slot = (found: OverlapViolation[], rule: string, name: string): boolean =>
    (found as SlotViolation[]).some((v) =>
    v.rule === rule &&
    [v.a?.slot, v.b?.slot, v.owner?.slot, v.target?.slot, v.covering?.slot, v.top?.slot, v.low?.slot].includes(name));
  await setViewport(1440, 900);
  await goto('/');
  await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, 'canary fonts');

  await inject(`<div data-canary data-role="flow" data-slot="a" style="position:fixed;left:100px;top:100px;width:200px;height:100px"></div>
    <div data-canary data-role="flow" data-slot="b" style="position:fixed;left:150px;top:120px;width:200px;height:100px"></div>`);
  let found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(slot(found, 'layout.overlap', 'a') && slot(found, 'layout.overlap', 'b'), 'two flow boxes overlap');
  await clear();

  await inject(`<div data-canary data-role="flow" data-slot="c" style="position:fixed;left:100px;top:300px;width:120px;height:80px"></div>
    <div data-canary data-role="floating" data-slot="d" style="position:fixed;left:120px;top:320px;width:60px;height:60px;z-index:20"></div>`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(!slot(found, 'layout.overlap', 'd'), 'floating may cross flow');
  assert.ok(slot(found, 'layout.inset', 'd'), 'a floating box declares its inset');
  await clear();

  await inject(`<div data-canary data-role="flow" data-slot="under" style="position:fixed;left:100px;top:300px;width:120px;height:80px;z-index:10"></div>
    <div data-canary data-role="floating" data-slot="below" style="position:fixed;left:120px;top:320px;width:60px;height:60px;z-index:0"></div>`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(slot(found, 'layout.layer', 'below'), 'the higher role must be the hit');
  await clear();

  await inject(`<div data-canary data-role="floating" data-slot="e" style="position:fixed;left:0;top:0;width:60px;height:60px;z-index:20"></div>`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(found.some((v) => v.rule === 'layout.overlap' && [v.a?.slot, v.b?.slot].includes('e')), 'floating may not cross chrome');
  await clear();

  await inject(`<div data-canary data-role="flow" data-slot="esc" style="position:fixed;left:400px;top:100px;width:100px;height:100px">
      <div style="width:220px;height:20px"></div>
    </div>`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(slot(found, 'layout.escape', 'esc'), 'a flow child may not escape its slot');
  await clear();

  const target = await evaluate<TargetProbe>(`(() => {
    const el = [...document.querySelectorAll('main a[href]')].find((n) => n.getClientRects().length);
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  })()`);
  await inject(`<div data-canary data-role="floating" data-slot="cover" style="position:fixed;left:${target.left}px;top:${target.top}px;width:${Math.max(24, target.width)}px;height:${Math.max(24, target.height)}px;z-index:20"></div>`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(slot(found, 'layout.occluded', 'cover'), 'a floating box may not take a target');
  await clear();

  await evaluate(`document.documentElement.style.scrollPaddingTop = '0px'`);
  found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  assert.ok(found.some((v) => v.rule === 'chrome.focus-hidden'), 'the scroll reserve is checked');
  await evaluate(`document.documentElement.style.removeProperty('scroll-padding-top')`);
});



/* A green gate proves nothing until it can fail. The canaries load a minimal
   document in a disposable browser; the site is untouched. */
test('law canary: the reachability gate catches a click-through layer', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const session = await page.context().newCDPSession(page);
  const canaryUi = interaction({ cdp: asCdp(session), evaluate: (expression) => page.evaluate(expression) });
  try {
    const html = '<!doctype html><style>html,body{height:100%;margin:0}.bar{position:absolute;inset:0;pointer-events:none}.bar button{display:block;width:120px;height:44px;margin:40px}</style><div class="bar"><button>dead</button></div>';
    await page.goto('data:text/html,' + encodeURIComponent(html));
    const result = await canaryUi.probeAll('button');
    assert.equal(result.failures.length, 1, 'the gate must see the dead button');
    assert.match(JSON.stringify(result.failures), /bar/, 'the report names the click-through layer');
  } finally {
    await page.context().close();
  }
});



test('law canary: the state gate catches a copied hover state', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const session = await page.context().newCDPSession(page);
  const canaryUi = interaction({ cdp: asCdp(session), evaluate: (expression) => page.evaluate(expression) });
  try {
    const html = '<!doctype html><style>button{padding:8px 12px;border:1px solid #888;background:#fff;color:#222}button:hover,button[aria-expanded="true"]{border-color:#222}</style><button aria-expanded="false">menu</button>';
    await page.goto('data:text/html,' + encodeURIComponent(html));
    const silent = (pose: { on: unknown; off: unknown } | null): boolean =>
              pose !== null && JSON.stringify(pose.on) === JSON.stringify(pose.off);
    await session.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none' });
    const rest = await canaryUi.attributeDelta('button', 0, 'aria-expanded', 'true');
    assert.equal(silent(rest), false, 'the state differs at rest');
    await canaryUi.hover('button');
    await page.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const hovered = await canaryUi.attributeDelta('button', 0, 'aria-expanded', 'true');
    assert.equal(silent(hovered), true, 'the copied hover state must be caught');
  } finally {
    await page.context().close();
  }
});



test('law canary: the head-air gate catches a touching chip', async () => {
  const browser = await sharedBrowser();
  const page = await browser.newPage();
  const read = () => page.evaluate<HeadProbe>(`(() => {
    const box = (selector) => {
      const b = document.querySelector(selector).getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, width: b.width, height: b.height };
    };
    const panel = document.querySelector('.pager-contents');
    const corners = getComputedStyle(panel);
    return {
      spine: box('.pager-spine'),
      chip: box('.pager-chip'),
      panel: box('.pager-contents'),
      air: parseFloat(getComputedStyle(document.querySelector('.pager-chip')).paddingTop),
      radius: [corners.borderTopLeftRadius, corners.borderTopRightRadius, corners.borderBottomRightRadius, corners.borderBottomLeftRadius].map(parseFloat),
      viewport: innerWidth,
    };
  })()`);
  try {
    const html = '<!doctype html><style>html,body{margin:0}.pager-spine{position:absolute;top:10px;left:0;width:100px;height:2px}.pager-chip{position:absolute;top:12px;left:10px;width:80px;height:20px;padding-top:2px;box-sizing:border-box}.pager-contents{position:absolute;top:32px;left:10px;width:80px;height:40px;border-radius:8px}</style><div class="pager-spine"></div><div class="pager-chip"></div><div class="pager-contents"></div>';
    await page.goto('data:text/html,' + encodeURIComponent(html));
    assert.equal(headGapFailures(await read()).length, 2, 'the gate must see both touching gaps');
    await page.evaluate(`(() => {
      document.querySelector('.pager-chip').style.top = '16px';
      document.querySelector('.pager-contents').style.top = '40px';
    })()`);
    assert.deepEqual(headGapFailures(await read()), [], 'one proximity step clears the gate');
    /* The card is the second half of the same law: a square top edge or a
       full-bleed panel must fail, because neither is a floating panel. */
    await page.evaluate(`document.querySelector('.pager-contents').style.borderRadius = '0'`);
    assert.match(headGapFailures(await read()).join(' '), /rounded card/,
      'the gate must see a square panel');
    await page.evaluate(`(() => {
      const panel = document.querySelector('.pager-contents');
      panel.style.borderRadius = '8px';
      panel.style.left = '0';
      panel.style.width = '100%';
      document.querySelector('.pager-chip').style.left = '600px';
    })()`);
    assert.match(headGapFailures(await read()).join(' '), /viewport edge/,
      'the gate must see a full-bleed panel that floats');
  } finally {
    await page.context().close();
  }
});
