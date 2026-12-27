/* Page contracts: geometry group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCSS } from '../../packages/theme/tokens.ts';
import { BOUNDARY_VIEWPORTS } from '../support/viewports.ts';
import { SPACING_PROBE, spacingModelFailures } from '../support/spacing.ts';
import type { SpacingProbe } from '../support/spacing.ts';
import { CONTROL_ROLES, FRAME_GEOMETRY, GRID_GEOMETRY, READ_ACTION, READ_BOXES, READ_CONTROLS, READ_GEOMETRY, READ_HEADER_GAPS, READ_LEADING, READ_LEADINGS, READ_ROLE_LEADINGS, ROLE_NAMES, SEAM_ROUTES, STRICT_GEOMETRY, TIER_PATHS, errors, evaluate, goto, registerPagesHarness, setViewport, waitFor, waitForFonts, waitForStyles } from '../support/pages-harness.ts';
import type { ActionProbe, ControlProbe, GeometryProbe, GridProbe, TextBoxProbe } from '../support/pages-harness.ts';

registerPagesHarness();

/* Axis overrides are covered at unit level; the browser proves the rendered
   theme at the desktop pose. */

/* Paint a full generated sheet for a config in place of the default one, so
   the runtime utilities (grid spans, measure caps) stay present. The sheet is
   scoped to `[data-merlin-layout]`, the same gate `paintThemeSheet` sets. */
function paintConfig(config: Record<string, unknown>): Promise<void> {
  const css = generateCSS(config);
  return evaluate(`(() => {
    let el = document.getElementById('merlin-primitives');
    if (!el) {
      el = document.createElement('style');
      el.id = 'merlin-primitives';
      document.head.appendChild(el);
    }
    el.textContent = ${JSON.stringify(css)};
    document.documentElement.setAttribute('data-merlin-layout', '');
  })()`);
}



test('type: no component box rides the page leading', async () => {
  await setViewport(1440, 900);
  for (const pathName of TIER_PATHS) {
    await goto(pathName);
    await waitFor(() => evaluate('document.querySelectorAll(".ds-demo").length > 0'), 5000, `${pathName} specimens`);
    /* The line box is font-metric dependent: measure only after the faces
       land, or the strut of the fallback is read as a defect. */
    await waitFor(() => evaluate('document.fonts.status === "loaded"'), 10000, `${pathName} fonts`);
    const declared = await evaluate<number[]>(READ_LEADINGS);
    assert.ok(declared.length === ROLE_NAMES.length, `${pathName}: the role leadings resolve`);
    const boxes = await evaluate<TextBoxProbe[]>(`(${READ_BOXES})()`);
    assert.ok(boxes.length > 0, `${pathName}: the specimens paint text`);
    const offRole = boxes.filter((box) => {
      const ratio = parseFloat(box.lineHeight) / parseFloat(box.fontSize);
      return !declared.some((value) => Math.abs(ratio - value) < 0.01);
    });
    assert.deepEqual(offRole.slice(0, 5), [],
      `${pathName}: a text box does not read a declared leading (${offRole.length} of ${boxes.length})`);
  }
});



test('grid: stored and live layouts replace every default breakpoint and span', async () => {
  const layout = {
    columns: 4, breakpoints: { sm: '300px', md: '50rem', lg: '900px' }, stackBelow: 'sm',
    responsive: { md: { columns: 8, gutter: '60px' }, lg: { columns: 16, gutter: '80px' } },
  };
  await setViewport(600, 900);
  await goto('/design-system/');
  /* The layout axis is exercised through a generated sheet, the same sheet a
     config override would have produced: paint it in place of the default. */
  await paintConfig({ layout });
  await evaluate(`document.body.insertAdjacentHTML('beforeend', '<div class="wrap" id="wrap-probe"></div><div class="grid" id="grid-probe"><div class="grid-span-13"></div></div>')`);
  const readGrid = () => evaluate<GridProbe>(`(() => {
    const grid = document.querySelector('#grid-probe');
    return [Number(getComputedStyle(grid).getPropertyValue('--grid-columns')),
      getComputedStyle(grid.firstElementChild).gridColumn,
      getComputedStyle(document.documentElement).getPropertyValue('--layout-gutter').trim(),
      document.documentElement.getBoundingClientRect().width,
      document.querySelector('#wrap-probe').getBoundingClientRect().width];
  })()`);
  assert.deepEqual((await readGrid()).slice(0, 2), [4, 'span 13']);
  await setViewport(250, 900);
  assert.equal((await readGrid())[1], '1 / -1');
  await setViewport(850, 900);
  await waitFor(async () => (await readGrid())[4] === 790, 3000, 'medium gutter');
  assert.deepEqual(await readGrid(), [8, 'span 13', '60px', 850, 790]);
  await setViewport(1000, 900);
  await waitFor(async () => (await readGrid())[4] === 920, 3000, 'large gutter');
  assert.deepEqual(await readGrid(), [16, 'span 13', '80px', 1000, 920]);
  await paintConfig({ layout: { columns: 6, breakpoints: { sm: '300px' }, stackBelow: 'sm' } });
  await setViewport(600, 900);
  assert.deepEqual((await readGrid()).slice(0, 2), [6, 'span 1']);
});



