/* Page contracts: design-system group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { TIERS } from '../../apps/web/src/docs/tiers.ts';
import { routes } from '../../apps/web/routes.ts';
import { CATALOG_COUNT, TIER_COUNT, activePage, errors, evaluate, navigate, registerPagesHarness, setViewport, waitFor } from '../support/pages-harness.ts';
import type { AnchoredProbe, ButtonPageProbe, CatalogProbe, ReferencePageProbe, StoryProbe, StorySpineProbe, TierPageProbe, ValuesPageProbe } from '../support/pages-harness.ts';

registerPagesHarness();



test('design system: the story previews four tiers and hydrates the lab', async () => {
  await navigate('/design-system/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  await waitFor(() => evaluate('document.querySelectorAll("#kit a[href^=\\"/design-system/components/\\"]:not([href=\\"/design-system/components/\\"])").length === 4'), 5000, 'tier previews');
  const page = await evaluate<StoryProbe>(`({
    title: document.title,
    h1: document.querySelector('h1')?.textContent,
    tiers: [...document.querySelectorAll('#kit [data-component="Card"] h3')]
      .map((n) => n.textContent)
      .filter((label) => ${JSON.stringify(TIERS.map((tier) => tier.label))}.includes(label)),
    badges: document.querySelectorAll('#top [data-component="Badge"]').length,
    lab: Boolean(document.querySelector('[data-island="lab"]'))
  })`);
  assert.match(page.title, /design system/i);
  assert.equal(page.h1, 'A design system agents can change safely.');
  assert.deepEqual(page.tiers, TIERS.map((tier) => tier.label));
  assert.equal(page.badges, 3);
  assert.equal(page.lab, true);
  assert.deepEqual(errors, []);
});



test('design system components: the catalog groups every piece into four tiers', async () => {
  await navigate('/design-system/components/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  const catalog = await evaluate<CatalogProbe>(`({
    h1: document.querySelector('h1')?.textContent,
    tiers: [...document.querySelectorAll('#main h2:not(.docs-search-title)')].map((n) => n.textContent),
    cards: [...document.querySelectorAll('#main .surface-card-link h3')].map((n) => n.textContent),
    hrefs: [...document.querySelectorAll('#main .page-section__body a.surface-card-link')].map((a) => a.getAttribute('href')),
    subnav: [...document.querySelectorAll('.docs-tree a')].map((a) => a.getAttribute('aria-current'))
  })`);
  assert.equal(catalog.h1, 'Every piece, one level at a time.');
  assert.deepEqual(catalog.tiers, TIERS.map((tier) => tier.label));
  assert.equal(catalog.cards.length, CATALOG_COUNT);
  assert.ok(catalog.hrefs.every((href) => /^\/design-system\/components\/[a-z-]+\/$/.test(href)),
    'a catalog card opens the component page');
  assert.equal(catalog.subnav.filter(Boolean).length, 1, 'one tree leaf is current');

  for (const tier of TIERS) {
    const count = TIER_COUNT(tier.id);
    await navigate(`/design-system/components/${tier.id}/`);
    await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, `${tier.id} theme island`);
    const page = await evaluate<TierPageProbe>(`({
      h1: document.querySelector('h1')?.textContent,
      cards: [...document.querySelectorAll('#main .surface-card-link')].map((a) => a.getAttribute('href')),
      specimens: document.querySelectorAll('.ds-demo').length
    })`);
    assert.equal(page.h1, tier.label);
    assert.equal(page.cards.length, count);
    assert.ok(page.cards.every((href) => /^\/design-system\/components\/[a-z-]+\/$/.test(href)));
    assert.equal(page.specimens, 0, 'the tier page is an index, not the catalog');
    assert.deepEqual(errors, []);
  }

  await navigate('/design-system/components/button/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'component theme island');
  const button = await evaluate<ButtonPageProbe>(`({
    h1: document.querySelector('h1')?.textContent,
    specimen: document.querySelectorAll('.ds-demo').length,
    sections: [...document.querySelectorAll('#main .surface-doc-block > h2')].map((n) => n.textContent),
    trail: [...document.querySelectorAll('.docs-trail li')].map((li) => li.textContent)
  })`);
  assert.equal(button.h1, 'Button');
  assert.equal(button.specimen, 1, 'the component page renders its specimen');
  assert.deepEqual(button.sections, ['Specimen', 'Props', 'Parts', 'Seams', 'Accessibility', 'Related']);
  assert.deepEqual(button.trail, ['Docs', 'Design system', 'Components', 'Blocks', 'Button']);
  assert.deepEqual(errors, []);
});



/* The kit's one tabbed view: one selection, one roving focus stop, and an axis
   that follows the declared side. The panel is labelled by the tab that chose
   it, so paint and the accessibility tree cannot disagree. */
