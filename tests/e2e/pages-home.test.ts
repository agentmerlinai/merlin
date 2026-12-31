/* Page contracts: home group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { activePage, baseUrl, errors, evaluate, navigate, registerPagesHarness, setViewport, waitFor } from '../support/pages-harness.ts';

registerPagesHarness();

/* Island SVG ids are data-derived, never generated per render: a generated id
   differs between the whole-page server tree and the island client root, and
   React cannot flag a duplicate id collision between roots. Every url(#id)
   or aria-describedby reference must resolve to exactly one element. */
test('hydration ids: home and runtime carry no duplicate or unresolved svg references', async () => {
  for (const pathName of ['/', '/runtime/']) {
    await navigate(pathName);
    await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
    const probe = await evaluate<{ duplicates: string[]; unresolved: string[]; refs: number }>(`(() => {
      const ids = [...document.querySelectorAll('[id]')].map((node) => node.id).filter(Boolean);
      const counts = new Map();
      for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
      const refs = new Set();
      const urlOf = (value) => { const m = /^url\\(#(.+)\\)$/.exec(value ?? ''); return m ? m[1] : null; };
      for (const node of document.querySelectorAll('[marker-end], [marker-start], [fill]')) {
        for (const attr of ['marker-end', 'marker-start', 'fill']) {
          const ref = urlOf(node.getAttribute(attr));
          if (ref) refs.add(ref);
        }
      }
      for (const node of document.querySelectorAll('[aria-describedby]')) {
        for (const ref of (node.getAttribute('aria-describedby') ?? '').split(/\\s+/)) if (ref) refs.add(ref);
      }
      return {
        duplicates: [...counts].filter(([, c]) => c > 1).map(([id]) => id),
        unresolved: [...refs].filter((ref) => counts.get(ref) !== 1),
        refs: refs.size,
      };
    })()`);
    assert.ok(probe.refs > 0, `${pathName}: probe found no svg references`);
    assert.deepEqual(probe.duplicates, [], `${pathName}: duplicate element ids`);
    assert.deepEqual(probe.unresolved, [], `${pathName}: unresolved svg references`);
    assert.deepEqual(errors, [], `${pathName}: hydration must be error-free`);
  }
});

/* First paint is a user-facing frame: the mark must already be its intended
   size. An unstyled paint draws the attribute-less SVG at 100% of its box. */
test('routes: the brand mark is never painted oversized', async () => {
  for (const pathName of ['/', '/surface/', '/design-system/', '/design-system/components/', '/design-system/reference/']) {
    const target = activePage();
    const init = await target.addInitScript({
      content: `window.__markWidths = [];
        (function sample() {
          const mark = document.querySelector('.brand .brand-mark');
          if (mark) window.__markWidths.push(Math.round(mark.getBoundingClientRect().width));
          if (window.__markWidths.length < 90) requestAnimationFrame(sample);
        })();`,
    });
    await target.goto(baseUrl + pathName, { waitUntil: 'load' });
    await waitFor(() => evaluate('(window.__markWidths || []).length >= 60'), 5000, 'first-paint samples');
    await init.dispose();
    const widths = await evaluate<number[]>('window.__markWidths');
    assert.ok(widths.length >= 60, `${pathName}: sampled ${widths.length} frames`);
    const widest = Math.max(...widths);
    assert.ok(widest <= 40, `${pathName}: brand mark painted ${widest}px wide; styles must precede first paint`);
  }
});

/* The footer is the one colophon row: brand anchor, project exits, authorship.
   Every exit meets the touch floor at phone and desktop. */
test('footer: one colophon row with touch-floor exits', async () => {
  const failures: string[] = [];
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await setViewport(width, height);
    await navigate('/');
    const probe = await evaluate<{
      links: { label: string; w: number; h: number }[];
      navs: number;
      overflow: boolean;
    }>(`(() => {
      const footer = document.querySelector('footer.site-footer');
      const links = [...(footer?.querySelectorAll('nav[aria-label="Footer"] a') ?? [])].map((node) => {
        const box = node.getBoundingClientRect();
        return { label: node.textContent?.trim() ?? '', w: Math.round(box.width), h: Math.round(box.height) };
      });
      return {
        links,
        navs: footer?.querySelectorAll('nav').length ?? 0,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    })()`);
    const at = `${width}x${height}`;
    if (probe.navs !== 1) failures.push(`${at}: footer renders ${probe.navs} nav landmarks`);
    if (probe.links.length !== 3) failures.push(`${at}: footer renders ${probe.links.length} exits`);
    for (const link of probe.links) {
      if (link.w < 44 || link.h < 44) failures.push(`${at}: ${link.label} target ${link.w}x${link.h} under 44px`);
    }
    if (probe.overflow) failures.push(`${at}: footer overflows the viewport`);
  }
  assert.equal(failures.length, 0, failures.join('\n'));
});

