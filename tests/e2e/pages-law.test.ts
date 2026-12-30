/* Page contracts: law group. Harness lives in tests/support/pages-harness.ts. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { LAW_VIEWPORTS } from '../support/viewports.ts';
import { interaction } from '../support/interaction.ts';
import { INTERACTIVE_WIDTHS, createLawTools, isInteractiveViewport, probeExposedState, probeInteractive } from '../support/interactive-law.ts';
import type { LawTools } from '../support/interactive-law.ts';
import { OVERLAP_PROBE, formatOverlap } from '../support/overlap.ts';
import type { OverlapViolation } from '../support/overlap.ts';
import { DIAGRAM_COPY_PROBE, DIAGRAM_LABEL_PROBE, DIAGRAM_PLACEMENT_PROBE, DIAGRAM_PROBE, DIAGRAM_READING_PROBE, DIAGRAM_SCALE_PROBE, INSPECTOR_PROBE, formatDiagramCopy, formatDiagramOverflow, formatDiagramPlacement, formatDiagramReading, formatDiagramLabel, formatDiagramScale } from '../support/diagram-fit.ts';
import type { DiagramCopyIssue, DiagramOverflow, DiagramPlacement, DiagramReading, DiagramLabelIssue, DiagramScale, InspectorRail } from '../support/diagram-fit.ts';
import { EDGE_PROBE, formatEdge } from '../support/edge.ts';
import { PREFIX_ICON_PROBE, prefixIconFailures } from '../support/prefix-icon.ts';
import { SURFACE_PROBE } from '../support/surface.ts';
import { SPACING_PROBE, formatPerimeter } from '../support/spacing.ts';
import type { SpacingProbe } from '../support/spacing.ts';
import type { SurfaceViolation } from '../support/surface.ts';
import type { PrefixIconSample } from '../support/prefix-icon.ts';
import { ART_SCENE_PROBE, formatArtViolation } from '../support/art.ts';
import type { ArtViolation } from '../support/art.ts';
import { ILLUSTRATION_PROBE, formatIllustrationViolation } from '../support/illustration.ts';
import type { IllustrationViolation } from '../support/illustration.ts';
import type { EdgeViolation } from '../support/edge.ts';
import { routes } from '../../apps/web/routes.ts';
import { EDGE_WARNED_ROUTES, activePage, asCdp, baseUrl, evaluate, goto, gotoApplied, navigate, readLaw, readTypeContract, registerPagesHarness, setViewport, sharedBrowser, styleOf, tupleOf, waitFor, waitForFonts } from '../support/pages-harness.ts';
import type { LawProbe, SlotViolation, SurfaceProbe, TargetProbe } from '../support/pages-harness.ts';

registerPagesHarness();



test('law: a surface is one box that centres its own content', async () => {
  /* A painted pseudo cannot hold the label it describes, so its content lives
     in a second box and every relation between the two becomes a literal.
     A pill is the shape where that drift is visible first: the cap reaches
     past the inline pad and the icon loses the caption line. */
  await setViewport(1440, 900);
  const surfaces = [
    ...routes
      .filter((route) => route.kind === 'catalog-component')
      .map((route) => ({ path: route.path, selector: '.ds-demo > *' })),
  ];
  for (const { path: routePath, selector } of surfaces) {
    await navigate(routePath);
    /* The home boot can repaint once under a theme, so the read polls the
       whole surface list instead of sampling a live document between frames. */
    const found = await waitFor(() => evaluate<SurfaceProbe[] | null>(`(() => {
      const roots = [...document.querySelectorAll(${JSON.stringify(selector)})];
      if (roots.length === 0) return null;
      return roots.map((root) => {
      const box = root.getBoundingClientRect();
      const cs = getComputedStyle(root);
      const before = getComputedStyle(root, '::before');
      const border = parseFloat(cs.borderTopWidth) || 0;
      return {
        tag: root.tagName,
        classes: root.className,
        height: box.height,
        radius: parseFloat(cs.borderTopLeftRadius) || 0,
        inline: (parseFloat(cs.paddingInlineStart) || 0) + (parseFloat(cs.borderInlineStartWidth) || 0),
        paintedPseudo: before.content !== 'none'
          && before.backgroundImage !== 'none'
          && parseFloat(before.borderTopWidth) > 0,
        centre: (box.top + box.bottom) / 2,
        contentTop: box.top + border,
        contentBottom: box.bottom - (parseFloat(cs.borderBottomWidth) || 0),
        kids: [...root.children].map((kid) => {
          const k = kid.getBoundingClientRect();
          return { height: k.height, centre: (k.top + k.bottom) / 2 };
        }),
      };
      });
    })()`), 5000, `${routePath} surface (${selector})`);
    for (const surface of found) {
      const label = `${routePath} ${surface.classes || surface.tag}`;
      assert.equal(surface.paintedPseudo, false, `${label}: a surface is an element, not a painted pseudo`);
      /* A bordered capsule is one hairline less than half its height: the plate
         adds its ring outside the radius. 1.5px still excludes a rounded rect. */
      if (!(surface.height > 0 && surface.radius >= surface.height / 2 - 1.5)) continue;
      assert.ok(surface.inline >= surface.height / 2 - 1.5,
        `${label}: a pill's inline pad clears its cap (${surface.inline} of ${surface.height / 2})`);
      const centre = (surface.contentTop + surface.contentBottom) / 2;
      for (const kid of surface.kids) {
        if (kid.height === 0) continue;
        assert.ok(Math.abs(kid.centre - centre) <= 0.5,
          `${label}: content centres on the paint box (${kid.centre} of ${centre})`);
      }
    }
  }
  await setViewport(1280, 900);
});