test('tabs: one selected tab, the arrow key moves it, and the side sets the axis', async () => {
  await navigate('/design-system/components/tabs/');
  await waitFor(() => evaluate('document.documentElement.dataset.islands === "ready"'), 5000, 'islands');

  const read = () => evaluate<{ selected: string[]; selectedId: string; labelledBy: string | null; orientation: string | null; panel: string }>(`(() => {
    const root = document.querySelector('[data-island="tabs-demo"]');
    const list = root.querySelector('[role="tablist"]');
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const panel = root.querySelector('[role="tabpanel"]');
    const on = tabs.filter((tab) => tab.getAttribute('aria-selected') === 'true');
    return {
      selected: on.map((tab) => tab.textContent),
      selectedId: on[0]?.id ?? '',
      labelledBy: panel?.getAttribute('aria-labelledby') ?? null,
      orientation: list.getAttribute('aria-orientation'),
      panel: panel?.textContent ?? ''
    };
  })()`);

  const start = await read();
  assert.deepEqual(start.selected, ['Tokens'], 'one tab starts selected');
  assert.equal(start.labelledBy, start.selectedId, 'the panel is named by the selected tab');
  assert.equal(start.orientation, 'horizontal');
  assert.match(start.panel, /one place/);

  await evaluate(`document.querySelector('[data-island="tabs-demo"] [role="tab"][aria-selected="true"]').focus()`);
  const key = async (name: string) => { await activePage().keyboard.press(name); };
  await key('ArrowRight');
  await waitFor(async () => (await read()).selected[0] === 'Parts', 3000, 'the arrow selected the next tab');
  assert.match((await read()).panel, /One recipe per control/);

  await key('End');
  await waitFor(async () => (await read()).selected[0] === 'Pages', 3000, 'End selected the last tab');
  await key('Home');
  await waitFor(async () => (await read()).selected[0] === 'Tokens', 3000, 'Home selected the first tab');

  await evaluate(`[...document.querySelectorAll('[data-island="tabs-demo"] button[aria-pressed]')].find((b) => b.textContent === 'left').click()`);
  await waitFor(async () => (await read()).orientation === 'vertical', 3000, 'the side sets the orientation');
  assert.deepEqual((await read()).selected, ['Tokens'], 'the side change keeps the selection');

  /* The narrow specimen is inside the same island: it must answer a key too,
     or a docs reader meets a dead strip. */
  await evaluate(`document.querySelector('.ds-tabs-narrow [role="tab"][aria-selected="true"]').focus()`);
  await key('ArrowDown');
  await waitFor(
    async () => (await evaluate(`document.querySelector('.ds-tabs-narrow [role="tab"][aria-selected="true"]')?.textContent`)) === 'Search',
    3000,
    'the narrow instance is live'
  );
  assert.deepEqual(errors, []);
});



/* The story is skimmed by its own headings. Pin the chain, so a later section
   cannot silently break the narrative order. */