/* The product state lives in the fixed shell header on every route. The
   badge is a note, not a control, and the header stays one row at all widths. */
test('routes: development status badge stays in the header', async () => {
  for (const [width, height] of [[320, 700], [375, 812], [390, 844], [481, 900], [768, 1024], [1440, 900]] as const) {
    await setViewport(width, height);
    for (const pathName of ['/', '/surface/', '/design-system/', '/runtime/']) {
      await navigate(pathName);
      const read = () => evaluate<{
        name: string; visible: boolean; inHeader: boolean; interactive: boolean;
        headerHeight: number; navH: number; rows: number; floating: boolean; overflow: boolean;
        iconHref: string; labelVisible: boolean; overlaps: boolean;
      }>(`(() => {
        const badge = document.querySelector('.nav [role="note"]');
        const rect = badge?.getBoundingClientRect();
        const head = document.querySelector('header.nav')?.getBoundingClientRect();
        const inner = document.querySelector('.nav-inner');
        const label = badge?.querySelector('.nav-status__label');
        const brand = document.querySelector('.nav .brand')?.getBoundingClientRect();
        const docs = document.querySelector('.nav-links a')?.getBoundingClientRect();
        const overlap = (a, b) => !!a && !!b && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
        return {
          name: badge?.getAttribute('aria-label') ?? '',
          visible: !!rect && rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= (head?.bottom ?? 0),
          inHeader: !!badge?.closest('header.nav'),
          interactive: !!badge?.closest('button, a'),
          headerHeight: Math.round(inner?.getBoundingClientRect().height ?? 0),
          navH: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')),
          rows: document.querySelectorAll('header.nav').length,
          floating: !!document.querySelector('[data-role="floating"]'),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          iconHref: badge?.querySelector('svg use')?.getAttribute('href') ?? '',
          labelVisible: !!label && getComputedStyle(label).display !== 'none' && label.getBoundingClientRect().width > 0,
          overlaps: overlap(rect, brand) || overlap(rect, docs),
        };
      })()`);
      const at = `${width}x${height} ${pathName}`;
      const top = await read();
      assert.match(top.name, /in development/i, `${at}: status names development`);
      assert.match(top.name, /Not open for testing/, `${at}: status names testing lock`);
      assert.equal(top.visible, true, `${at}: status shows in the header`);
      assert.equal(top.inHeader, true, `${at}: status lives in the header`);
      assert.equal(top.interactive, false, `${at}: status is not a control`);
      assert.match(top.iconHref, /wrench/, `${at}: status shows its wrench glyph`);
      assert.equal(top.labelVisible, true, `${at}: status label stays visible at every width`);
      assert.equal(top.overlaps, false, `${at}: status never overlaps the brand or nav`);
      assert.equal(top.rows, 1, `${at}: header stays one chrome row`);
      assert.equal(top.headerHeight, top.navH, `${at}: header keeps the nav height`);
      assert.equal(top.floating, false, `${at}: no floating status layer`);
      assert.equal(top.overflow, false, `${at}: header does not overflow the viewport`);
      await evaluate('window.scrollTo(0, document.documentElement.scrollHeight)');
      const bottom = await read();
      assert.equal(bottom.visible, true, `${at}: status persists at the footer`);
    }
  }
});

/* The phone header displaces secondary controls into one compact anchored
   panel. The same markup serves desktop inline, so no search or theme island
   is cloned. */