test('type: the default theme owns the control leading it declares', async () => {
  await setViewport(1440, 900);
  await goto('/design-system/components/button/');
  const leadings = await evaluate<Record<string, number>>(READ_ROLE_LEADINGS);
  for (const role of Object.values(CONTROL_ROLES)) {
    assert.ok(Number.isFinite(leadings[role]), `${role}: leading is a number`);
  }
  const controls = await evaluate<ControlProbe[]>(READ_CONTROLS);
  const action = await evaluate<ActionProbe>(READ_ACTION);
  assert.ok(controls.length >= 6, 'the control specimens render');
  for (const control of controls) {
    const role = control.size ? CONTROL_ROLES[control.size] : undefined;
    assert.ok(role, `"${control.label}" declares a size (${control.size})`);
    assert.ok(
      Math.abs(control.lineHeight - leadings[role] * control.fontSize) < 0.05,
      `"${control.label}" ${control.size} leading ${control.lineHeight} is not the declared ${role} role (${leadings[role] * control.fontSize})`
    );
    const box = control.lineHeight + control.padTop + control.padBottom + control.borderTop + control.borderBottom;
    assert.ok(
      Math.abs(control.height - box) < 0.6,
      `"${control.label}" height ${control.height} is not leading + pad + ring (${box})`
    );
    /* The CTA band is the brand's: a brand may change the label and the pad,
       not turn the primary action into a banner. */
    if (control.size === 'lg') {
      assert.ok(control.height >= 36 && control.height <= 50,
        `large control ${control.height} is outside the 36–50px CTA band`);
    }
    if (control.variant === 'action') {
      assert.equal(control.borderTop, 0, 'a fill control spends no border');
      assert.equal(control.bg, action.fill, 'the click fill is --color-action');
      assert.equal(control.ink, action.ink, 'the click ink is --on-action');
      assert.equal(control.radius, action.radius, 'the control spends its declared rung');
    }
    if (control.variant === 'outline') {
      assert.ok(control.borderTop > 0, 'an outline control carries its ring');
    }
  }
  assert.deepEqual(errors, [], 'no console errors');
});