test('design system: the story keeps its spine and points to the reference', async () => {
  await navigate('/design-system/');
  const story = await evaluate<StorySpineProbe>(`({
    spine: [...document.querySelectorAll('#main .page-section:not(#next) h2')].map((n) => n.textContent),
    close: document.querySelector('#next h2')?.textContent,
    tree: [...document.querySelectorAll('.docs-tree a')]
      .filter((a) => !a.closest('.docs-tree-sections')).map((a) => a.textContent),
    active: document.querySelector('.docs-tree a[aria-current="page"]')?.textContent,
    reference: document.querySelector('#top a[href="/design-system/reference/"]')?.getAttribute('href'),
    nav: document.querySelector('.nav-links a[aria-current="page"]')?.textContent
  })`);
  assert.deepEqual(story.spine, ['Agent interfaces drift.', 'Six rules, three properties.',
    'Two hues in. One computed sheet out.', 'Blocks, structures, compositions, pages.',
    'Change one owner, not the copy.']);
  assert.equal(story.close, 'Every claim here has a gate.');
  assert.deepEqual(story.tree, ['Surface compiler', 'Design system',
    'Components', 'Reference', 'Brands', 'Diagrams', 'Engine', 'Development process', 'Batch orchestration']);
  assert.equal(story.active, 'Design system');
  assert.equal(story.reference, '/design-system/reference/');
  assert.equal(story.nav, 'Docs');
  assert.deepEqual(errors, []);
});



test('design system reference: six domains and page headings in the tree', async () => {
  await navigate('/design-system/reference/');
  await waitFor(() => evaluate('Boolean(document.querySelector("#themeToggle"))'), 5000, 'theme island');
  const page = await evaluate<ReferencePageProbe>(`({
    h1: document.querySelector('h1')?.textContent,
    domains: [...document.querySelectorAll('#main h2:not(.docs-search-title)')].map((n) => n.textContent),
    links: [...document.querySelectorAll('#main a')].map((a) => a.getAttribute('href')),
    nav: document.querySelector('.nav-links a[aria-current="page"]')?.textContent
  })`);
  assert.equal(page.h1, 'The sheet, unfolded.');
  assert.deepEqual(page.domains, ['Values', 'Rules', 'Seams', 'Customize', 'Agent', 'Operating']);
  assert.ok(page.links.length >= 24, `expected the domain map, got ${page.links.length}`);
  assert.ok(page.links.includes('/design-system/reference/rules/#design-rules'), 'the map reaches a leaf');
  assert.equal(page.nav, 'Docs');

  await navigate('/design-system/reference/values/');
  const values = await evaluate<ValuesPageProbe>(`({
    h1: document.querySelector('h1')?.textContent,
    links: [...document.querySelectorAll('.docs-tree-sections a')].map((a) => a.getAttribute('href')),
    nested: Boolean(document.querySelector('.docs-tree a[aria-current="page"]')
      ?.closest('li')?.querySelector(':scope > .docs-tree-sections a[href="#type"]')),
    extras: document.querySelectorAll('.docs-toc, .document-frame__toc').length,
    tables: document.querySelectorAll('main table').length
  })`);
  assert.equal(values.h1, 'Values');
  assert.ok(values.nested, 'page headings nest under the current tree leaf');
  assert.equal(values.extras, 0, 'the page carries no second TOC block');
  assert.ok(values.links.includes('#type'), 'the tree names the type block');
  assert.ok(values.tables >= 4, `expected value tables, got ${values.tables}`);
  const landed = await evaluate<AnchoredProbe>(`(async () => {
    const link = [...document.querySelectorAll('.docs-tree-sections a')].at(-1);
    link.click();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const target = document.querySelector(location.hash);
    return {
      hash: location.hash,
      top: Math.round(target.getBoundingClientRect().top),
      navBottom: Math.round(document.querySelector('.nav').getBoundingClientRect().bottom)
    };
  })()`);
  assert.equal(landed.hash, '#surfaces');
  assert.ok(landed.top >= landed.navBottom,
    `the anchor lands below the nav (${landed.top} < ${landed.navBottom})`);
  assert.deepEqual(errors, []);
});



