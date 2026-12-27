/* Page contracts: home group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { activePage, baseUrl, errors, evaluate, navigate, registerPagesHarness, setViewport, waitFor } from '../support/pages-harness.ts';

registerPagesHarness();

/* Island SVG ids are data-derived, never generated per render: a generated id
   differs between the whole-page server tree and the island client root, and
   React cannot flag a duplicate id collision between roots. Every url(#id)
   or aria-describedby reference must resolve to exactly one element. */
test('hydration ids: home and batch carry no duplicate or unresolved svg references', async () => {
  for (const pathName of ['/', '/batch/']) {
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
    for (const pathName of ['/', '/surface/', '/design-system/', '/batch/']) {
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

/* The phone header displaces secondary controls into one anchored menu. The
   same markup serves desktop inline, so no search or theme island is cloned. */
test('nav: the mobile menu discloses docs, repo, search, and theme', async () => {
  for (const [width, height] of [[320, 700], [375, 812], [390, 844], [720, 900]] as const) {
    await setViewport(width, height);
    await navigate('/design-system/');
    const closed = await evaluate<{
      trigger: number; expanded: string | null; open: boolean; hidden: boolean;
      secondary: boolean[]; overflow: boolean; badgeLabel: boolean;
    }>(`(() => {
      const trigger = document.querySelector('.nav-menu-toggle');
      const panel = document.querySelector('.nav-primary');
      const secondary = ['.nav-links a', '.docs-search', '#themeToggle']
        .map((selector) => (document.querySelector(selector)?.getClientRects().length ?? 0) > 0);
      return {
        trigger: trigger?.getBoundingClientRect().height ?? 0,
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
      panel: { top: number; bottom: number; left: number; right: number };
      navBottom: number; viewportWidth: number; viewportHeight: number;
      rows: Array<{ label: string; h: number }>;
      close: number; focusInside: boolean; role: string | null; modal: string | null;
    }>(`(() => {
      const panel = document.querySelector('.nav-primary');
      const box = panel.getBoundingClientRect();
      const row = (selector, label) => {
        const el = document.querySelector(selector);
        if (!el || !el.getClientRects().length) return { label, h: 0 };
        return { label, h: Math.round(el.getBoundingClientRect().height) };
      };
      return {
        panel: { top: box.top, bottom: box.bottom, left: box.left, right: box.right },
        navBottom: document.querySelector('header.nav').getBoundingClientRect().bottom,
        viewportWidth: innerWidth,
        viewportHeight: innerHeight,
        rows: [
          row('.nav-links a', 'Docs'),
          row('.nav-github', 'GitHub'),
          row('.docs-search', 'Search'),
          row('#themeToggle', 'Theme'),
        ],
        close: document.querySelector('.nav-panel-close')?.getBoundingClientRect().height ?? 0,
        focusInside: panel.contains(document.activeElement),
        role: panel.getAttribute('role'),
        modal: panel.getAttribute('aria-modal'),
      };
    })()`);
    assert.ok(opened.panel.top >= opened.navBottom - 1, `${at}: menu drops below the chrome`);
    assert.ok(opened.panel.left >= -1 && opened.panel.right <= opened.viewportWidth + 1, `${at}: menu fits the width`);
    assert.ok(opened.panel.bottom <= opened.viewportHeight + 1, `${at}: menu fits the height`);
    assert.deepEqual(opened.rows.map((entry) => entry.label), ['Docs', 'GitHub', 'Search', 'Theme']);
    for (const entry of opened.rows) {
      assert.ok(entry.h >= 44, `${at}: ${entry.label} row is a touch target (${entry.h})`);
    }
    assert.ok(opened.close >= 44, `${at}: close is a touch target (${opened.close})`);
    assert.equal(opened.focusInside, true, `${at}: focus enters the menu`);
    assert.equal(opened.role, 'dialog', `${at}: open menu names itself as a dialog`);
    assert.equal(opened.modal, 'true', `${at}: open menu is modal`);

    await activePage().keyboard.press('Escape');
    await waitFor(
      () => evaluate('!document.querySelector(".nav-primary")?.matches(":popover-open")'),
      3000, `${at}: Escape closes the menu`,
    );
    await waitFor(
      () => evaluate('document.activeElement === document.querySelector(".nav-menu-toggle")'),
      3000, `${at}: focus returns to the trigger`,
    );
    const expandedAfter = await evaluate<string | null>('document.querySelector(".nav-menu-toggle")?.getAttribute("aria-expanded")');
    assert.equal(expandedAfter, 'false', `${at}: trigger clears expanded state`);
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
  const themeBefore = await evaluate<string>('document.documentElement.dataset.themePref');
  await evaluate('document.querySelector("#themeToggle").click()');
  await waitFor(() => evaluate('document.querySelector(".nav-menu-toggle")?.getAttribute("aria-expanded") === "true"'), 2000, 'theme keeps menu open');
  const themeAfter = await evaluate<string>('document.documentElement.dataset.themePref');
  assert.notEqual(themeAfter, themeBefore, 'the theme control changes the preference from the menu');
  const stillOpen = await evaluate<boolean>('document.querySelector(".nav-primary")?.matches(":popover-open") === true');
  assert.equal(stillOpen, true, 'the theme control leaves the menu open');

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
    assert.deepEqual(desktop.shown, { docs: true, github: true, search: true, theme: true }, `${at}: inline controls stay visible`);
    assert.deepEqual(desktop.labels, [false, false], `${at}: desktop controls keep their compact labels`);
    assert.equal(desktop.overflow, false, `${at}: desktop header does not overflow`);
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