/* One traversal feeds five laws: a separate sweep per law re-navigates every
   route at every viewport, so the failures are collected once and each test
   below asserts only its own list. */
type LawSweep = {
  typePanelChrome: string[];
  overlap: string[];
  edge: string[];
  edgeWarnings: Array<{ violation: EdgeViolation; at: { page: string; viewport: string } }>;
  illustration: string[];
  art: string[];
  figureCopy: string[];
  interactive: Record<string, string[]>;
  state: Record<string, string[]>;
};

type RouteAt = { page: string; viewport: string };
type SweepViewport = { width: number; height: number };

async function probeSurfaces(at: string, out: string[]): Promise<void> {
  const surfaces = await evaluate<SurfaceViolation[]>(SURFACE_PROBE);
  for (const violation of surfaces) out.push(`${at}: ${violation.why} (${violation.chain.join(' > ')})`);
}

async function probeInspectors(at: string, law: LawProbe, out: string[]): Promise<void> {
  const inspectors = await evaluate<InspectorRail[]>(INSPECTOR_PROBE);
  inspectors.forEach((inspector, index) => {
    if (inspector.sticky && inspector.overflow > 1) {
      out.push(`${at}: inspector ${String(index + 1)} hides ${String(inspector.overflow)}px inside its rail`);
    }
    if (inspector.railCh < 30 - 0.5) {
      out.push(`${at}: inspector ${String(index + 1)} rail measures ${inspector.railCh.toFixed(1)}ch; minimum 30ch`);
    }
    if (inspector.beside && inspector.railCh > inspector.drawingCh + 0.5) {
      out.push(`${at}: inspector ${String(index + 1)} rail ${inspector.railCh.toFixed(1)}ch is wider than its drawing ${inspector.drawingCh.toFixed(1)}ch`);
    }
    if (inspector.beside && inspector.capCh !== null) {
      const cap = Math.min(inspector.capCh, inspector.drawingCh);
      if (inspector.railCh > cap + 0.5) {
        out.push(`${at}: inspector ${String(index + 1)} rail ${inspector.railCh.toFixed(1)}ch exceeds its reading cap ${cap.toFixed(1)}ch`);
      }
    }
    for (const box of inspector.boxes) {
      const style = styleOf(box, law.tuples);
      if (style !== 'note') {
        out.push(`${at}: inspector body "${box.text}" reads ${style ?? 'no declared style'}; expected note`);
      }
      if (box.measure < 30) {
        out.push(`${at}: inspector body "${box.text}" measures ${box.measure.toFixed(1)}ch; minimum 30ch`);
      }
    }
  });
}

