/* Page contracts: docs group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { TIER_COUNT, errors, evaluate, navigate, registerPagesHarness, setViewport, waitFor } from '../support/pages-harness.ts';
import type { BlocksProbe, DocRouteProbe, MenuClosedProbe, MenuOpenedProbe, SectionLocationProbe } from '../support/pages-harness.ts';

registerPagesHarness();



/* The page outline is a second, quieter location state under the route leaf.
   One heading is marked, scrolling never writes the URL, and the route leaf
   keeps its own `page` state. */
test('docs: the tree marks the heading at the reading line', async () => {
  await navigate('/design-system/reference/values/');
  const read = () => evaluate<SectionLocationProbe>(`({
    current: [...document.querySelectorAll('.docs-tree-sections a[aria-current="location"]')]
      .map((a) => a.getAttribute('href')),
    route: document.querySelector('.docs-tree a[aria-current="page"]')?.textContent ?? null,
    hash: location.hash
  })`);
  const scrollTo = async (id: string): Promise<void> => {
    const found = await evaluate<boolean>(`(() => {
      const target = document.getElementById(${JSON.stringify(id)});
      if (!target) return false;
      target.scrollIntoView({ block: 'start' });
      return true;
    })()`);
    assert.ok(found, `missing heading ${id}`);
    await waitFor(() => evaluate<boolean>(`(() => {
      const target = document.getElementById(${JSON.stringify(id)});
      if (!target) return false;
      const top = target.getBoundingClientRect().top;
      const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      return Math.abs(top - pad - margin) <= 2;
    })()`), 4000, `${id} scroll settle`);
    await evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
  };

  await scrollTo('colour');
  const middle = await read();
  assert.deepEqual(middle.current, ['#colour'], 'the scrolled heading is the one location');
  assert.equal(middle.route, 'Values', 'the route leaf keeps page state');
  assert.equal(middle.hash, '', 'scrolling never writes history');

  await scrollTo('surfaces');
  const last = await read();
  assert.deepEqual(last.current, ['#surfaces'], 'the bottom section is current at the bottom');
  assert.equal(last.route, 'Values');

  await evaluate(`document.querySelector('.docs-tree-sections a[href="#tokens"]').click()`);
  await waitFor(
    () => evaluate(`document.querySelector('.docs-tree-sections a[aria-current="location"]')
      ?.getAttribute('href') === '#tokens'`),
    4000, 'clicked heading current',
  );
  const clicked = await read();
  assert.deepEqual(clicked.current, ['#tokens'], 'a clicked heading becomes current');
  assert.equal(clicked.hash, '#tokens');
  assert.deepEqual(errors, []);
});



/* The retired hub path is a redirect, not a page: landing on /docs/ must end
   on a root document of the tree, whichever root the manifest puts first. */
test('docs: /docs/ lands on the first tree document', async () => {
  /* navigate() would wait on the stub's own loading document, which the
     refresh replaces mid-wait. Step onto the stub, then poll through the
     navigation until the landed document answers. */
  await navigate('/runtime/');
  await evaluate('location.assign("/docs/")').catch(() => undefined);
  const landedPath = await waitFor(async () => {
    try {
      const path: string = await evaluate('location.pathname');
      return path !== '/docs/' ? path : undefined;
    } catch {
      return undefined;
    }
  }, 5000, 'redirect');
  await navigate(landedPath);
  const landed = await evaluate<{ path: string; current: string[]; doors: { label: string | null; href: string | null }[] }>(`({
    path: location.pathname,
    current: [...document.querySelectorAll('.docs-tree a[aria-current="page"]')].map((a) => a.textContent?.trim()),
    doors: [...document.querySelectorAll('.nav-links a')].map((a) => ({ label: a.textContent.trim() || a.getAttribute('aria-label'), href: a.getAttribute('href') }))
  })`);
  const roots = ['/runtime/', '/process/', '/design-system/', '/surface/', '/diagrams/', '/engine/'];
  assert.ok(roots.includes(landed.path), `/docs/ landed on a root document (${landed.path})`);
  assert.equal(landed.current.length, 1, 'the landing page is a tree document');
  const door = landed.doors.find((entry) => entry.label === 'Docs');
  assert.ok(door, 'the header carries the Docs door');
  assert.equal(door.href, landed.path, 'the Docs door targets the first document');
  assert.deepEqual(errors, []);
});



