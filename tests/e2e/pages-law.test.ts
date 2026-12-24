/* Page contracts: law group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ICON_KITS } from '../../packages/theme/kits.ts';
import { DEFAULT_BRAND } from '../../packages/theme/brand.ts';
import { LAW_VIEWPORTS } from '../support/viewports.ts';
import { interaction } from '../support/interaction.ts';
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
import { EDGE_WARNED_ROUTES, activePage, asCdp, baseUrl, evaluate, goto, gotoApplied, headGapFailures, navigate, readLaw, readTypeContract, registerPagesHarness, setViewport, sharedBrowser, styleOf, tupleOf, waitFor, waitForFonts } from '../support/pages-harness.ts';
import type { HeadProbe, LawProbe, SurfaceProbe } from '../support/pages-harness.ts';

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
    /* The home boot can repaint once under a stored brand, so the read polls the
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
  if (law.clearance && law.clearance.gap < law.clearance.floor - 0.5) {
    out.push(`${at}: running head clears ${law.clearance.gap.toFixed(1)}px, below ${law.clearance.floor}px`);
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

async function probeArt(at: RouteAt, out: string[]): Promise<void> {
  const reduced = await evaluate<ArtViolation[]>(ART_SCENE_PROBE);
  for (const violation of reduced) out.push(formatArtViolation(violation, at));
  await activePage().emulateMedia({ reducedMotion: 'no-preference' });
  const moving = await evaluate<ArtViolation[]>(ART_SCENE_PROBE);
  for (const violation of moving) out.push(formatArtViolation(violation, at));
  /* The next route's laws read the still pose; the motion pose ends here. */
  await activePage().emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
}

async function sweepRoute(route: typeof routes[number], viewport: SweepViewport, lawScript: string, sweep: LawSweep): Promise<void> {
  if (route.ssr === false) return;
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
  await probeArt(routeAt, sweep.art);
}

async function sweepIllustrationRoute(route: typeof routes[number], viewport: SweepViewport, sweep: LawSweep): Promise<void> {
  if (route.ssr === false) return;
  await goto(route.path);
  await waitForFonts();
  const at = { page: route.id, viewport: `${viewport.width}x${viewport.height}` };
  await probeIllustration(at, sweep.illustration);
}

async function sweepViewport(viewport: SweepViewport, lawScript: string, sweep: LawSweep, full: boolean): Promise<void> {
  await setViewport(viewport.width, viewport.height);
  for (const route of routes) {
    if (full) await sweepRoute(route, viewport, lawScript, sweep);
    else await sweepIllustrationRoute(route, viewport, sweep);
  }
}

async function sweepAll(): Promise<LawSweep> {
  const sweep: LawSweep = { typePanelChrome: [], overlap: [], edge: [], edgeWarnings: [], illustration: [], art: [] };
  const lawScript = readLaw(await readTypeContract());
  const extra = [{ width: 1024, height: 900 }, { width: 1025, height: 900 }];
  for (const viewport of LAW_VIEWPORTS) await sweepViewport(viewport, lawScript, sweep, true);
  for (const viewport of extra) await sweepViewport(viewport, lawScript, sweep, false);
  return sweep;
}

/* Memoized: the five law tests share one traversal, so a failure list is
   collected once even though each test asserts its own law. */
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



test('law: every icon kit keeps the heading prefix optical size', async () => {
  await setViewport(1440, 900);
  await navigate('/design-system/components/header/');
  for (const kit of Object.keys(ICON_KITS)) {
    await evaluate(`document.documentElement.dataset.iconKit = ${JSON.stringify(kit)}`);
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const samples = await evaluate<PrefixIconSample[]>(PREFIX_ICON_PROBE);
    const failures = prefixIconFailures(samples, { page: 'header', viewport: `1440x900 ${kit}` });
    assert.deepEqual(failures, [], `${kit}: heading icons drifted from the shared canvas`);
  }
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



/* The live token sheet is appended after the authored sheets. The role law
   must hold in that document too: the stored-brand state is the reader's
   returning visit, not a test fixture. */
test('law: a stored brand keeps the desktop composition', async () => {
  await setViewport(1440, 900);
  const failures = [];
  for (const pathName of ['/', '/surface/']) {
    await gotoApplied(pathName, DEFAULT_BRAND);
    await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, `${pathName} fonts`);
    const found = await evaluate<OverlapViolation[]>(OVERLAP_PROBE);
    for (const violation of found) failures.push(formatOverlap(violation, { page: pathName, viewport: '1440x900' }));
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n\n'));
});



test('law: the running head keeps its air on a card', async () => {
  const failures = [];
  /* The short fold and the desktop are the two poses: the 320 sheet and the
     1440 popover read the same relation. The pack sweep lives in the pager
     test above, so a tight space base is covered there. */
  const viewports = LAW_VIEWPORTS.filter((viewport) => viewport.width === 320 || viewport.width === 1440);
  /* The chrome is one component; the deck and the docs read the same relation.
     Two route compositions are enough, and the pack sweep above covers the
     space base. A route sweep would re-measure the same chrome 28 times. */
  const paths = ['/', '/surface/'];
  const browser = await sharedBrowser();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  const session = await page.context().newCDPSession(page);
  const lawUi = interaction({ cdp: asCdp(session), evaluate: (expression) => page.evaluate(expression) });
  const settle = () => page.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const escape = async () => {
    await session.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await session.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  };
  const read = () => page.evaluate<HeadProbe>(`(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, width: b.width, height: b.height };
    };
    const chip = document.querySelector('.pager-chip');
    const panel = document.querySelector('.pager-contents');
    const corners = panel ? getComputedStyle(panel) : null;
    return {
      spine: box('.pager-spine'),
      chip: box('.pager-chip'),
      panel: box('.pager-contents'),
      air: chip ? parseFloat(getComputedStyle(chip).paddingTop) : 0,
      radius: corners ? [corners.borderTopLeftRadius, corners.borderTopRightRadius, corners.borderBottomRightRadius, corners.borderBottomLeftRadius].map(parseFloat) : null,
      viewport: innerWidth,
    };
  })()`);
  try {
    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
      for (const routePath of paths) {
        const at = `${routePath} ${viewport.width}x${viewport.height}`;
        await page.goto(`${baseUrl}${routePath}?air=${viewport.width}`, { waitUntil: 'networkidle' });
        await settle();
        if (!(await page.evaluate('Boolean(document.querySelector(".pager-trigger"))'))) continue;

        const closed = await read();
        for (const failure of headGapFailures({ spine: closed.spine, chip: closed.chip, air: closed.air })) {
          failures.push(`${at}: closed ${failure}`);
        }

        await lawUi.realClick('.pager-trigger');
        await page.waitForFunction('document.querySelector(".pager-contents")?.matches(":popover-open") === true', null, { timeout: 3000 });
        await settle();
        const open = await read();
        for (const failure of headGapFailures(open)) failures.push(`${at}: open ${failure}`);

        await escape();
        await page.waitForFunction('!document.querySelector(".pager-contents")?.matches(":popover-open")', null, { timeout: 3000 });
      }
    }
  } finally {
    await page.context().close();
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
});