async function probeDiagrams(at: string, out: string[]): Promise<void> {
  const overflow = await evaluate<DiagramOverflow[]>(DIAGRAM_PROBE);
  for (const found of overflow) out.push(formatDiagramOverflow(found, at));
  const scale = await evaluate<DiagramScale[]>(DIAGRAM_SCALE_PROBE);
  for (const found of scale) out.push(formatDiagramScale(found, at));
  /* One reading per slot, and the reading the slot's own measure asks for. */
  const reading = await evaluate<DiagramReading[]>(DIAGRAM_READING_PROBE);
  for (const found of reading) out.push(formatDiagramReading(found, at));
  /* Every diagram frame is centred in its slot. */
  const placement = await evaluate<DiagramPlacement[]>(DIAGRAM_PLACEMENT_PROBE);
  for (const found of placement) out.push(formatDiagramPlacement(found, at));
  /* A labelled edge is a box: it must miss every tile, wire, stop, label,
     and band frame the browser actually paints. */
  const labels = await evaluate<DiagramLabelIssue[]>(DIAGRAM_LABEL_PROBE);
  for (const found of labels) out.push(formatDiagramLabel(found, at));
  const copy = await evaluate<DiagramCopyIssue[]>(DIAGRAM_COPY_PROBE);
  for (const found of copy) out.push(formatDiagramCopy(found, at));
}

async function probeSpacingAndIcons(route: typeof routes[number], viewport: SweepViewport, at: string, out: string[]): Promise<void> {
  const spacing = await evaluate<SpacingProbe>(SPACING_PROBE);
  for (const found of spacing.perimeter) out.push(formatPerimeter(found, at));
  const iconSamples = await evaluate<PrefixIconSample[]>(PREFIX_ICON_PROBE);
  out.push(...prefixIconFailures(iconSamples, { page: route.id, viewport: `${viewport.width}x${viewport.height}` }));
}

async function probeLawChecks(at: string, law: LawProbe, out: string[]): Promise<void> {
  if (law.scrollWidth > law.inner + 1) {
    out.push(`${at}: horizontal overflow (${law.scrollWidth} of ${law.inner})`);
  }
  for (const panel of law.panels) {
    if (panel.overflow > 1) out.push(`${at}: ${panel.id} grows ${panel.overflow}px past its panel`);
    if (panel.wrapOutside > 0.5) out.push(`${at}: ${panel.id} content escapes by ${panel.wrapOutside.toFixed(1)}px`);
  }
  const offRole = law.boxes.filter((box) => !tupleOf(box, law.tuples));
  if (offRole.length > 0) {
    const first = offRole.slice(0, 3).map((box) =>
      `${box.tag}${box.cls ? '.' + box.cls.split(' ')[0] : ''} "${box.text}" ${box.size}/${box.leading.toFixed(2)} w${box.weight} t${box.track.toFixed(3)} ${box.family}${box.why ? ` [${box.why}]` : ''}`);
    out.push(`${at}: ${offRole.length} of ${law.boxes.length} text boxes leave the role scale (${first.join('; ')})`);
  }
}

async function probeOverlap(at: RouteAt, out: string[]): Promise<void> {
  const found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  for (const violation of found) out.push(formatOverlap(violation, at));
}

async function probeEdge(at: RouteAt, sweep: LawSweep): Promise<void> {
  const found = await evaluate<EdgeViolation[]>(EDGE_PROBE);
  for (const violation of found) {
    if (violation.severity === 'error') sweep.edge.push(formatEdge(violation, at));
    else sweep.edgeWarnings.push({ violation, at });
  }
}

async function probeIllustration(at: RouteAt, out: string[]): Promise<void> {
  const found = await evaluate<IllustrationViolation[]>(ILLUSTRATION_PROBE);
  for (const violation of found) out.push(formatIllustrationViolation(violation, at));
}

function collectArt(violations: ArtViolation[], at: RouteAt, sweep: LawSweep): void {
  for (const violation of violations) {
    const message = formatArtViolation(violation, at);
    if (violation.rule === 'art.copy') sweep.figureCopy.push(message);
    else sweep.art.push(message);
  }
}

async function probeArt(at: RouteAt, sweep: LawSweep): Promise<void> {
  const reduced = await evaluate<ArtViolation[]>(ART_SCENE_PROBE);
  collectArt(reduced, at, sweep);
  await activePage().emulateMedia({ reducedMotion: 'no-preference' });
  const moving = await evaluate<ArtViolation[]>(ART_SCENE_PROBE);
  collectArt(moving, at, sweep);
  /* The next route's laws read the still pose; the motion pose ends here. */
  await activePage().emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
}