test('docs: search opens by keyboard, finds results, and closes on a same-page result', async () => {
  await navigate('/design-system/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  assert.notEqual(await evaluate<string>('getComputedStyle(document.querySelector(".docs-search")).display'), 'none',
    'the trigger appears once the island is live');
  /* Keyboard open: meta/ctrl+K must open the dialog and land focus in the input. */
  await evaluate("(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true })); })()");
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog").open'), 3000, 'dialog opened by keyboard');
  assert.equal(
    await evaluate<boolean>('document.activeElement === document.querySelector(".docs-search-input")'),
    true,
    'focus lands in the search input',
  );
  const type = (value: string): Promise<unknown> => evaluate(`(() => {
    const input = document.querySelector('.docs-search-input');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

  await type('Button');
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-results a").length > 0'), 3000, 'page results');
  const pages = await evaluate<string[]>('[...document.querySelectorAll(".docs-search-results a")].map((a) => a.getAttribute("href"))');
  assert.ok(pages.includes('/design-system/components/button/'), 'the component page is a result');

  await type('Design system');
  await waitFor(() => evaluate('[...document.querySelectorAll(".docs-search-results a")].some((a) => a.getAttribute("href") === "/design-system/")'), 3000, 'matching page');
  const ranked = await evaluate<string[]>('[...document.querySelectorAll(".docs-search-results a")].map((a) => a.getAttribute("href"))');
  assert.ok(ranked.includes('/design-system/'), 'sections do not crowd out the matching page');
  assert.ok(ranked.every((href, i) => !href.includes('#') || ranked.slice(i).every((next) => next.includes('#'))),
    'matching pages precede sections');

  await type('Override ladder');
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-results a").length > 0'), 3000, 'section results');
  const sections = await evaluate<string[]>('[...document.querySelectorAll(".docs-search-results a")].map((a) => a.getAttribute("href"))');
  assert.ok(sections.includes('/design-system/reference/customize/#overrides'), 'a section anchor is a result');

  /* A section result on the page the reader is already on must close the modal
     and land on the anchor; otherwise the scroll hides behind the dialog. */
  await type('Principles');
  await waitFor(
    () => evaluate('[...document.querySelectorAll(".docs-search-results a")].some((a) => a.getAttribute("href").endsWith("#principles"))'),
    3000,
    'same-page section result',
  );
  for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
    const prevented = await evaluate<boolean>(`(() => {
      const link = [...document.querySelectorAll('.docs-search-results a')]
        .find((a) => a.getAttribute('href').endsWith('#principles'));
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, [${JSON.stringify(modifier)}]: true });
      let prevented = false;
      document.addEventListener('click', (e) => { prevented = e.defaultPrevented; e.preventDefault(); }, { once: true });
      link.dispatchEvent(event);
      return prevented;
    })()`);
    assert.equal(prevented, false, `${modifier} click keeps native navigation`);
  }
  await evaluate(`(() => {
    const link = [...document.querySelectorAll('.docs-search-results a')]
      .find((a) => a.getAttribute('href').endsWith('#principles'));
    link.click();
  })()`);
  await waitFor(() => evaluate('!document.querySelector(".docs-search-dialog").open'), 3000, 'same-page dialog closed');
  const samePage = await evaluate<{ hash: string; inDialog: boolean }>(`({ hash: location.hash, inDialog: Boolean(document.activeElement?.closest('dialog')) })`);
  assert.equal(samePage.hash, '#principles', 'the page lands on the section anchor');
  assert.equal(samePage.inDialog, false, 'focus leaves the dialog');

  await evaluate('document.querySelector(".docs-search").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog").open'), 5000, 'dialog reopened');
  assert.equal(
    await evaluate<string>('document.querySelector(".docs-search-input").value'),
    '',
    'a fresh open starts with an empty query',
  );
  /* A visible close control dismisses for pointer, touch, and AT readers;
     focus returns to the trigger without scrolling off the anchor. */
  assert.equal(
    await evaluate<string | null>('document.querySelector(".docs-search-close")?.textContent'),
    'Close',
    'a visible close control names its job',
  );
  await evaluate('document.querySelector(".docs-search-close").click()');
  await waitFor(() => evaluate('!document.querySelector(".docs-search-dialog").open'), 3000, 'dialog closed');
  assert.equal(
    await evaluate<boolean>('document.activeElement === document.querySelector(".docs-search")'),
    true,
    'focus returns to the trigger on close',
  );
  assert.deepEqual(errors, []);
});



test('docs: search lives in the top nav, groups results, and recovers from no match', async () => {
  await setViewport(1440, 900);
  await navigate('/design-system/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  const trigger = await evaluate<{
    inNav: boolean; inBar: boolean; tag: string; height: number; shortcut: string | null;
    haspopup: string | null; keyshortcuts: string | null; text: string; label: string; name: string | null;
  }>(`(() => {
    const element = document.querySelector('.docs-search');
    const box = element.getBoundingClientRect();
    return {
      inNav: Boolean(document.querySelector('.nav .docs-search')),
      inBar: Boolean(document.querySelector('.docs-bar .docs-search')),
      tag: element.tagName,
      height: box.height,
      shortcut: document.querySelector('.docs-search kbd')?.textContent ?? null,
      haspopup: element.getAttribute('aria-haspopup'),
      keyshortcuts: element.getAttribute('aria-keyshortcuts'),
      text: element.textContent ?? '',
      label: element.querySelector('[data-type-part="label"]')?.textContent ?? '',
      name: element.getAttribute('aria-label'),
    };
  })()`);
  assert.equal(trigger.inNav, true, 'the search trigger lives in the top nav');
  assert.equal(trigger.inBar, false, 'the docs bar no longer owns search');
  assert.equal(trigger.tag, 'BUTTON', 'the trigger is a command button, not an input');
  assert.equal(trigger.name, `${trigger.label} ${trigger.shortcut}`, 'the accessible name contains the visible label and shortcut');
  assert.ok(trigger.height >= 44, `the header trigger meets the touch floor (${trigger.height})`);
  assert.ok(trigger.shortcut === '⌘K' || trigger.shortcut === 'Ctrl K', 'the shortcut names the platform');
  assert.equal(trigger.haspopup, 'dialog', 'the trigger announces the palette');
  assert.match(trigger.keyshortcuts ?? '', /Meta\+K/, 'the shortcut is announced to assistive technology');

  await evaluate('document.querySelector(".docs-search").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog").open'), 3000, 'search dialog');

  const placement = await evaluate<{ top: number; left: number; right: number; nav: number; width: number }>(`(() => {
    const dialog = document.querySelector('.docs-search-dialog').getBoundingClientRect();
    return {
      top: dialog.top,
      left: dialog.left,
      right: dialog.right,
      nav: document.querySelector('.nav').getBoundingClientRect().height,
      width: innerWidth,
    };
  })()`);
  assert.ok(placement.top >= placement.nav, `the palette clears the fixed header (${placement.top} < ${placement.nav})`);
  assert.ok(Math.abs((placement.left + placement.right) / 2 - placement.width / 2) <= 1, 'the palette centers under the header');
  assert.deepEqual(
    await evaluate<string[]>('[...document.querySelectorAll(".docs-search-group-label")].map((node) => node.textContent)'),
    ['Pages'],
    'an empty query offers pages instead of a blank panel',
  );
  assert.ok(await evaluate<boolean>('document.querySelectorAll(".docs-search-results a").length > 0'), 'suggestions paint before typing');

  const type = (value: string): Promise<unknown> => evaluate(`(() => {
    const input = document.querySelector('.docs-search-input');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

  await type('Button');
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-results a").length > 0'), 3000, 'grouped results');
  const grouped = await evaluate<{
    groups: string[]; roles: string[]; selected: number; active: string | null;
    role: string | null; controls: string | null; status: string;
  }>(`(() => {
    const input = document.querySelector('.docs-search-input');
    const options = [...document.querySelectorAll('.docs-search-results a')];
    return {
      groups: [...document.querySelectorAll('.docs-search-group-label')].map((node) => node.textContent),
      roles: [...new Set(options.map((node) => node.getAttribute('role')))],
      selected: options.filter((node) => node.getAttribute('aria-selected') === 'true').length,
      active: input.getAttribute('aria-activedescendant'),
      role: input.getAttribute('role'),
      controls: input.getAttribute('aria-controls'),
      status: document.querySelector('[role="status"]')?.textContent ?? '',
    };
  })()`);
  assert.deepEqual(grouped.groups, ['Pages', 'Sections'], 'results are grouped by kind');
  assert.deepEqual(grouped.roles, ['option'], 'every result exposes the option role');
  assert.equal(grouped.selected, 1, 'one option is active');
  assert.equal(grouped.role, 'combobox', 'the field exposes combobox semantics');
  assert.equal(grouped.controls, 'docs-search-results', 'the field names its listbox');
  assert.match(grouped.status, /\d+ results/, 'the live region announces the count');
  assert.equal(grouped.active, 'docs-search-option-0', 'the active option is named on the input');

  await evaluate("document.querySelector('.docs-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))");
  await waitFor(() => evaluate('document.querySelector(".docs-search-input").getAttribute("aria-activedescendant") === "docs-search-option-1"'), 2000, 'arrow moves active option');

  await type('zzzzqqq');
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-actions a, .docs-search-actions button").length >= 1'), 3000, 'recovery actions');
  const recovery = await evaluate<{ text: string; actions: number }>(`({
    text: document.querySelector('.docs-search-empty')?.textContent ?? '',
    actions: document.querySelectorAll('.docs-search-actions a, .docs-search-actions button').length,
  })`);
  assert.match(recovery.text, /No page matches/, 'no-match explains the miss');
  assert.ok(recovery.actions >= 1, 'no-match offers a way forward');
  await evaluate('document.querySelector(".docs-search-actions button").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-search-input").value === ""'), 2000, 'clear resets the query');
  assert.deepEqual(errors, []);
});