test('nav: the mobile menu is one compact anchored panel', async () => {
  for (const [width, height] of [[320, 700], [375, 812], [390, 844], [720, 900], [720, 400]] as const) {
    await setViewport(width, height);
    await navigate('/design-system/');
    const closed = await evaluate<{
      trigger: number; label: string | null; expanded: string | null; open: boolean; hidden: boolean;
      secondary: boolean[]; overflow: boolean; badgeLabel: boolean;
    }>(`(() => {
      const trigger = document.querySelector('.nav-menu-toggle');
      const panel = document.querySelector('.nav-primary');
      const secondary = ['.nav-links a', '.docs-search', '.theme-choice button']
        .map((selector) => (document.querySelector(selector)?.getClientRects().length ?? 0) > 0);
      return {
        trigger: trigger?.getBoundingClientRect().height ?? 0,
        label: trigger?.getAttribute('aria-label') ?? null,
        expanded: trigger?.getAttribute('aria-expanded') ?? null,
        open: panel?.matches(':popover-open') ?? false,
        hidden: panel?.getClientRects().length === 0,
        secondary,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        badgeLabel: (document.querySelector('.nav-status__label')?.getBoundingClientRect().width ?? 0) > 0,
      };
    })()`);
    const at = `${width}x${height}`;
    assert.ok(closed.trigger >= 44, `${at}: menu trigger is a touch target (${closed.trigger})`);
    assert.equal(closed.label, 'Menu', `${at}: trigger names the menu`);
    assert.equal(closed.expanded, 'false', `${at}: trigger starts collapsed`);
    assert.equal(closed.open, false, `${at}: menu starts closed`);
    assert.equal(closed.hidden, true, `${at}: closed menu paints nothing`);
    assert.deepEqual(closed.secondary, [false, false, false], `${at}: secondary controls wait in the menu`);
    assert.equal(closed.overflow, false, `${at}: closed header fits the viewport`);
    assert.equal(closed.badgeLabel, true, `${at}: status label is visible on mobile`);

    await evaluate('document.querySelector(".nav-menu-toggle").click()');
    await waitFor(
      () => evaluate('document.querySelector(".nav-primary")?.matches(":popover-open") === true'),
      3000, `${at}: menu opens`,
    );
    await waitFor(
      () => evaluate('document.querySelector(".nav-menu-toggle")?.getAttribute("aria-expanded") === "true"'),
      3000, `${at}: expanded state`,
    );
    const opened = await evaluate<{
      panel: { top: number; bottom: number; left: number; right: number; width: number; height: number };
      headerBottom: number; viewportWidth: number; viewportHeight: number;
      rows: Array<{ label: string; h: number; left: number }>;
      groupGap: number;
      triggerLabel: string | null;
      focusInside: boolean; role: string | null; modal: string | null;
      duplicateHead: number; panelBrands: number; closeAffordances: number; closeIsTrigger: boolean;
      theme: {
        labels: string[]; heights: number[]; pressed: string[]; pref: string | null;
        cycleShown: boolean; inPanel: boolean;
      };
    }>(`(() => {
      const panel = document.querySelector('.nav-primary');
      const box = panel.getBoundingClientRect();
      const headerBox = document.querySelector('header.nav').getBoundingClientRect();
      const row = (selector, label) => {
        const el = document.querySelector(selector);
        if (!el || !el.getClientRects().length) return { label, h: 0, left: 0 };
        const rect = el.getBoundingClientRect();
        return { label, h: Math.round(rect.height), left: Math.round(rect.left) };
      };
      const links = document.querySelector('.nav-links').getBoundingClientRect();
      const actions = document.querySelector('.nav-actions').getBoundingClientRect();
      const closes = [...document.querySelectorAll('[aria-label="Close menu"]')]
        .filter((el) => el.getClientRects().length > 0);
      const trigger = document.querySelector('.nav-menu-toggle');
      return {
        panel: {
          top: box.top, bottom: box.bottom, left: box.left, right: box.right,
          width: Math.round(box.width), height: Math.round(box.height),
        },
        headerBottom: headerBox.bottom,
        viewportWidth: innerWidth,
        viewportHeight: innerHeight,
        rows: [
          row('.nav-links a:not(.nav-github)', 'Docs'),
          row('.nav-github', 'GitHub'),
          row('.nav-search [data-component="SearchTrigger"]', 'Search'),
          row('.nav-theme', 'Theme'),
        ],
        groupGap: actions.top - links.bottom,
        triggerLabel: trigger?.getAttribute('aria-label') ?? null,
        focusInside: panel.contains(document.activeElement),
        role: panel.getAttribute('role'),
        modal: panel.getAttribute('aria-modal'),
        duplicateHead: document.querySelectorAll('.nav-sheet-head, .nav-panel-close').length,
        panelBrands: panel.querySelectorAll('.brand').length,
        closeAffordances: closes.length,
        closeIsTrigger: closes.length === 1 && closes[0] === trigger,
        theme: (() => {
          const options = [...document.querySelectorAll('.theme-choice__option')];
          return {
            labels: options.map((el) => (el.textContent ?? '').trim()),
            heights: options.map((el) => Math.round(el.getBoundingClientRect().height)),
            pressed: options.filter((el) => el.getAttribute('aria-pressed') === 'true')
              .map((el) => el.getAttribute('data-theme-option') ?? ''),
            pref: document.documentElement.dataset.themePref ?? null,
            cycleShown: (document.querySelector('#themeToggle')?.getClientRects().length ?? 0) > 0,
            inPanel: options.length > 0 && options.every((el) => panel.contains(el)),
          };
        })(),
      };
    })()`);
    assert.ok(opened.panel.top > opened.headerBottom, `${at}: panel anchors below the header edge`);
    assert.ok(opened.panel.left > 0 && opened.panel.right <= opened.viewportWidth - 8,
      `${at}: panel keeps a side gutter`);
    assert.ok(opened.panel.bottom < opened.viewportHeight,
      `${at}: panel stays inside the viewport without filling it`);
    assert.ok(opened.panel.height < opened.viewportHeight * 0.75,
      `${at}: panel stays compact (${opened.panel.height}px)`);
    assert.ok(opened.panel.width < opened.viewportWidth,
      `${at}: panel does not span the viewport width`);
    assert.deepEqual(opened.rows.map((entry) => entry.label), ['Docs', 'GitHub', 'Search', 'Theme']);
    for (const entry of opened.rows) {
      assert.ok(entry.h >= 44, `${at}: ${entry.label} row is a touch target (${entry.h})`);
    }
    const rowLefts = opened.rows.map((entry) => entry.left);
    assert.ok(Math.max(...rowLefts) - Math.min(...rowLefts) <= 1,
      `${at}: rows share one inline alignment (${rowLefts.join(', ')})`);
    assert.ok(Math.abs(opened.groupGap) <= 1,
      `${at}: links and utilities form one flow without a dead gap (${opened.groupGap}px)`);
    assert.equal(opened.triggerLabel, 'Close menu', `${at}: trigger flips to close`);
    assert.equal(opened.focusInside, true, `${at}: focus enters the menu`);
    assert.equal(opened.role, 'dialog', `${at}: open menu names itself as a dialog`);
    assert.equal(opened.modal, 'true', `${at}: open menu is modal`);
    assert.equal(opened.duplicateHead, 0, `${at}: panel paints no duplicate sheet head`);
    assert.equal(opened.panelBrands, 0, `${at}: panel does not repeat the brand`);
    assert.equal(opened.closeAffordances, 1, `${at}: only one close affordance shows`);
    assert.equal(opened.closeIsTrigger, true, `${at}: the header trigger is the close affordance`);
    assert.deepEqual(opened.theme.labels, ['System', 'Light', 'Dark'], `${at}: theme names all three modes`);
    for (const height of opened.theme.heights) {
      assert.ok(height >= 44, `${at}: each theme option is a touch target (${height})`);
    }
    assert.deepEqual(opened.theme.pressed, [opened.theme.pref], `${at}: the current theme is selected once`);
    assert.equal(opened.theme.cycleShown, false, `${at}: the desktop cycle retires in the panel`);
    assert.equal(opened.theme.inPanel, true, `${at}: the theme options live inside the panel`);
    const toolReachable = await evaluate<boolean>(`(() => {
      const panel = document.querySelector('.nav-primary');
      const tools = document.querySelector('.nav-actions');
      tools.scrollIntoView({ block: 'end' });
      const box = tools.getBoundingClientRect();
      const panelBox = panel.getBoundingClientRect();
      return box.top >= panelBox.top - 1 && box.bottom <= panelBox.bottom + 1;
    })()`);
    assert.equal(toolReachable, true, `${at}: tools stay reachable on a short viewport`);

    await activePage().keyboard.press('Escape');
    await waitFor(
      () => evaluate('!document.querySelector(".nav-primary")?.matches(":popover-open")'),
      3000, `${at}: Escape closes the menu`,
    );
    await waitFor(
      () => evaluate('document.activeElement === document.querySelector(".nav-menu-toggle")'),
      3000, `${at}: focus returns to the trigger`,
    );
    const afterEscape = await evaluate<{ expanded: string | null; label: string | null }>(`({
      expanded: document.querySelector('.nav-menu-toggle')?.getAttribute('aria-expanded') ?? null,
      label: document.querySelector('.nav-menu-toggle')?.getAttribute('aria-label') ?? null,
    })`);
    assert.equal(afterEscape.expanded, 'false', `${at}: trigger clears expanded state`);
    assert.equal(afterEscape.label, 'Menu', `${at}: trigger returns to its menu name`);

    await evaluate('document.querySelector(".nav-menu-toggle").click()');
    await waitFor(() => evaluate('document.querySelector(".nav-primary")?.matches(":popover-open") === true'), 3000, `${at}: menu reopens`);
    await evaluate('document.querySelector(".nav-menu-toggle").click()');
    await waitFor(() => evaluate('!document.querySelector(".nav-primary")?.matches(":popover-open")'), 3000, `${at}: trigger closes the menu`);
    await waitFor(
      () => evaluate('document.activeElement === document.querySelector(".nav-menu-toggle")'),
      3000, `${at}: focus remains on the trigger`,
    );
  }
  assert.deepEqual(errors, []);
});