async function probeEndpointLaws(
  route: typeof routes[number], viewport: SweepViewport, sweep: LawSweep, tools: LawTools,
): Promise<void> {
  if (!isInteractiveViewport(viewport)) return;
  const key = `${route.id}@${viewport.width}x${viewport.height}`;
  sweep.interactive[key] = await probeInteractive(route, viewport, tools);
  sweep.state[key] = await probeExposedState(route, viewport, tools);
}

async function sweepRoute(
  route: typeof routes[number], viewport: SweepViewport, lawScript: string, sweep: LawSweep, tools: LawTools,
): Promise<void> {
  /* A redirect stub paints no page: the law sweeps documents, not stubs. */
  if (route.ssr === false || route.kind === 'redirect') return;
  const at = `${route.id} ${viewport.width}x${viewport.height}`;
  const routeAt = { page: route.id, viewport: `${viewport.width}x${viewport.height}` };
  await goto(route.path);
  await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, `${at} fonts`);
  await waitForFonts();
  const law = await evaluate<LawProbe>(lawScript);
  await probeSurfaces(at, sweep.typePanelChrome);
  await probeInspectors(at, law, sweep.typePanelChrome);
  await probeDiagrams(at, sweep.typePanelChrome);
  await probeSpacingAndIcons(route, viewport, at, sweep.typePanelChrome);
  await probeLawChecks(at, law, sweep.typePanelChrome);
  await probeOverlap(routeAt, sweep.overlap);
  await probeEdge(routeAt, sweep);
  await probeIllustration(routeAt, sweep.illustration);
  await probeArt(routeAt, sweep);
  await probeEndpointLaws(route, viewport, sweep, tools);
}

async function sweepViewport(viewport: SweepViewport, lawScript: string, sweep: LawSweep, tools: LawTools): Promise<void> {
  await setViewport(viewport.width, viewport.height);
  for (const route of routes) await sweepRoute(route, viewport, lawScript, sweep, tools);
}

async function sweepAll(): Promise<LawSweep> {
  const sweep: LawSweep = {
    typePanelChrome: [], overlap: [], edge: [], edgeWarnings: [], illustration: [], art: [], figureCopy: [],
    interactive: {}, state: {},
  };
  const lawScript = readLaw(await readTypeContract());
  const tools = await createLawTools();
  for (const viewport of LAW_VIEWPORTS) await sweepViewport(viewport, lawScript, sweep, tools);
  return sweep;
}

/* Memoized: the law tests share one traversal, so a failure list is collected
   once even though each test asserts its own law. */
let lawSweepPromise: Promise<LawSweep> | undefined;
function collectLawSweep(): Promise<LawSweep> {
  lawSweepPromise ??= sweepAll();
  return lawSweepPromise;
}

test('law: every route holds the type, panel, and chrome law at every viewport', async () => {
  const { typePanelChrome: failures } = await collectLawSweep();
  assert.equal(failures.length, 0, failures.slice(0, 25).join('\n'));
});



/* The painted overlap law. A role names what a box may cover; the matrix and
   the z order come from the one engine table. The subject is a role root, so
   the law reads boxes and the hit test, never a selector list. */
test('law: roles do not overlap an undeclared role', async () => {
  const { overlap: failures } = await collectLawSweep();
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
});



test('law: one physical edge paints one line', async (t) => {
  const { edge: failures, edgeWarnings: warnings } = await collectLawSweep();
  /* A full-width band that doubles one edge is not yet the fill case, so it
     does not fail the law. It stays visible: the count and the first five
     reports are the ratchet's input. */
  t.diagnostic(`boundary warnings: ${String(warnings.length)}`);
  for (const { violation, at } of warnings.slice(0, 5)) t.diagnostic(formatEdge(violation, at));
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
  /* The ratchet keeps a known band visible without hardening it into a law:
     the route set must match exactly, so a fix and a regression both land as
     an edit to this list. */
  const warned = new Set(warnings.map(({ at }) => at.page));
  assert.deepEqual([...warned].sort(), [...EDGE_WARNED_ROUTES].sort(),
    `boundary warning routes changed: ${[...warned].join(', ') || 'none'}`);
});



test('law: heading prefix icons keep their optical size', async () => {
  await setViewport(1440, 900);
  await navigate('/design-system/components/header/');
  const samples = await evaluate<PrefixIconSample[]>(PREFIX_ICON_PROBE);
  const failures = prefixIconFailures(samples, { page: 'header', viewport: '1440x900' });
  assert.deepEqual(failures, [], 'heading icons drifted from the shared canvas');
});