test('docs: one trail, one current leaf on every document route', async () => {
  const pages = ['/surface/', '/surface/architecture/', '/surface/safety/',
    '/design-system/', '/design-system/components/', '/design-system/components/blocks/',
    '/design-system/components/button/',
    '/design-system/components/structures/', '/design-system/components/compositions/',
    '/design-system/reference/', '/design-system/reference/values/',
    '/design-system/reference/operating/'];
  for (const pathName of pages) {
    await navigate(pathName);
    const doc = await evaluate<DocRouteProbe>(`({
      nav: [...document.querySelectorAll('.nav-links a')].filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent),
      trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent),
      current: [...document.querySelectorAll('.docs-tree a[aria-current="page"]')].map((a) => a.textContent),
      inPath: [...document.querySelectorAll('.docs-tree a[data-in-path]')].map((a) => a.textContent),
      treeVisible: [...document.querySelectorAll('.docs-tree-group > ul > li > a')].length,
      groups: [...document.querySelectorAll('.docs-tree-group-label')].map((h) => h.textContent),
      domain: document.querySelector('.docs-tree-group[data-in-path] .docs-tree-group-label')?.textContent ?? null,
      sticky: getComputedStyle(document.querySelector('.document-frame__aside')).position
    })`);
    assert.deepEqual(doc.nav, ['Docs'], `${pathName}: the header marks the Docs door`);
    assert.equal(doc.current.length, 1, `${pathName}: one tree leaf is current`);
    /* A root document has no crumb; below a root, the trail ends on the leaf. */
    if (doc.trail.length > 0) assert.equal(doc.current[0], doc.trail.at(-1), `${pathName}: the tree and the trail agree`);
    assert.notEqual(doc.trail[0], 'Docs', `${pathName}: no hub root above the documents`);
    assert.ok(doc.treeVisible >= 2, `${pathName}: the tree is rendered on a desktop`);
    assert.deepEqual(doc.groups, ['How work runs', 'Presentation system'], `${pathName}: both domains head the tree`);
    assert.equal(doc.domain, 'Presentation system', `${pathName}: the current domain is marked`);
    assert.equal(doc.sticky, 'sticky', `${pathName}: the tree stays while the document scrolls`);
    assert.deepEqual(errors, []);
  }
  await navigate('/design-system/components/blocks/');
  const blocks = await evaluate<BlocksProbe>(`({
    trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent),
    current: document.querySelector('.docs-trail [aria-current="page"]')?.textContent,
    inPath: [...document.querySelectorAll('.docs-tree a[data-in-path]')].map((a) => a.textContent)
  })`);
  assert.equal(blocks.trail[0], 'Design system', 'the trail starts at the root document');
  assert.equal(blocks.current, blocks.trail.at(-1), 'the last crumb is the location');
  assert.ok(blocks.inPath.length > 0, 'the ancestors are on the path');
});