test('nav: mobile menu theme stays open and search hands off cleanly', async () => {
  await setViewport(390, 844);
  await navigate('/design-system/');
  const openMenu = async (): Promise<void> => {
    await evaluate('document.querySelector(".nav-menu-toggle").click()');
    await waitFor(
      () => evaluate('document.querySelector(".nav-menu-toggle")?.getAttribute("aria-expanded") === "true"'),
      3000, 'menu opens',
    );
  };

  await openMenu();
  const chooseTheme = async (mode: string): Promise<void> => {
    await evaluate(`document.querySelector('.theme-choice__option[data-theme-option="${mode}"]').click()`);
    await waitFor(async () => {
      const state = await evaluate<{ pref: string | null; pressed: string[]; open: boolean }>(`({
        pref: document.documentElement.dataset.themePref ?? null,
        pressed: [...document.querySelectorAll('.theme-choice__option[aria-pressed="true"]')]
          .map((el) => el.getAttribute('data-theme-option')),
        open: document.querySelector('.nav-primary')?.matches(':popover-open') === true,
      })`);
      return state.pref === mode && state.pressed.length === 1 && state.pressed[0] === mode;
    }, 3000, `${mode} is selected`);
    const state = await evaluate<boolean>('document.querySelector(".nav-primary")?.matches(":popover-open") === true');
    assert.equal(state, true, `selecting ${mode} leaves the menu open`);
  };
  await chooseTheme('light');
  await chooseTheme('dark');
  await chooseTheme('auto');

  await evaluate('document.querySelector(".docs-search").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog")?.open === true'), 3000, 'search dialog opens');
  await waitFor(() => evaluate('!document.querySelector(".nav-primary")?.matches(":popover-open")'), 3000, 'search closes the menu');
  await evaluate('document.querySelector(".docs-search-close").click()');
  await waitFor(() => evaluate('!document.querySelector(".docs-search-dialog")?.open'), 3000, 'search dialog closes');
  await waitFor(
    () => evaluate('document.activeElement === document.querySelector(".nav-menu-toggle")'),
    3000, 'focus returns to menu trigger',
  );

  await openMenu();
  await evaluate(`(() => {
    document.addEventListener('click', (event) => event.preventDefault(), { once: true, capture: true });
    document.querySelector('.nav-links a').click();
  })()`);
  await waitFor(() => evaluate('!document.querySelector(".nav-primary")?.matches(":popover-open")'), 3000, 'link closes the menu');
  assert.deepEqual(errors, []);
});