/* The illustration composition law: every marked cell stays inside the scene,
   holds the graphics grid, shares one axis, and clears every other cell. */
test('law: every illustration keeps its grid, lanes, and axis', async () => {
  const { illustration: failures } = await collectLawSweep();
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
});



/* The art scene law: every declared part stays inside its scene and clear of
   every declared occluder, in the still pose and sampled motion. */
test('law: every art scene keeps its parts inside and clear', async () => {
  const { art: failures } = await collectLawSweep();
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
});

test('law: every figure copy stays in its scene content box', async () => {
  const { figureCopy: failures } = await collectLawSweep();
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
});



const entriesAtWidth = (record: Record<string, string[]>, width: number): Array<[string, string[]]> =>
  Object.entries(record).filter(([key]) => key.split('@')[1]?.startsWith(`${String(width)}x`));

const expectedSweepEntries = (): number => routes.filter((route) => route.ssr !== false && route.kind !== 'redirect').length;

test('law: every interactive target is reachable', async () => {
  const { interactive } = await collectLawSweep();
  for (const width of INTERACTIVE_WIDTHS) {
    const entries = entriesAtWidth(interactive, width);
    assert.equal(entries.length, expectedSweepEntries(), `${width}px reachability sweep covers every route`);
    const failures = entries.flatMap(([, list]) => list);
    assert.equal(failures.length, 0, `${width}px:\n${failures.slice(0, 30).join('\n')}`);
  }
});

test('law: every exposed state paints a distinct surface', async () => {
  const { state } = await collectLawSweep();
  for (const width of INTERACTIVE_WIDTHS) {
    const entries = entriesAtWidth(state, width);
    assert.equal(entries.length, expectedSweepEntries(), `${width}px state sweep covers every route`);
    const failures = entries.flatMap(([, list]) => list);
    assert.equal(failures.length, 0, `${width}px:\n${failures.slice(0, 30).join('\n')}`);
  }
});



/* The live token sheet is appended after the authored sheets. The role law
   must hold in that document too: the shipped theme is the reader's document,
   not a test fixture. */
test('law: the default theme keeps the desktop composition', async () => {
  await setViewport(1440, 900);
  const failures = [];
  for (const pathName of ['/', '/surface/']) {
    await gotoApplied(pathName);
    await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, `${pathName} fonts`);
    const found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
    for (const violation of found) failures.push(formatOverlap(violation, { page: pathName, viewport: '1440x900' }));
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
});



/* Canaries prove the probes can fail; they read a disposable document and
   share one page, so a probe regression stays visible without a route sweep. */
let canaryPagePromise: Promise<Page> | undefined;

function canaryPage(): Promise<Page> {
  if (!canaryPagePromise) {
    const browser = sharedBrowser();
    canaryPagePromise = browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
      colorScheme: 'light',
    });
  }
  return canaryPagePromise;
}

after(async () => {
  const page = canaryPagePromise ? await canaryPagePromise.catch(() => undefined) : undefined;
  await page?.context().close().catch(() => {});
});