test('docs: the tree is a phone sheet that names the page', async () => {
  await setViewport(375, 812);
  await navigate('/design-system/components/blocks/');
  const closed = await evaluate<MenuClosedProbe>(`({
    open: document.querySelector('.docs-panel')?.matches(':popover-open') ?? false,
    trigger: document.querySelector('.docs-menu-toggle')?.getBoundingClientRect().height,
    search: document.querySelector('.nav-menu-toggle')?.getBoundingClientRect().height,
    label: document.querySelector('.docs-menu-current')?.textContent,
    visible: document.querySelector('.docs-tree').getClientRects().length > 0,
    nav: [...document.querySelectorAll('.nav-links a')].map((a) => ({
      label: a.textContent.trim() || a.getAttribute('aria-label'),
      current: a.getAttribute('aria-current') === 'page',
      shown: a.getClientRects().length > 0
    }))
  })`);
  assert.equal(closed.open, false, 'the sheet starts closed');
  assert.equal(closed.label, 'Blocks', 'the trigger names the page');
  assert.ok(closed.trigger >= 44, `the trigger is a touch target (${closed.trigger})`);
  assert.ok(closed.search >= 44, `the header menu trigger is a touch target (${closed.search})`);
  assert.equal(closed.visible, false, 'the closed sheet paints no tree');
  /* On a phone the header keeps both doors inside the menu, so the docs sheet
     and the navigation sheet never fight for the same row. */
  assert.deepEqual(closed.nav.map((item) => item.label), ['Docs', 'GitHub'],
    'the menu markup carries both doors at phone width');
  assert.ok(closed.nav.every((item) => !item.shown), 'the closed header menu hides its doors');
  assert.deepEqual(closed.nav.filter((item) => item.current).map((item) => item.label), ['Docs'],
    'the menu marks the docs door');

  await evaluate('document.querySelector(".docs-menu-toggle").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-panel")?.matches(":popover-open") === true'), 3000, 'docs sheet opens');
  const opened = await evaluate<MenuOpenedProbe>(`({
    open: document.querySelector('.docs-panel').matches(':popover-open'),
    rows: document.querySelectorAll('.docs-tree a').length,
    shortest: Math.min(...[...document.querySelectorAll('.docs-tree a')]
      .filter((a) => a.getClientRects().length > 0)
      .map((a) => a.getBoundingClientRect().height)),
    current: [...document.querySelectorAll('.docs-tree a[aria-current="page"]')].map((a) => a.textContent),
    repeated: document.querySelectorAll('.docs-tree-sections').length,
    close: document.querySelector('.docs-panel-close')?.getBoundingClientRect().height,
    role: document.querySelector('.docs-panel')?.getAttribute('role'),
    expanded: document.querySelector('.docs-menu-toggle')?.getAttribute('aria-expanded')
  })`);
  assert.equal(opened.open, true, 'a tap opens the sheet');
  assert.equal(opened.rows, 13 + TIER_COUNT('blocks'), 'the trail, the sibling tiers, and the block rows');
  assert.ok(opened.shortest >= 44, `every row is a touch target (${opened.shortest})`);
  assert.ok((opened.close ?? 0) >= 44, `the close control is a touch target (${opened.close})`);
  assert.equal(opened.role, 'dialog', 'the open sheet announces itself as a dialog');
  assert.equal(opened.expanded, 'true', 'the trigger reports its state');
  assert.deepEqual(opened.current, ['Blocks']);
  assert.equal(opened.repeated, 0, 'a route child is not repeated as an in-page anchor');

  await evaluate('document.querySelector(".docs-panel-close").click()');
  await waitFor(() => evaluate('!document.querySelector(".docs-panel")?.matches(":popover-open")'), 3000, 'docs sheet closes');
  const closedAgain = await evaluate<{ focus: string; expanded: string | null }>(`({
    focus: document.activeElement?.className ?? '',
    expanded: document.querySelector('.docs-menu-toggle')?.getAttribute('aria-expanded')
  })`);
  assert.equal(closedAgain.focus, 'docs-menu-toggle', 'focus returns to the trigger');
  assert.equal(closedAgain.expanded, 'false', 'the trigger clears its state');
  assert.deepEqual(errors, []);
  await setViewport(1440, 900);
});