test('nav: desktop keeps the inline header and retires the menu trigger', async () => {
  for (const [width, height] of [[721, 900], [1440, 900]] as const) {
    await setViewport(width, height);
    await navigate('/design-system/');
    const desktop = await evaluate<{
      triggerHidden: boolean; shown: Record<string, boolean>; labels: boolean[]; overflow: boolean;
    }>(`(() => {
      const trigger = document.querySelector('.nav-menu-toggle');
      const shown = (selector) => {
        const el = document.querySelector(selector);
        if (!el || !el.getClientRects().length) return false;
        return getComputedStyle(el).display !== 'none';
      };
      return {
        triggerHidden: !trigger || trigger.getClientRects().length === 0,
        shown: {
          docs: shown('.nav-links a'),
          github: shown('.nav-github'),
          search: shown('.docs-search'),
          theme: shown('#themeToggle'),
          themeChoice: shown('.theme-choice'),
        },
        labels: [
          document.querySelector('.nav-github .nav-row-label')?.getClientRects().length ?? 0,
          document.querySelector('.nav-theme .nav-row-label')?.getClientRects().length ?? 0,
        ].map((length) => length > 0),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    })()`);
    const at = `${width}x${height}`;
    assert.equal(desktop.triggerHidden, true, `${at}: menu trigger retires on desktop`);
    assert.deepEqual(desktop.shown, { docs: true, github: true, search: true, theme: true, themeChoice: false },
      `${at}: inline controls stay visible`);
    assert.deepEqual(desktop.labels, [false, false], `${at}: desktop controls keep their compact labels`);
    assert.equal(desktop.overflow, false, `${at}: desktop header does not overflow`);
  }
  assert.deepEqual(errors, []);
});