test('law canary: the boundary gate catches a doubled edge', async () => {
  const page = await canaryPage();
  const base = '.frame{position:absolute;left:20px;top:20px;width:200px;height:100px;border:1px solid #888;box-sizing:border-box}';
  const draw = (child: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>html,body{margin:0}${base}.child{${child}}</style><div class="frame"><div class="child"></div></div>`));

  await draw('position:absolute;inset:0;border:1px solid #888;box-sizing:border-box');
  const fill = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
  assert.equal(fill.filter((v) => v.severity === 'error').length, 4, 'a fill doubles every side');

  /* A sheet that fills the stack and adds one bottom rule is an error even
     though it paints one side; a partial band is the warning tier. */
  await draw('position:absolute;inset:0;border-bottom:1px solid #888;box-sizing:border-box');
  const sheet = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
  assert.deepEqual(sheet.filter((v) => v.severity === 'error').map((v) => v.side), ['bottom'],
    'a filled sheet that adds one rule is an error on that side');

  await draw('position:absolute;left:0;right:0;bottom:0;height:20px;border-bottom:1px solid #888;box-sizing:border-box');
  const band = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
  assert.equal(band.filter((v) => v.severity === 'error').length, 0, 'a partial band is not a fill');
  assert.ok(band.some((v) => v.severity === 'warning' && v.side === 'bottom'), 'the doubling band is a warning');

  await draw('position:absolute;inset:0;box-sizing:border-box');
  const clean = await page.evaluate<EdgeViolation[]>(EDGE_PROBE);
  assert.deepEqual(clean, [], 'a borderless child adds no stroke');
});



test('law canary: the figure copy gate catches a drifted note', async () => {
  const page = await canaryPage();
  const draw = (copyPad: string): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>html,body{margin:0}.figure{width:300px}.scene{display:block;width:300px;height:60px;padding-inline:20px;box-sizing:border-box}.copy{padding-inline:${copyPad}}</style><figure class="figure"><div class="scene" data-art role="img" aria-label="canary scene">art</div><div data-art-copy class="copy"><div data-art-slot="footer">Copy</div></div></figure>`));

  await draw('20px');
  const aligned = await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE);
  assert.equal(aligned.filter((v) => v.rule === 'art.copy').length, 0, 'aligned copy passes');

  await draw('7px');
  const drifted = await page.evaluate<ArtViolation[]>(ART_SCENE_PROBE);
  assert.ok(drifted.some((v) => v.rule === 'art.copy' && v.slot === 'footer' && v.side === 'start'), 'outdented copy fails');
});