test('docs: header and compact bar keep one row of touch targets', async () => {
  const failures: string[] = [];
  for (const [width, height] of [[320, 568], [375, 812], [768, 1024], [1024, 900], [1440, 900]] as const) {
    await setViewport(width, height);
    await navigate('/design-system/components/blocks/');
    await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
    const layout = await evaluate<{
      overflow: number; nav: number; controls: Array<{ name: string; w: number; h: number; top: number; bottom: number; left: number; right: number }>;
      bar: { h: number; top: number }; search: { h: number; top: number } | null; searchInNav: boolean;
      toggle: { h: number; top: number } | null; trail: { h: number }; trailLink: { h: number } | null;
    }>(`(() => {
      const box = (selector) => {
        const el = document.querySelector(selector);
        if (!el || !el.getClientRects().length) return null;
        const r = el.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      };
      const nav = document.querySelector('.nav').getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        nav: Math.round(nav.height),
        controls: [...document.querySelectorAll('.nav a, .nav button')]
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { name: (el.textContent || el.getAttribute('aria-label') || '').trim(), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) };
          }),
        bar: box('.docs-bar'),
        search: box('.docs-search'),
        searchInNav: Boolean(document.querySelector('.nav .docs-search')),
        toggle: box('.docs-menu-toggle'),
        trail: box('.docs-trail'),
        trailLink: box('.docs-trail a'),
      };
    })()`);
    const at = `${width}x${height}`;
    if (layout.overflow > 1) failures.push(`${at}: horizontal overflow ${layout.overflow}`);
    for (const control of layout.controls) {
      const name = control.name.slice(0, 24);
      if (control.w < 44 || control.h < 44) failures.push(`${at}: header ${name} ${control.w}x${control.h}`);
      if (control.top < -1 || control.bottom > layout.nav + 1) failures.push(`${at}: header ${name} clipped (${control.top}-${control.bottom} in ${layout.nav})`);
      if (control.left < -1 || control.right > width + 1) failures.push(`${at}: header ${name} outside width (${control.left}-${control.right} in ${width})`);
    }
    if ((layout.trailLink?.h ?? 0) < 44) failures.push(`${at}: trail link ${layout.trailLink?.h}`);
    if (layout.trailLink && layout.trail.h > layout.trailLink.h + 1) {
      failures.push(`${at}: trail wrapped (${layout.trail.h} vs ${layout.trailLink.h})`);
    }
    if (width > 720 && (!layout.search || !layout.searchInNav)) failures.push(`${at}: header search trigger missing`);
    if (width <= 720 && !layout.controls.some((control) => /menu/i.test(control.name))) {
      failures.push(`${at}: header menu trigger missing`);
    }
    if (width <= 1024) {
      if (!layout.toggle) failures.push(`${at}: docs bar control missing`);
      else {
        if (layout.toggle.h < 44) failures.push(`${at}: docs bar control ${layout.toggle.h}`);
        if (layout.bar.h > 49) failures.push(`${at}: docs bar grew to ${layout.bar.h}`);
      }
    }
  }
  assert.deepEqual(failures, [], failures.slice(0, 20).join('\n'));
  await setViewport(1440, 900);
});