test('geometry: one wrap, one grid, and one measure on the frame routes', async () => {
  const failures = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  for (const [width, height] of BOUNDARY_VIEWPORTS) {
    await setViewport(width, height);
    for (const pathName of [...STRICT_GEOMETRY, ...FRAME_GEOMETRY]) {
      await goto(pathName);
      await waitForStyles();
      await waitForFonts();
      const g = await evaluate<GeometryProbe>(READ_GEOMETRY);
      const at = `${pathName} ${width}`;
      const strict = STRICT_GEOMETRY.includes(pathName);
      if (strict && g.wraps !== 1) failures.push(`${at}: ${g.wraps} content wraps`);
      if (strict && g.nested) failures.push(`${at}: nested wrap`);
      if (strict && g.mainTracks !== null && g.mainTracks === 'none') failures.push(`${at}: document main lost its inherited tracks`);
      if (g.scrollWidth > g.width + 1) failures.push(`${at}: horizontal overflow`);
      if (g.main && g.aside) {
        if (width > 1024) {
          if (g.aside.r > g.main.l + 1) failures.push(`${at}: aside overlaps main`);
          if (g.pill) {
            const gutter = g.main.l - g.aside.r;
            if (g.main.l - g.pill.r < gutter - 1) failures.push(`${at}: docs tree eats the frame gutter`);
          }
        } else if (!near(g.aside.l, g.main.l) || !near(g.aside.r, g.main.r)) {
          failures.push(`${at}: frame does not stack`);
        }
      }
      if (strict && g.headerContent && g.sectionHeader) {
        if (!near(g.headerContent.l, g.sectionHeader.l) || !near(g.headerContent.r, g.sectionHeader.r)) {
          failures.push(`${at}: page and section headers do not share the band edge`);
        }
        if (g.main && g.headerContent.w > g.main.w + 1) failures.push(`${at}: header exceeds the main slot`);
      }
      if (strict && g.headerContent && g.section) {
        if (!near(g.headerContent.l, g.section.l) || !near(g.headerContent.r, g.section.r)) {
          failures.push(`${at}: header does not fill the band`);
        }
      }
      if (strict && g.headerContent && g.sectionHeader && g.proseChild) {
        if (!near(g.sectionHeader.l, g.proseChild.l)) {
          failures.push(`${at}: header and prose do not share a left edge`);
        }
        if (g.proseMax === 'none') {
          if (Number.isFinite(g.proseAvailable) && !near(g.proseChild.w, g.proseAvailable)) {
            failures.push(`${at}: prose ${g.proseChild.w.toFixed(1)} does not fill its ${g.proseAvailable.toFixed(1)} slot`);
          }
        } else if (Number.isFinite(g.proseAvailable) && g.proseChild.w > g.proseAvailable + 1) {
          failures.push(`${at}: prose ${g.proseChild.w.toFixed(1)} exceeds its ${g.proseAvailable.toFixed(1)} slot`);
        }
        for (const cap of g.headerCaps) {
          if (cap.role !== 'reading') failures.push(`${at}: header text part names undeclared measure role "${cap.role}"`);
          if ((cap.token === 'none' || cap.token === '') && cap.max !== 'none') {
            failures.push(`${at}: uncapped ${cap.role} carries a cap (${cap.max})`);
          }
          if (cap.token !== 'none' && cap.token !== '' && cap.max === 'none') {
            failures.push(`${at}: ${cap.role} sets ${cap.token} but carries no cap`);
          }
        }
        if (g.headerLead && g.headerLead.role && g.headerLead.role !== 'reading') {
          failures.push(`${at}: header lead names measure role "${g.headerLead.role}"`);
        }
      }
      if (g.band && g.section) {
        if (!near(g.band.l, g.section.l) || !near(g.band.r, g.section.r)) {
          failures.push(`${at}: band object leaves the section band`);
        }
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n'));
});



/* Page content fills its slot. Only a surface that opts into the reading
   measure narrows a lead, prose block, or list. */
test('geometry: page content fills its slot; only opted-in blocks carry the reading cap', async () => {
  await setViewport(1440, 900);
  await goto('/runtime/');
  await waitForStyles();
  await waitForFonts();
  const content = await evaluate<{
    token: string; lead: { role: string; max: string; w: number; slot: number };
    prose: { role: string; max: string; w: number; parent: number };
    heading: { measure: string | null; max: string };
  }>(`(() => {
    const lead = document.querySelector('.page-header__content [data-type-part="lead"]');
    const leadSlot = document.querySelector('.page-header__content');
    const prose = document.querySelector('.page-section__body [data-component="Prose"]');
    const heading = document.querySelector('.page-header__content h1');
    const rootStyle = getComputedStyle(document.documentElement);
    const box = (el) => el.getBoundingClientRect();
    return {
      token: rootStyle.getPropertyValue('--measure-reading').trim(),
      lead: {
        role: lead?.getAttribute('data-measure') ?? '',
        max: getComputedStyle(lead).maxInlineSize,
        w: box(lead).width,
        slot: box(leadSlot).width,
      },
      prose: {
        role: prose?.getAttribute('data-measure') ?? '',
        max: getComputedStyle(prose).maxInlineSize,
        w: box(prose).width,
        parent: box(prose.parentElement).width,
      },
      heading: { measure: heading.getAttribute('data-measure'), max: getComputedStyle(heading).maxInlineSize },
    };
  })()`);
  assert.notEqual(content.token, 'none', 'the default theme still declares a concrete reading cap');
  assert.equal(content.lead.role, '', 'a page header lead opts into no measure role');
  assert.equal(content.lead.max, 'none', 'a page header lead carries no cap');
  assert.ok(Math.abs(content.lead.w - content.lead.slot) <= 1, `lead ${content.lead.w.toFixed(1)} fills its ${content.lead.slot.toFixed(1)} slot`);
  assert.equal(content.prose.role, '', 'page prose opts into no measure role');
  assert.equal(content.prose.max, 'none', 'page prose carries no cap');
  assert.ok(Math.abs(content.prose.w - content.prose.parent) <= 1, `prose ${content.prose.w.toFixed(1)} fills its ${content.prose.parent.toFixed(1)} slot`);
  assert.equal(content.heading.measure, null, 'the heading carries no measure role');
  assert.equal(content.heading.max, 'none', 'the heading carries no reading cap');
  await goto('/surface/architecture/');
  await waitForStyles();
  const list = await evaluate<{ role: string; max: string; w: number; band: number }>(`(() => {
    const list = document.querySelector('.page-section__body [data-component="NumberedList"]');
    const box = (el) => el.getBoundingClientRect();
    return {
      role: list?.getAttribute('data-measure') ?? '',
      max: getComputedStyle(list).maxInlineSize,
      w: box(list).width,
      band: box(list.parentElement).width,
    };
  })()`);
  assert.equal(list.role, '', 'NumberedList opts into no measure role');
  assert.equal(list.max, 'none', 'NumberedList carries no cap');
  assert.ok(Math.abs(list.w - list.band) <= 1, `NumberedList ${list.w.toFixed(1)} fills its ${list.band.toFixed(1)} band`);
  await goto('/');
  await waitForStyles();
  const home = await evaluate<{ role: string; max: string; w: number; band: number }>(`(() => {
    const lead = document.querySelector('#batch [data-type-part="lead"]');
    const band = document.querySelector('#batch .page-section__header');
    const box = (el) => el.getBoundingClientRect();
    return {
      role: lead?.getAttribute('data-measure') ?? '',
      max: getComputedStyle(lead).maxInlineSize,
      w: box(lead).width,
      band: box(band).width,
    };
  })()`);
  assert.equal(home.role, 'reading', 'a homepage section lead opts into the reading role');
  assert.notEqual(home.max, 'none', 'a homepage section lead carries the reading cap');
  assert.ok(home.w < home.band - 1, `homepage lead ${home.w.toFixed(1)} stays narrower than its ${home.band.toFixed(1)} band`);
});

/* The cap is a character promise, not a length in the abstract. Count real
   characters on the rendered lines of the longest opted-in lead. */
test('geometry: opted-in homepage leads land inside 45-75 counted CPL at desktop', async () => {
  await setViewport(1440, 900);
  await goto('/');
  await waitForStyles();
  await waitForFonts();
  const counts = await evaluate<{ token: string; lead: number[] }>(`(() => {
    const countLines = (el) => {
      const lines = new Map();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = node.textContent ?? '';
        for (let i = 0; i < text.length; i++) {
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const rect = range.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) continue;
          const key = Math.round(rect.top);
          lines.set(key, (lines.get(key) ?? 0) + 1);
        }
      }
      const ordered = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, n]) => n);
      return ordered.slice(0, -1);
    };
    const longest = (els) => [...els].sort((a, b) => (b.textContent ?? '').length - (a.textContent ?? '').length)[0];
    const lead = longest(document.querySelectorAll('[data-type-part="lead"][data-measure="reading"]'));
    return {
      token: getComputedStyle(document.documentElement).getPropertyValue('--measure-reading').trim(),
      lead: lead ? countLines(lead) : [],
    };
  })()`);
  assert.notEqual(counts.token, 'none', 'the default theme sets a concrete reading cap');
  assert.ok(counts.lead.length > 0, 'header lead: the desktop sample wraps across full lines');
  const avg = counts.lead.reduce((sum, n) => sum + n, 0) / counts.lead.length;
  assert.ok(avg >= 45 && avg <= 75, `header lead: ${avg.toFixed(1)} counted CPL (${counts.lead.join(', ')}) is outside 45-75`);
});

/* A theme may tune the reading cap. Only opted-in blocks narrow; page content
   still fills its slot. */
test('geometry: a theme can tune an opted-in reading cap', async () => {
  await setViewport(1440, 900);
  await goto('/');
  await waitForStyles();
  await paintConfig({ measure: { reading: '30ch' } });
  const cap = await evaluate<{ max: string; w: number; parent: number; header: number; band: number }>(`(() => {
    const lead = document.querySelector('#close [data-type-part="lead"][data-measure="reading"]');
    const header = document.querySelector('#close .page-header__content');
    const band = document.querySelector('#close');
    const box = (el) => el.getBoundingClientRect();
    return {
      max: getComputedStyle(lead).maxInlineSize,
      w: box(lead).width,
      parent: box(header).width,
      header: box(header).width,
      band: box(band).width,
    };
  })()`);
  assert.notEqual(cap.max, 'none', 'the tuned cap resolves on the opted-in lead');
  assert.ok(cap.w < cap.parent - 1, `lead ${cap.w.toFixed(1)} stays narrower than its ${cap.parent.toFixed(1)} slot`);
  assert.ok(Math.abs(cap.header - cap.band) <= 1, 'the header still fills the band under a reading cap');
  await goto('/runtime/');
  await waitForStyles();
  await paintConfig({ measure: { reading: '30ch' } });
  const page = await evaluate<{ max: string; w: number; parent: number }>(`(() => {
    const prose = document.querySelector('.page-section__body [data-component="Prose"]');
    const box = (el) => el.getBoundingClientRect();
    return { max: getComputedStyle(prose).maxInlineSize, w: box(prose).width, parent: box(prose.parentElement).width };
  })()`);
  assert.equal(page.max, 'none', 'page content ignores a theme reading cap without an opt-in');
  assert.ok(Math.abs(page.w - page.parent) <= 1, `page prose ${page.w.toFixed(1)} still fills its ${page.parent.toFixed(1)} slot`);
});



/* Both halves of the band law can fail: the probe sees a band object narrowed
   by a literal span, so a future stylesheet regression cannot pass silently. */
test('geometry: a narrowed band object fails the band law', async () => {
  await setViewport(1440, 900);
  await goto('/surface/architecture/');
  await waitForStyles();
  const before = await evaluate<GeometryProbe>(READ_GEOMETRY);
  await evaluate(`document.querySelector('.page-section__body > *:not([data-measure]):not(.layout-grid)')?.style.setProperty('grid-column', 'span 7')`);
  const after = await evaluate<GeometryProbe>(READ_GEOMETRY);
  assert.ok(before.band && after.band && before.section && after.section);
  assert.ok(Math.abs(before.band.l - before.section.l) <= 1, 'the untouched band fills the section');
  assert.ok(after.band.w < before.band.w - 1, 'the canary narrows the band');
  assert.ok(after.band.w < after.section.w - 1, 'the band law can see the narrowed band');
});



test('geometry: a tile group fills the section band', async () => {
  const failures: string[] = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  for (const [width, height] of [[1440, 900], [900, 900], [375, 812]] as const) {
    await setViewport(width, height);
    for (const pathName of GRID_GEOMETRY) {
      await goto(pathName);
      await waitForStyles();
      const pairs = await evaluate<{ id: string; section: { l: number; r: number }; grid: { l: number; r: number } }[]>(`(() => {
        const read = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right }; };
        return [...document.querySelectorAll('.page-section__body > .layout-grid')].map((grid) => ({
          id: grid.id,
          section: read(grid.closest('.page-section')),
          grid: read(grid),
        }));
      })()`);
      if (pairs.length === 0) failures.push(`${pathName} ${width}: no tile group`);
      for (const pair of pairs) {
        if (!near(pair.section.l, pair.grid.l) || !near(pair.section.r, pair.grid.r)) {
          failures.push(`${pathName} ${width}: ${pair.id || 'grid'} leaves the band (${pair.grid.l}-${pair.grid.r} vs ${pair.section.l}-${pair.section.r})`);
        }
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n'));
});




/* The brand must resolve the semantic roles inside its own column count. The
   shell keeps two slots on one row, the internal grids match the brand count,
   and the brand creates no implicit tracks or horizontal overflow. */
test('geometry: the default theme resolves its roles within the grid', async () => {
  const failures: string[] = [];
  await setViewport(1440, 900);
  await goto('/surface/architecture/');
  const probe = await evaluate<{
    cols: number; tracks: number; overflow: number; aside: { x: number; y: number; w: number };
    main: { x: number; y: number; w: number }; section: number; child: number; spans: Record<string, string>;
  }>(`(() => {
    const root = getComputedStyle(document.documentElement);
    const frame = document.querySelector('.document-frame');
    const aside = document.querySelector('.document-frame__aside').getBoundingClientRect();
    const main = document.querySelector('.document-frame__main').getBoundingClientRect();
    const section = document.querySelector('.page-section').getBoundingClientRect();
    const child = document.querySelector('.page-section__body > *').getBoundingClientRect();
    return {
      cols: Number(root.getPropertyValue('--grid-columns')),
      tracks: getComputedStyle(frame).gridTemplateColumns.split(' ').length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      aside: { x: aside.x, y: aside.y, w: aside.width },
      main: { x: main.x, y: main.y, w: main.width },
      section: section.width,
      child: child.width,
      spans: {
        aside: root.getPropertyValue('--layout-span-document-aside').trim(),
        main: root.getPropertyValue('--layout-span-document-main').trim(),
      },
    };
  })()`);
  if (probe.tracks !== probe.cols) failures.push(`implicit tracks ${probe.tracks} for ${probe.cols} columns`);
  if (probe.overflow > 1) failures.push(`horizontal overflow ${probe.overflow}px`);
  if (Math.abs(probe.aside.y - probe.main.y) > 1) failures.push(`aside/main wrapped (${probe.aside.y} vs ${probe.main.y})`);
  if (probe.main.x <= probe.aside.x) failures.push('aside/main ordered wrong');
  if (probe.child <= 0 || probe.child > probe.section + 1) failures.push(`measure ${probe.child} outside section ${probe.section}`);
  for (const [role, span] of Object.entries(probe.spans)) {
    const n = Number(span);
    if (!Number.isInteger(n) || n < 1 || n > probe.cols) failures.push(`${role} span ${span} for ${probe.cols} columns`);
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});

/* The frame's seam is 1024: at that width the shell stacks. A sticky aside
   would leave its stacked row and paint over the main while the page scrolls. */
test('geometry: a stacked frame keeps the aside out of the content', async () => {
  await setViewport(1024, 900);
  await goto('/surface/architecture/');
  await evaluate('document.querySelector(\'.document-frame__main\')?.scrollIntoView({ block: \'start\' })');
  await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
  const probe = await evaluate<{ scroll: number; overlap: number }>(`(() => {
    const aside = document.querySelector('.document-frame__aside')?.getBoundingClientRect();
    const main = document.querySelector('.document-frame__main')?.getBoundingClientRect();
    if (!aside || !main) return { scroll: window.scrollY, overlap: -1 };
    const w = Math.min(aside.right, main.right) - Math.max(aside.left, main.left);
    const h = Math.min(aside.bottom, main.bottom) - Math.max(aside.top, main.top);
    return { scroll: window.scrollY, overlap: w > 0 && h > 0 ? w * h : 0 };
  })()`);
  assert.ok(probe.scroll > 0, 'the page scrolls to the main');
  assert.notEqual(probe.overlap, -1, 'the frame paints the aside and the main');
  assert.equal(probe.overlap, 0, `the stacked aside covers ${probe.overlap}px² of the main`);
});



/* The rhythm law reads the two spacing models the layout contract declares.
   Gap layouts own inter-item space with gap and their items carry no block
   margin. Collapse layouts own block rhythm; adjacent margins collapse and
   `flow-root` keeps the first and last margins inside. Roles resolve inside
   each container, so a scoped brand or density change moves the expectation. */
test('rhythm: model, clearance, boundary, and the model seam', async () => {
  const failures: string[] = [];
  for (const [width, height] of BOUNDARY_VIEWPORTS) {
    await setViewport(width, height);
    for (const pathName of STRICT_GEOMETRY) {
      await goto(pathName);
      await waitForStyles();
      const spacing = await evaluate<SpacingProbe>(SPACING_PROBE);
      failures.push(...spacingModelFailures(spacing, `${pathName} ${width}`));
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
});



test('leading: shell trail meets page content at a stack step', async () => {
  const failures = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  /* Every route here sits below a root: a root document hides its lone crumb. */
  const LEADING_ROUTES = ['/surface/customization/', '/surface/architecture/', '/design-system/components/blocks/'];
  for (const [width, height] of [[1440, 900], [1024, 900], [375, 812]] as const) {
    await setViewport(width, height);
    for (const pathName of LEADING_ROUTES) {
      await goto(pathName);
      await waitForStyles();
      const leading = await evaluate<{
        trailGap: number; seam: number; mainGap: number | null; flowGap: number | null;
        trail: { top: number; bottom: number; height: number } | null;
        link: { top: number; bottom: number; height: number } | null;
        ink: { top: number; bottom: number } | null;
        flowTop: number | null; firstTop: number | null;
      }>(READ_LEADING);
      const at = `${pathName} ${width}`;
      if (!leading.trail) {
        failures.push(`${at}: trail missing`);
        continue;
      }
      if (leading.mainGap === null || !near(leading.mainGap, leading.trailGap)) {
        failures.push(`${at}: main row gap ${leading.mainGap} is not the trail relationship ${leading.trailGap}`);
      }
      if (leading.flowGap === null || !near(leading.flowGap, leading.seam)) {
        failures.push(`${at}: flow row gap ${leading.flowGap} is not the seam ${leading.seam}`);
      }
      if (leading.mainGap === null || leading.flowTop === null || !near(leading.flowTop - leading.trail.bottom, leading.mainGap)) {
        failures.push(`${at}: trail-to-flow gap ${leading.flowTop === null ? 'missing' : (leading.flowTop - leading.trail.bottom).toFixed(1)} is not ${leading.mainGap}`);
      }
      if (leading.ink === null || leading.firstTop === null || leading.mainGap === null) {
        failures.push(`${at}: trail ink or first band is missing`);
      } else {
        const inkGap = leading.firstTop - leading.ink.bottom;
        if (Math.abs(inkGap - leading.mainGap) > 2) {
          failures.push(`${at}: trail ink gap ${inkGap.toFixed(1)} drifts from ${leading.mainGap.toFixed(1)}`);
        }
      }
      if (!leading.link || leading.link.height < 44) {
        failures.push(`${at}: trail target ${leading.link?.height ?? 0} is under 44`);
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
  await setViewport(1440, 900);
});



test('header: inner parts sit one gap apart with no title margin', async () => {
  const failures = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  const HEADER_ROUTES = ['/diagrams/', '/surface/', '/design-system/components/blocks/'];
  for (const [width, height] of [[1440, 900], [375, 812]] as const) {
    await setViewport(width, height);
    for (const pathName of HEADER_ROUTES) {
      await goto(pathName);
      await waitForStyles();
      const probe = await evaluate<{
        headerGap: number;
        items: Array<{
          title: string; marginTop: number; marginBottom: number;
          eyebrowGap: number | null; leadGap: number | null;
        }>;
      }>(READ_HEADER_GAPS);
      const at = `${pathName} ${width}`;
      if (!probe.items.length) {
        failures.push(`${at}: no Header found`);
        continue;
      }
      for (const item of probe.items) {
        if (!near(item.marginTop, 0) || !near(item.marginBottom, 0)) {
          failures.push(`${at}: "${item.title}" title margin ${item.marginTop}/${item.marginBottom} is not zero`);
        }
        if (item.eyebrowGap !== null && !near(item.eyebrowGap, probe.headerGap)) {
          failures.push(`${at}: "${item.title}" eyebrow gap ${item.eyebrowGap.toFixed(1)} is not ${probe.headerGap}`);
        }
        if (item.leadGap !== null && !near(item.leadGap, probe.headerGap)) {
          failures.push(`${at}: "${item.title}" lead gap ${item.leadGap.toFixed(1)} is not ${probe.headerGap}`);
        }
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
  await setViewport(1440, 900);
});



/* A band line owns one seam. The air above it is the frame's row gap and the
   air below it is the band's leading inset; both read one step, so the line is
   centred. `composition.seam`. The close and pager seams exist only on a docs
   route, so the set carries one. */
test('seam: one token, equal air on both sides', async () => {
  const failures = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  for (const [width, height] of BOUNDARY_VIEWPORTS) {
    await setViewport(width, height);
    for (const pathName of SEAM_ROUTES) {
      await goto(pathName);
      await waitForStyles();
      const spacing = await evaluate<SpacingProbe>(SPACING_PROBE);
      const at = `${pathName} ${width}`;
      for (const container of spacing.containers) {
        if (container.layout !== 'PageFrame' && container.layout !== 'DocumentFrame') continue;
        for (let index = 1; index < container.children.length; index += 1) {
          const line = container.children[index];
          if (line.borderTop <= 0) continue;
          const above = line.top - container.children[index - 1].bottom;
          if (!near(above, line.paddingTop)) {
            failures.push(`${at}: ${line.cls} line has ${above.toFixed(1)}px above and ${line.paddingTop}px below`);
          }
          if (!near(line.paddingTop, container.roles.seam)) {
            failures.push(`${at}: ${line.cls} seam ${line.paddingTop}px is not the seam step ${container.roles.seam}px`);
          }
          if (!near(line.paddingBottom, 0)) {
            failures.push(`${at}: ${line.cls} adds ${line.paddingBottom}px of trailing air behind the line`);
          }
        }
      }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 30).join('\n'));
});



/* The pager is a flow child without a page-band class. The frame must place it
   across the flow grid; one-column placement narrows its own container and
   stacks the two doors. */
test('pager: occupies the flow band and pairs doors on wide screens', async () => {
  const route = '/process/execution/';
  const failures: string[] = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
  const read = `(() => {
    const box = (el) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, r: b.right, t: b.top, w: b.width, h: b.height };
    };
    const flow = document.querySelector('.document-frame__flow');
    const pager = document.querySelector('nav[data-component="Pager"]');
    const doors = [...(pager?.querySelectorAll('[data-direction]') ?? [])].map(box);
    return { flow: flow ? box(flow) : null, pager: pager ? box(pager) : null, doors };
  })()`;

  for (const [width, height, paired] of [[1440, 900, true], [768, 900, true], [375, 812, false]] as const) {
    await setViewport(width, height);
    await goto(route);
    await waitForStyles();
    const probe = await evaluate<{ flow: { l: number; r: number; w: number } | null; pager: { l: number; r: number; w: number } | null; doors: { l: number; r: number; t: number; w: number; h: number }[] }>(read);
    const at = `${route} ${width}`;
    if (!probe.flow || !probe.pager) {
      failures.push(`${at}: pager or flow missing`);
      continue;
    }
    if (!near(probe.pager.l, probe.flow.l) || !near(probe.pager.r, probe.flow.r)) {
      failures.push(`${at}: pager leaves the flow band (${probe.pager.l}-${probe.pager.r} vs ${probe.flow.l}-${probe.flow.r})`);
    }
    if (probe.doors.length !== 2) {
      failures.push(`${at}: expected two doors, got ${probe.doors.length}`);
      continue;
    }
    const [prev, next] = probe.doors;
    if (paired) {
      if (!near(prev.t, next.t)) failures.push(`${at}: doors do not pair on one row`);
      if (prev.w < 1 || next.w < 1) failures.push(`${at}: a door has no width`);
    } else {
      if (next.t <= prev.t) failures.push(`${at}: doors do not stack on a narrow screen`);
      if (!near(prev.l, next.l) || !near(prev.r, next.r)) failures.push(`${at}: stacked doors do not share the band edge`);
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 20).join('\n'));
});



/* An empty slot array is a page with no actions. The support box used to spend
   one measure gap on a zero-height node; `Children.count` keeps it out. */
test('page header: a support box holds a node', async () => {
  const failures = [];
  await setViewport(1440, 900);
  for (const pathName of SEAM_ROUTES) {
    await goto(pathName);
    await waitForStyles();
    const empty = await evaluate<number>(
      `[...document.querySelectorAll('.page-header__support')].filter((el) => el.textContent.trim() === '' && el.childElementCount === 0).length`,
    );
    if (empty > 0) failures.push(`${pathName}: ${empty} empty support boxes`);
  }
  assert.equal(failures.length, 0, failures.join('\n'));
});