test('law canary: the inset gate reads scrollports and chart marks', async () => {
  const page = await canaryPage();
  const draw = (body: string, frameStyle = ''): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>html,body{margin:0}.frame{width:240px;height:80px;margin:20px;outline:1px solid #888;outline-offset:-1px;overflow-x:auto;box-sizing:border-box;${frameStyle}}</style><div class="frame" data-component="Chart">${body}</div>`));

  await draw('<span>Flush label</span>');
  const flushText = await page.evaluate<SpacingProbe>(SPACING_PROBE);
  assert.ok(flushText.perimeter.some((v) => v.component === 'Chart' && v.side === 'left'),
    'the frame scrollport does not hide flush text');

  await draw('<span>Inset label</span>', 'padding:16px');
  const insetText = await page.evaluate<SpacingProbe>(SPACING_PROBE);
  assert.equal(insetText.perimeter.filter((v) => v.component === 'Chart').length, 0, 'a padded frame clears text');

  await draw('<span data-chart-mark="" style="display:block;height:10px;background:#888"></span>');
  const flushMark = await page.evaluate<SpacingProbe>(SPACING_PROBE);
  assert.ok(flushMark.perimeter.some((v) => v.component === 'Chart' && v.side === 'right'),
    'a flush chart mark is reported');
});

test('law canary: the overlap gate catches every declared role rule', async () => {
  const page = await canaryPage();
  const inject = (html: string): Promise<unknown> =>
    page.evaluate((markup) => { document.body.insertAdjacentHTML('beforeend', markup); return true; }, html);
  const clear = (): Promise<unknown> =>
    page.evaluate(() => { document.querySelectorAll('[data-canary]').forEach((el) => el.remove()); return true; });
  const probe = (): Promise<OverlapViolation[]> => page.evaluate<OverlapViolation[]>(OVERLAP_PROBE);
  const slot = (found: OverlapViolation[], rule: string, name: string): boolean =>
    (found as SlotViolation[]).some((v) =>
      v.rule === rule &&
      [v.a?.slot, v.b?.slot, v.owner?.slot, v.target?.slot, v.covering?.slot, v.top?.slot, v.low?.slot].includes(name));

  await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction('document.fonts.status === "loaded"');

  await inject(`<div data-canary data-role="flow" data-slot="a" style="position:fixed;left:100px;top:100px;width:200px;height:100px"></div>
    <div data-canary data-role="flow" data-slot="b" style="position:fixed;left:150px;top:120px;width:200px;height:100px"></div>`);
  let found = await probe();
  assert.ok(slot(found, 'layout.overlap', 'a') && slot(found, 'layout.overlap', 'b'), 'two flow boxes overlap');
  await clear();

  await inject(`<div data-canary data-role="flow" data-slot="c" style="position:fixed;left:100px;top:300px;width:120px;height:80px"></div>
    <div data-canary data-role="floating" data-slot="d" style="position:fixed;left:120px;top:320px;width:60px;height:60px;z-index:20"></div>`);
  found = await probe();
  assert.ok(!slot(found, 'layout.overlap', 'd'), 'floating may cross flow');
  assert.ok(slot(found, 'layout.inset', 'd'), 'a floating box declares its inset');
  await clear();

  await inject(`<div data-canary data-role="flow" data-slot="under" style="position:fixed;left:100px;top:300px;width:120px;height:80px;z-index:10"></div>
    <div data-canary data-role="floating" data-slot="below" style="position:fixed;left:120px;top:320px;width:60px;height:60px;z-index:0"></div>`);
  found = await probe();
  assert.ok(slot(found, 'layout.layer', 'below'), 'the higher role must be the hit');
  await clear();

  await inject(`<div data-canary data-role="floating" data-slot="e" style="position:fixed;left:0;top:0;width:60px;height:60px;z-index:20"></div>`);
  found = await probe();
  assert.ok(found.some((v) => v.rule === 'layout.overlap' && [v.a?.slot, v.b?.slot].includes('e')), 'floating may not cross chrome');
  await clear();

  await inject(`<div data-canary data-role="flow" data-slot="esc" style="position:fixed;left:400px;top:100px;width:100px;height:100px">
      <div style="width:220px;height:20px"></div>
    </div>`);
  found = await probe();
  assert.ok(slot(found, 'layout.escape', 'esc'), 'a flow child may not escape its slot');
  await clear();

  const target = await page.evaluate<TargetProbe>(`(() => {
    const el = [...document.querySelectorAll('main a[href]')].find((n) => n.getClientRects().length);
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  })()`);
  await inject(`<div data-canary data-role="floating" data-slot="cover" style="position:fixed;left:${target.left}px;top:${target.top}px;width:${Math.max(24, target.width)}px;height:${Math.max(24, target.height)}px;z-index:20"></div>`);
  found = await probe();
  assert.ok(slot(found, 'layout.occluded', 'cover'), 'a floating box may not take a target');
  await clear();

  await page.evaluate(`document.documentElement.style.scrollPaddingTop = '0px'`);
  found = await probe();
  assert.ok(found.some((v) => v.rule === 'chrome.focus-hidden'), 'the scroll reserve is checked');
  await page.evaluate(`document.documentElement.style.removeProperty('scroll-padding-top')`);
});



test('law canary: the reachability gate catches a click-through layer', async () => {
  const page = await canaryPage();
  const session = await page.context().newCDPSession(page);
  const canaryUi = interaction({ cdp: asCdp(session), evaluate: (expression) => page.evaluate(expression) });
  try {
    const html = '<!doctype html><style>html,body{height:100%;margin:0}.bar{position:absolute;inset:0;pointer-events:none}.bar button{display:block;width:120px;height:44px;margin:40px}</style><div class="bar"><button>dead</button></div>';
    await page.goto('data:text/html,' + encodeURIComponent(html));
    const result = await canaryUi.probeAll('button');
    assert.equal(result.failures.length, 1, 'the gate must see the dead button');
    assert.match(JSON.stringify(result.failures), /bar/, 'the report names the click-through layer');
  } finally {
    await session.detach().catch(() => {});
  }
});



test('law canary: the diagram gate catches text past its node', async () => {
  const page = await canaryPage();
  const sheet = '.canvas{position:relative;width:300px;height:160px}.node{position:absolute;left:0;top:0;width:120px;height:40px}.node span{display:block;font:16px/1.2 sans-serif}';
  const draw = (label: string, wrap: boolean): Promise<unknown> => page.goto('data:text/html,' + encodeURIComponent(
    `<!doctype html><style>html,body{margin:0}${sheet}.node span{white-space:${wrap ? 'normal' : 'nowrap'}}</style><div class="canvas" data-diagram="canary"><div class="node" data-diagram-node="one"><span>${label}</span></div></div>`));

  await draw('A label that cannot fit', false);
  const found = await page.evaluate<DiagramOverflow[]>(DIAGRAM_PROBE);
  assert.deepEqual(found.map((entry) => entry.node), ['one'], 'a label past its node is a violation');

  await draw('Short', true);
  assert.deepEqual(await page.evaluate<DiagramOverflow[]>(DIAGRAM_PROBE), [], 'a label inside its node is clean');
});