test('docs: the search sheet anchors under the phone chrome', async () => {
  await setViewport(375, 812);
  await navigate('/design-system/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');
  await evaluate('document.querySelector(".nav-menu-toggle").click()');
  await waitFor(() => evaluate('document.querySelector(".nav-primary")?.matches(":popover-open") === true'), 3000, 'header menu opens');
  await evaluate('document.querySelector(".docs-search").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-search-dialog").open'), 3000, 'search dialog');
  await evaluate(`(() => {
    const input = document.querySelector('.docs-search-input');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, 'Button');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitFor(() => evaluate('document.querySelectorAll(".docs-search-results a").length > 0'), 3000, 'results');
  const sheet = await evaluate<{
    dialog: { top: number; bottom: number; left: number; right: number };
    close: number; input: number; row: number; nav: number; title: number; width: number; height: number;
  }>(`(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    const heading = document.querySelector('.docs-search-title');
    return {
      dialog: box('.docs-search-dialog'),
      close: box('.docs-search-close').h,
      input: box('.docs-search-input').h,
      row: box('.docs-search-results a').h,
      title: heading ? heading.getBoundingClientRect().height : 0,
      nav: document.querySelector('.nav').getBoundingClientRect().height,
      width: innerWidth,
      height: innerHeight,
    };
  })()`);
  assert.ok(sheet.dialog.top >= sheet.nav, `the sheet clears the fixed header (${sheet.dialog.top} < ${sheet.nav})`);
  assert.ok(sheet.dialog.left >= 0 && sheet.dialog.right <= sheet.width + 1, 'the sheet fits the phone width');
  assert.ok(sheet.dialog.bottom <= sheet.height + 1, 'the sheet stays inside the viewport');
  assert.ok(sheet.close >= 44 && sheet.input >= 44 && sheet.row >= 44,
    `search controls are touch targets (${sheet.close}/${sheet.input}/${sheet.row})`);
  assert.ok(sheet.title >= 16, 'the search sheet names itself visibly');
  assert.deepEqual(errors, []);
  await setViewport(1440, 900);
});



test('docs: page headings live in the phone sheet under the current page', async () => {
  await setViewport(375, 812);
  await navigate('/design-system/components/button/');
  const closed = await evaluate<{ open: boolean; extras: number; visible: boolean }>(`({
    open: document.querySelector('.docs-panel')?.matches(':popover-open') ?? false,
    extras: document.querySelectorAll('.docs-toc, .document-frame__toc').length,
    visible: document.querySelector('.docs-tree-sections')?.getClientRects().length > 0
  })`);
  assert.equal(closed.open, false, 'the sheet starts closed');
  assert.equal(closed.extras, 0, 'the page carries no second TOC block');
  assert.equal(closed.visible, false, 'the closed sheet paints no headings');
  await evaluate('document.querySelector(".docs-menu-toggle").click()');
  await waitFor(() => evaluate('document.querySelector(".docs-panel")?.matches(":popover-open") === true'), 3000, 'docs sheet opens');
  const opened = await evaluate<{ open: boolean; links: string[]; nested: boolean; shortest: number }>(`({
    open: document.querySelector('.docs-panel').matches(':popover-open'),
    links: [...document.querySelectorAll('.docs-tree-sections a')].map((a) => a.getAttribute('href')),
    nested: Boolean(document.querySelector('.docs-tree a[aria-current="page"]')
      ?.closest('li')?.querySelector(':scope > .docs-tree-sections a')),
    shortest: Math.min(...[...document.querySelectorAll('.docs-tree-sections a')]
      .filter((a) => a.getClientRects().length > 0)
      .map((a) => a.getBoundingClientRect().height))
  })`);
  assert.equal(opened.open, true, 'a tap opens the sheet');
  assert.ok(opened.links.length >= 2, `the sheet names the page headings (${opened.links.length})`);
  assert.ok(opened.nested, 'page headings nest under the current tree leaf');
  assert.ok(opened.shortest >= 44, `every heading row is a touch target (${opened.shortest})`);
  assert.deepEqual(errors, []);
  await setViewport(1440, 900);
});



test('docs: page headings and child routes share one text column', async () => {
  await setViewport(1440, 900);
  await navigate('/design-system/components/');
  const tree = await evaluate<{
    currentText: number;
    sectionText: number;
    routeText: number;
    guide: number;
    sectionIndent: number;
    routeIndent: number;
  }>(`(() => {
    const box = (el) => el.getBoundingClientRect();
    const textLeft = (el) => box(el).left + parseFloat(getComputedStyle(el).paddingLeft);
    const current = document.querySelector('.docs-tree a[aria-current="page"]');
    const item = current.closest('li');
    const sectionGroup = item.querySelector(':scope > .docs-tree-sections');
    const routeGroup = [...item.children].find((el) => el.tagName === 'UL' && el !== sectionGroup);
    const sectionLink = sectionGroup.querySelector('a');
    const routeLink = routeGroup.querySelector('a');
    return {
      currentText: textLeft(current),
      sectionText: textLeft(sectionLink),
      routeText: textLeft(routeLink),
      guide: box(sectionGroup).left,
      sectionIndent: parseFloat(getComputedStyle(sectionGroup).paddingLeft),
      routeIndent: parseFloat(getComputedStyle(routeGroup).paddingLeft),
    };
  })()`);
  assert.ok(Math.abs(tree.sectionText - tree.routeText) <= 0.5,
    `page headings and child routes share one text column (${tree.sectionText} of ${tree.routeText})`);
  assert.ok(tree.routeText > tree.currentText, 'a child row advances by one indent step');
  assert.ok(Math.abs(tree.guide - tree.currentText) <= 1,
    `the guide line sits on the parent text edge (${tree.guide} of ${tree.currentText})`);
  assert.ok(tree.sectionIndent > 0 && tree.routeIndent > 0, 'both child groups own an inline indent');
  assert.deepEqual(errors, []);
  await setViewport(1280, 900);
});