/* The sealed-lockers fleet: every agent glyph holds the art-role floor
   (20px) at every width, the rogue brows never go subpixel, and no glyph
   leaves its cell. The floor is measured on the rendered glyph, so a
   wrapper-relative shrink cannot pass by construction. */
test('home: locker agents hold the art size floor at every width', async () => {
  for (const [width, height] of [[320, 700], [375, 812], [390, 844], [768, 1024], [1440, 900]] as const) {
    await setViewport(width, height);
    await navigate('/');
    await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
    await evaluate('document.querySelector(".lockers__cells")?.scrollIntoView({ block: "center" })');
    await waitFor(() => evaluate('document.querySelectorAll(".lockers__agent svg").length === 24'), 5000, 'locker agents');
    const probe = await evaluate<{ agents: number; minGlyph: number; brows: number; minBrow: number; escaped: number }>(`(() => {
      const boxes = [...document.querySelectorAll('.lockers__agent svg')].map((svg) => svg.getBoundingClientRect());
      const brows = [...document.querySelectorAll('.lockers__rogue-brow')].map((brow) => brow.getBoundingClientRect().height);
      const escaped = [...document.querySelectorAll('.lockers__sandbox')].filter((cell) => {
        const box = cell.getBoundingClientRect();
        const glyph = cell.querySelector('.lockers__agent svg')?.getBoundingClientRect();
        return !glyph || glyph.left < box.left || glyph.right > box.right || glyph.top < box.top || glyph.bottom > box.bottom;
      }).length;
      return {
        agents: boxes.length,
        minGlyph: Math.min(...boxes.map((box) => Math.min(box.width, box.height))),
        brows: brows.length,
        minBrow: Math.min(...brows),
        escaped,
      };
    })()`);
    const at = `${width}x${height}`;
    assert.equal(probe.agents, 24, `${at}: the fleet renders 24 agents`);
    assert.ok(probe.minGlyph >= 19.5, `${at}: smallest agent glyph is ${probe.minGlyph}px, under the 20px art floor`);
    assert.equal(probe.brows, 2, `${at}: the rogue wears two brows`);
    assert.ok(probe.minBrow >= 1.9, `${at}: thinnest brow is ${probe.minBrow}px, under the 2px floor`);
    assert.equal(probe.escaped, 0, `${at}: no agent glyph leaves its cell`);
  }
  assert.deepEqual(errors, []);
});

test('home: one named heading fits the phone viewport', async () => {
  await setViewport(390, 844);
  await navigate('/');
  const smoke = await evaluate<{ headings: string[]; width: number; viewport: number }>(`({
    headings: [...document.querySelectorAll('main h1')].map((node) => node.textContent?.trim() ?? ''),
    width: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  })`);
  assert.equal(smoke.headings.length, 1, 'the home has exactly one h1');
  assert.ok(smoke.headings[0], 'the home h1 is non-empty');
  assert.ok(smoke.width <= smoke.viewport + 1, 'the home has no horizontal overflow');
  assert.deepEqual(errors, []);
});