/* A code block fills its slot; a wide line scrolls inside the pre. */
test('code block: fills its slot and wide code scrolls inside the column', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await setViewport(width, height);
    await navigate('/design-system/components/code-block/');
    const probe = await evaluate<{
      pageOverflow: number;
      abstractLeft: number;
      blocks: Array<{ id: string; width: number; slot: number; overflow: number; leftGap: number; rightGap: number }>;
    }>(`(() => {
      const gap = (root) => {
        const rect = root.getBoundingClientRect();
        const parent = root.parentElement?.getBoundingClientRect();
        return parent ? { leftGap: rect.left - parent.left, rightGap: parent.right - rect.right } : { leftGap: 0, rightGap: 0 };
      };
      const blocks = [...document.querySelectorAll('[data-code-block][data-code-presentation="standard"]')].map((root) => {
        const meta = root.querySelector('[data-type-part="meta"]');
        const pre = root.querySelector('pre');
        const parent = root.parentElement;
        return {
          id: meta ? meta.textContent : '',
          width: root.getBoundingClientRect().width,
          slot: parent ? parent.getBoundingClientRect().width : 0,
          overflow: pre ? pre.scrollWidth - pre.clientWidth : 0,
          ...gap(root),
        };
      });
      const abstract = document.querySelector('[data-code-block][data-code-presentation="abstract"]');
      return {
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        abstractLeft: abstract ? gap(abstract).leftGap : -1,
        blocks,
      };
    })()`);
    assert.ok(probe.pageOverflow <= 1, `@${width}: the page has no horizontal overflow`);
    const short = probe.blocks.find((block) => block.id.includes('pricing.surface.ts'));
    const wide = probe.blocks.find((block) => block.id.includes('pipeline.surface.ts'));
    assert.ok(short && wide, `@${width}: both standard code blocks render`);
    assert.ok(Math.abs(short.width - short.slot) <= 1, `@${width}: short code fills its slot (${short.width} of ${short.slot})`);
    assert.ok(Math.abs(wide.width - wide.slot) <= 1, `@${width}: wide code fills its slot (${wide.width} of ${wide.slot})`);
    assert.ok(wide.overflow > 1, `@${width}: wide code scrolls inside the pre`);
    if (width === 1440) {
      assert.ok(probe.abstractLeft >= 0 && probe.abstractLeft <= 1.5, `@${width}: abstract motif stays start-aligned (${probe.abstractLeft})`);
    }
    await evaluate(`(() => {
      const root = [...document.querySelectorAll('[data-code-block]')].find((el) =>
        (el.querySelector('[data-type-part="meta"]')?.textContent ?? '').includes('pipeline.surface.ts'));
      root?.querySelector('[data-code-action="wrap"]')?.click();
    })()`);
    const wrapped = await evaluate<{ wrap: string | null; width: number; slot: number; overflow: number }>(`(() => {
      const root = [...document.querySelectorAll('[data-code-block]')].find((el) =>
        (el.querySelector('[data-type-part="meta"]')?.textContent ?? '').includes('pipeline.surface.ts'));
      const pre = root?.querySelector('pre');
      const parent = root?.parentElement;
      return {
        wrap: root?.getAttribute('data-wrap') ?? null,
        width: root ? root.getBoundingClientRect().width : 0,
        slot: parent ? parent.getBoundingClientRect().width : 0,
        overflow: pre ? pre.scrollWidth - pre.clientWidth : 0,
      };
    })()`);
    assert.equal(wrapped.wrap, 'true', `@${width}: wrap toggles on`);
    assert.ok(wrapped.width <= wrapped.slot + 1, `@${width}: wrapped code stays inside the column`);
    assert.ok(wrapped.overflow <= 1, `@${width}: wrapped code has no horizontal overflow`);
    assert.ok(await evaluate<number>('document.documentElement.scrollWidth - innerWidth') <= 1, `@${width}: wrap keeps the page width`);
  }
  assert.deepEqual(errors, []);
});



/* A decorative icon is a prefix, not a kicker. An icon that owns the line
   above its title reads as a separate element and inverts proximity. */
test('components: a decorative icon never sits above its title', async () => {
  await setViewport(1280, 900);
  const failures = [];
  for (const route of routes) {
    await navigate(route.path);
    const orphaned = await evaluate<string[]>(`(() => {
      const HEADING = /^H[1-6]$/;
      return [...document.querySelectorAll('[data-component] [aria-hidden="true"]')]
        .filter((el) => el.querySelector('svg') && HEADING.test(el.nextElementSibling?.tagName ?? ''))
        .map((el) => (el.nextElementSibling.textContent || '').trim().slice(0, 60));
    })()`);
    if (orphaned.length > 0) failures.push({ route: route.path, orphaned });
  }
  assert.deepEqual(failures, [], 'decorative icons above titles');
});
