import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { renderRoute } from '../../dist/server/entry-server.js';
import { routes } from '../../apps/web/routes.mjs';
import { ICON_KITS } from '../../packages/theme/kits.js';
import { THEME_AXES, THEME_LAYERS } from '../../packages/theme/axes.js';
import { PACK_KEYS, THEME_PACKS } from '../../packages/theme/packs/index.js';
import { DESIGN_RULES } from '../../packages/theme/rules.js';
import { architectureData } from '../support/architecture.mjs';

const specs = new Map(
  architectureData().milestones.flatMap((milestone) => milestone.specs).map((spec) => [spec.id, spec])
);

/* The route set is the manifest. A hand list here was a second source of
   truth, and it had already dropped the brands route. */
const ROUTES = routes.filter((route) => route.ssr !== false).map((route) => route.id);
const REFERENCE_DOMAINS = routes
  .filter((route) => route.kind === 'reference-domain')
  .map((route) => route.id);
const href = (path) => `${(process.env.BASE_PATH || '/').replace(/\/+$/, '')}${path}`;

test('render: every route is deterministic and complete', () => {
  for (const route of ROUTES) {
    const first = renderRoute(route);
    const second = renderRoute(route);
    assert.equal(first, second, `${route}: render changed between calls`);
    const text = first.replace(/<code>[^<]*<\/code>/g, '');
    assert.ok(!text.includes('undefined'), `${route}: undefined leaked`);
    assert.ok(!text.includes('NaN'), `${route}: NaN leaked`);
    assert.ok(first.includes('<main id="main">'), `${route}: main landmark`);
    assert.equal((first.match(/<h1/g) || []).length, 1, `${route}: exactly one h1`);
  }
});

test('render: home keeps the story contract', () => {
  const html = renderRoute('home');
  assert.equal((html.match(/data-story-beat=/g) || []).length, 6);
  assert.match(html, /data-story-stage=/);
  assert.match(html, /data-island="hero"/);
  /* The kit is the first standalone section after the story: it carries the
     one hands-on control set and no chapter numeral. */
  assert.ok(html.indexOf('id="kit"') > html.indexOf('id="chapter-6"'),
    'the kit follows the six chapters');
  assert.ok(html.indexOf('id="kit"') < html.indexOf('id="tailor"'),
    'the kit precedes the ending');
  assert.match(html, /class="section kit"/);
  assert.match(html, /data-island="kit"/);
  assert.match(html, /data-label="The kit"/);
  assert.match(html, /The design system is a base too\./);
  assert.match(html, /Adapt it to your brand, not the other way around\./);
  assert.match(html, /data-preset="arcane"/);
  assert.match(html, /data-kit-tab="colour"/);
  assert.match(html, /id="kit-primary-hue"/);
  assert.match(html, /id="kit-accent-hue"/);
  assert.match(html, /data-typeface="monaspace"/);
  assert.match(html, /data-kit-choice="phosphor"/);
  assert.match(html, /data-radius="soft"/);
  assert.ok(html.includes(`href="${href('/design-system/')}"`));
  /* No second door: the badge, the leader, and the nav studio are gone. */
  assert.doesNotMatch(html, /brand-thread/);
  assert.doesNotMatch(html, /brand-trigger/);
  assert.doesNotMatch(html, /brand-panel/);
  assert.doesNotMatch(html, /your-brand/);
  assert.match(html, /data-island="theme"/);
  assert.match(html, /id="top"/);
});

/* The kit specimen is the live icon surface: a kit switch must repaint the
   mock, not only the control tiles. Ten distinct glyphs is the floor. */
test('render: the kit specimen repaints the whole mock', () => {
  const html = renderRoute('home');
  const start = html.indexOf('class="kit-specimen"');
  const end = html.indexOf('class="kit-controls"');
  assert.ok(start !== -1 && end > start, 'the specimen sits before the controls');
  const names = new Set(
    [...html.slice(start, end).matchAll(new RegExp(`#${ICON_KITS.phosphor.sprite}-([a-z0-9-]+)`, 'g'))]
      .map(([, name]) => name)
  );
  assert.ok(names.size >= 10,
    `the specimen carries ${names.size} glyphs; the kit must touch every zone`);
});

/* The model abstraction page is a document, not the story. It must ship every
   roadmap row, every spec link, and no deck markup. */
test('render: the proposal states the decision and hands off the roadmap', () => {
  const html = renderRoute('architecture');
  assert.match(html, /<h1>One boundary\. Every model\.<\/h1>/);
  for (const id of ['why', 'architecture', 'flow', 'considerations']) {
    assert.match(html, new RegExp(`id="${id}"`), `missing section #${id}`);
  }
  assert.doesNotMatch(html, /data-spec=/, 'the roadmap lives on its own route');
  assert.ok(html.includes(`href="${href('/architecture/roadmap/')}"`), 'the proposal links to the roadmap');
  assert.ok(html.includes(`href="${href('/architecture/')}" aria-current="page"`), 'the tree marks the page');
  assert.match(html, /<nav class="docs-trail" aria-label="Breadcrumb">/, 'the document has a breadcrumb');
  assert.match(html, />Docs<\/a>/, 'the trail starts at the docs root');
});

test('render: the roadmap ships every spec and PR', () => {
  const html = renderRoute('architecture-roadmap');
  assert.match(html, /<h1>Every milestone, one green build\.<\/h1>/);
  assert.equal((html.match(/data-milestone="/g) || []).length, 8, 'eight milestones');
  assert.equal((html.match(/data-spec="/g) || []).length, 44, 'forty-four PRs');
  const specs = [...html.matchAll(/data-spec="([A-I]\d+)"/g)].map(([, id]) => id);
  assert.equal(new Set(specs).size, 44, 'each PR appears once');
  assert.match(html, /<th scope="col"[^>]*>Code<\/th>/, 'the roadmap publishes code lines');
  assert.match(html, /<th scope="col"[^>]*>Tests<\/th>/, 'the roadmap publishes test lines');
  assert.equal((html.match(/https:\/\/github\.com\/agentmerlinai\/merlin\/blob\/main\/specs\/provider-abstraction\//g) || []).length,
    44, 'every PR links to its spec');
  const hrefs = [...html.matchAll(/class="arch-pr-link" href="([^"]+)"/g)].map(([, href]) => href);
  assert.equal(new Set(hrefs).size, 44, 'each PR has its own spec link');
  for (let order = 1; order <= 8; order += 1) {
    assert.match(html, new RegExp(`id="milestone-${order}"`), `missing milestone ${order}`);
    assert.match(html, new RegExp(`href="#milestone-${order}"`), `missing rail link ${order}`);
  }
  for (const id of ['roadmap', 'agreement']) {
    assert.match(html, new RegExp(`id="${id}"`), `missing section #${id}`);
  }
  assert.match(html, /class="section section--flow"/, 'the document uses the shared section shell');
  assert.doesNotMatch(html, /data-story-stage=|data-story-beat=/, 'the delivery page is not the deck');
});

/* The roadmap is one thread: each PR names what it needs and what it leaves,
   and every name is a jump to that row. The milestone card closes the loop with
   the entry need the next milestone waits on. */
test('render: the roadmap reads as one thread', () => {
  const html = renderRoute('architecture-roadmap');
  const start = html.indexOf('id="roadmap"');
  const roadmap = html.slice(start, html.indexOf('id="agreement"', start)).replace(/<!-- -->/g, '');
  assert.match(roadmap, /Milestone 3 of 8/, 'the milestone states its place in the plan');
  assert.match(roadmap, /<th scope="col"[^>]*>Still missing<\/th>/, 'the gap has its own column');
  assert.equal((roadmap.match(/class="arch-pr-gap"/g) || []).length, 44, 'every PR names its gap');
  assert.equal((roadmap.match(/class="arch-gate-next"/g) || []).length, 7, 'seven handovers');
  assert.equal((roadmap.match(/>Unlocks</g) || []).length, 7, 'every milestone but the last names its handover');
  assert.equal((roadmap.match(/class="arch-proof-mix"/g) || []).length, 8, 'every milestone names its proof mix');
  assert.match(roadmap, /its proof:\s*unit, protocol, property, or guard/, 'the intro defines the proof vocabulary');

  const rowIds = new Set([...roadmap.matchAll(/id="spec-([A-I]\d+)"/g)].map(([, id]) => id));
  assert.equal(rowIds.size, 44, 'every PR row is a jump target');
  const chips = [...roadmap.matchAll(/href="#spec-([A-I]\d+)"/g)].map(([, id]) => id);
  assert.ok(chips.length > 88, 'needs and owners are links');
  for (const id of chips) assert.ok(rowIds.has(id), `chip target ${id} resolves`);

  const kinds = new Set(['unit', 'protocol', 'property', 'guard']);
  const rows = [...roadmap.matchAll(/<tr data-spec="([A-I]\d+)"[^>]*>([\s\S]*?)<\/tr>/g)];
  for (const [, id, block] of rows) {
    const tags = [...block.matchAll(/class="arch-proof" data-proof="([a-z]+)"/g)].map(([, kind]) => kind);
    assert.ok(tags.length >= 1 && tags.length <= 2, `${id}: one or two proof tags`);
    for (const kind of tags) assert.ok(kinds.has(kind), `${id}: ${kind} is in the vocabulary`);
  }

  /* The checks are the row's own evidence, not a seventh column and not a
     second copy of the row. The strip wraps a native disclosure; its summary
     is the strip's first line and names every check. */
  const details = [...roadmap.matchAll(/<details([^>]*)>([\s\S]*?)<\/details>/g)].map(([, attrs, body]) => ({
    open: /(^|\s)open(?:=|\s|$)/.test(attrs),
    body,
    id: (body.match(/id="(checks-[^"]+)"/) || [])[1],
    label: (body.match(/<summary[^>]*>[\s\S]*?<span>Checks · (\d+)<\/span>/) || [])[1],
    items: (body.match(/<li>/g) || []).length,
  }));
  assert.equal(details.length, 44, 'every PR carries its checks');
  assert.equal(new Set(details.map(({ id }) => id)).size, 44, 'each strip has its own id');
  assert.doesNotMatch(roadmap, /data-table-toggle|data-expand/, 'the native disclosure needs no controller hook');
  for (const detail of details) {
    const spec = specs.get(detail.id?.replace(/^checks-/, ''));
    assert.ok(spec, `${detail.id}: the strip names a spec`);
    assert.equal(detail.open, false, `${spec.id}: the evidence starts closed`);
    assert.equal(detail.label, String(spec.checks.length), `${spec.id}: the summary counts its checks`);
    assert.equal(detail.items, spec.checks.length, `${spec.id}: every check is listed once`);
    assert.match(detail.body, /^<summary[\s\S]*<\/summary>[\s\S]*<div/, `${spec.id}: the summary precedes the evidence`);
  }
  assert.equal((roadmap.match(/class="arch-proof-total"/g) || []).length, 8, 'every milestone counts its checks');
});

/* The docs zone is one shell: a breadcrumb, one tree per route, and exactly
   one current leaf. The hub is the tree's root, so both documents are doors. */
test('render: the docs zone renders one trail and one current leaf', () => {
  const hub = renderRoute('docs');
  const doors = [...hub.matchAll(/class="docs-card"[\s\S]*?<a [^>]*href="([^"]+)"/g)]
    .map(([, link]) => link);
  for (const door of ['/architecture/', '/design-system/']) {
    assert.ok(doors.includes(href(door)), `missing door ${door}`);
  }
  assert.equal((hub.match(/class="docs-card"/g) || []).length, 2, 'two documents, two doors');
  assert.equal((hub.match(/class="docs-journey /g) || []).length, 3, 'three ways in');
  assert.match(hub, /aria-current="page"[^>]*>Docs</, 'the hub is the current page');

  const routes = ['architecture', 'design-system', 'design-system-components-blocks', 'design-system-reference'];
  for (const route of routes) {
    const html = renderRoute(route);
    assert.equal((html.match(/<nav class="docs-tree" aria-label="Documentation">/g) || []).length, 1,
      `${route}: one document tree`);
    const start = html.indexOf('<nav class="docs-tree"');
    const tree = html.slice(start, html.indexOf('</nav>', start));
    const current = [...tree.matchAll(/<a href="([^"]+)" aria-current="page"/g)].map(([, href]) => href);
    assert.equal(current.length, 1, `${route}: one current tree leaf (${current.join(', ')})`);
    assert.equal((html.match(/<nav class="docs-trail" aria-label="Breadcrumb">/g) || []).length, 1,
      `${route}: one breadcrumb`);
  }
  assert.ok(renderRoute('design-system-components-blocks')
    .includes(`href="${href('/design-system/components/blocks/')}" aria-current="page"`));
});

/* One table renderer: every table has a name, and every body cell carries the
   column name that the narrow layout paints above it. */
test('render: every table names itself and its cells', () => {
  const html = renderRoute('architecture') + renderRoute('architecture-roadmap');
  const tables = html.match(/<table [^>]*>/g) || [];
  assert.ok(tables.length >= 17, `expected the document tables, found ${tables.length}`);
  for (const tag of tables) assert.match(tag, /aria-label="[^"]+"/, 'a table lost its name');
  assert.match(html, /<th scope="col"[^>]*>/, 'the header row survives');
  const cells = [...html.matchAll(/<td ([^>]*)>/g)].map(([, attrs]) => attrs);
  assert.ok(cells.length > 0, 'the document has body cells');
  for (const attrs of cells) {
    /* A spanning detail strip has no column, so it carries no column name. */
    if (/colspan/i.test(attrs)) continue;
    assert.match(attrs, /data-label="[^"]+"/, 'a cell lost its column name');
  }
});

/* The specimen is the only table with an authored open pose. A document table
   starts closed, so the roadmap ships 44 summaries and no open strip. */
test('render: a table strip opens only when defaultOpen says so', () => {
  const specimen = renderRoute('design-system-components-table');
  const table = specimen.match(/<table aria-label="Table showcase">([\s\S]*?)<\/table>/);
  assert.ok(table, 'the table specimen renders');
  const details = [...table[1].matchAll(/<details([^>]*)>/g)].map(([, attrs]) => attrs);
  assert.equal(details.length, 1, 'the specimen has one strip');
  assert.match(details[0], /(^|\s)open(?:=|\s|$)/, 'the authored pose opens the specimen');

  const roadmap = renderRoute('architecture-roadmap');
  const start = roadmap.indexOf('id="roadmap"');
  const section = roadmap.slice(start, roadmap.indexOf('id="agreement"', start));
  const strips = [...section.matchAll(/<details([^>]*)>/g)].map(([, attrs]) => attrs);
  assert.equal(strips.length, 44, 'the roadmap ships every strip');
  for (const attrs of strips) assert.doesNotMatch(attrs, /(^|\s)open(?:=|\s|$)/, 'a document strip starts closed');
});

/* `start` moves the list's own number and the visible index together, so a list
   that resumes another list cannot show the wrong count. */
test('render: the numbered list starts where the author says', () => {
  const html = renderRoute('design-system-components-numbered-list');
  const list = html.match(/<ol[^>]*aria-label="NumberedList from four"[^>]*>([\s\S]*?)<\/ol>/);
  assert.ok(list, 'the specimen that resumes a count renders');
  assert.match(list[0].split('>')[0], /start="4"/, 'the native list starts at four');
  const indices = [...list[1].matchAll(/<span[^>]*aria-hidden="true"[^>]*>([^<]+)<\/span>/g)].map(([, text]) => text);
  assert.deepEqual(indices, ['04', '05', '06'], 'the visible index repeats the native order');
  const first = html.match(/<ol[^>]*aria-label="Dependency rules"[^>]*>([\s\S]*?)<\/ol>/);
  assert.ok(first, 'the default list renders');
  assert.match(first[1], /<span[^>]*aria-hidden="true"[^>]*>01<\/span>/, 'a default list starts at one');
});

/* The document tables carry one glyph per row, so the reader can scan by
   concern. The glyph is decorative: the row text alone must still say it. */
test('render: the document tables carry one scan glyph per row', () => {
  const html = renderRoute('architecture');
  const kinds = new Set([
    'cube',
    'shield-check',
    'key',
    'database',
    'coins',
    'file-text',
    'arrow-clockwise',
    'plug',
  ]);
  for (const [label, count] of [
    ['Invariants', 27],
    ['Constraints', 15],
    ['Rejected alternatives', 24],
  ]) {
    const start = html.indexOf(`<table aria-label="${label}">`);
    assert.ok(start !== -1, `${label}: table renders`);
    const block = html.slice(start, html.indexOf('</table>', start));
    const icons = [...block.matchAll(/<svg class="icon"[^>]*>/g)].map(([tag]) => tag);
    assert.equal(icons.length, count, `${label}: one glyph per row`);
    for (const tag of icons) assert.match(tag, /aria-hidden="true"/, `${label}: the glyph is decorative`);
    const names = [...block.matchAll(/data-kit="phosphor" href="#ph-([a-z0-9-]+)"/g)].map(([, name]) => name);
    assert.equal(names.length, count, `${label}: every glyph paints one kit`);
    for (const name of names) assert.ok(kinds.has(name), `${label}: unexpected glyph ${name}`);
    assert.match(block, /<th scope="row"[^>]*>\s*<span class="arch-rule"/, `${label}: the glyph leads the row`);
  }
});

/* The roadmap marks each lane wherever that lane appears: rail, card eyebrow,
   lane card, and PR row. The letter is the axis; the glyph only repeats it. */
test('render: the roadmap marks every lane on every surface', () => {
  const html = renderRoute('architecture-roadmap');
  const glyphs = new Map([
    ['A', 'cube'],
    ['B', 'database'],
    ['C', 'plug'],
    ['D', 'cpu'],
    ['E', 'puzzle-piece'],
    ['F', 'scroll'],
    ['G', 'lightning'],
    ['H', 'git-fork'],
    ['I', 'shield-check'],
  ]);
  const marks = (block) => [...block.matchAll(/data-kit="phosphor" href="#ph-([a-z0-9-]+)"/g)]
    .map(([, name]) => name);

  const railStart = html.indexOf('class="arch-milestone-rail"');
  const rail = html.slice(railStart, html.indexOf('</ol>', railStart));
  assert.deepEqual(marks(rail), [...glyphs.values()], 'the rail marks every lane in order');

  const heads = [...html.matchAll(/<header class="[^"]*arch-milestone-head[^"]*">([\s\S]*?)<\/header>/g)]
    .map(([, block]) => block);
  assert.equal(heads.length, 8, 'eight milestone heads');
  assert.equal(heads.reduce((sum, block) => sum + marks(block).length, 0), 9,
    'each head marks its lanes');
  assert.deepEqual(marks(heads[1]), ['database', 'plug'], 'the parallel milestone shows both lanes');

  const laneHeads = [...html.matchAll(/class="[^"]*arch-lane"[^>]*>([\s\S]*?)<\/header>/g)]
    .map(([, block]) => block);
  assert.equal(laneHeads.length, 2, 'two lane cards');
  for (const block of laneHeads) assert.equal(marks(block).length, 1, 'one glyph per lane card');

  const gates = [...html.matchAll(/<span class="arch-gate">([\s\S]*?)<\/span>/g)]
    .map(([, block]) => marks(block)[0]);
  assert.equal(gates.length, 31, 'eight entry, exit, and proof gates, seven handovers');
  assert.equal(gates.filter((name) => name === 'download-simple').length, 8, 'entry marks inbound');
  assert.equal(gates.filter((name) => name === 'check-circle').length, 8, 'exit marks proof');
  assert.equal(gates.filter((name) => name === 'check').length, 8, 'the proof mix marks how it is shown');
  assert.equal(gates.filter((name) => name === 'arrow-right').length, 7, 'the last milestone hands nothing on');

  const rows = [...html.matchAll(/<tr data-spec="([A-I]\d+)"[^>]*>([\s\S]*?)<\/tr>/g)];
  assert.equal(rows.length, 44, 'forty-four PR rows');
  for (const [, id, block] of rows) {
    assert.deepEqual(marks(block), [glyphs.get(id[0])], `${id}: the glyph names its lane`);
  }
});

/* The runtime rail is one list on one axis. The numbers repeat the order, so
   the list carries the name; the rail and markers are decorative. */
test('render: the runtime rail is one named list with padded markers', () => {
  const html = renderRoute('architecture');
  const start = html.indexOf('arch-flow');
  const block = html.slice(start, html.indexOf('</ol>', start));
  assert.equal((block.match(/<li /g) || []).length, 12, 'twelve runtime stages');
  assert.match(block, /role="list" aria-label="Runtime flow"/, 'the list has one accessible name');
  assert.equal((block.match(/>01</g) || []).length, 1, 'the first marker is padded');
  assert.equal((block.match(/>12</g) || []).length, 1, 'the last marker is padded');
  assert.doesNotMatch(block, /arch-flow-step|arch-flow-num/, 'the page owns no rail markup');
});

/* The section label, the heading, and the lead must each say something new.
   A section titled after its own label reads as a repeat, and the five cards
   stay meaningless unless the lead says they are failures. */
test('render: the boundary section names the split once', () => {
  const html = renderRoute('architecture');
  const start = html.indexOf('id="why"');
  const section = html.slice(start, html.indexOf('id="architecture"', start));
  const eyebrow = /class="eyebrow">[\s\S]*?<\/svg>([^<]*)<\/p>/.exec(section)[1].trim();
  const title = /<h2>([\s\S]*?)<\/h2>/.exec(section)[1].trim();
  assert.notEqual(eyebrow, title, 'the rail label and the heading must differ');
  assert.match(section, /five failures/i, 'the cards must be introduced as failures');
  assert.doesNotMatch(section, /\bvendor\b/i, 'one word per concept: provider');
});

/* A toggle is state, not prose. The visible cell carries a glyph with an
   accessible name; the word itself must never paint in a cell. */
test('render: architecture draws binary facts as state glyphs', () => {
  const html = renderRoute('architecture');
  assert.equal((html.match(/data-binary="on"/g) || []).length, 4, 'four true toggles');
  assert.equal((html.match(/data-binary="off"/g) || []).length, 7, 'seven false toggles');
  assert.match(html, /role="img" aria-label="On, at cache rates"/, 'the billing qualifier and its name survive');
  assert.match(html, /aria-label="Off"/, 'a false toggle keeps a readable name');
  assert.doesNotMatch(html, /<td[^>]*>\s*(?:Yes|No|On|Off)\s*<\/td>/, 'no toggle word paints as a cell value');
});

/* The disclosure root is the surface. A table inside it must not add a second
   one, or the open row and its body read as two unrelated objects. */
test('render: a disclosure owns the table it reveals', () => {
  const html = renderRoute('architecture');
  const rejected = html
    .split('</details>')
    .find((block) => block.includes('aria-label="Rejected alternatives"'));
  assert.ok(rejected, 'the rejected alternatives disclosure renders');
  assert.match(rejected, /<details class="surface-well/, 'the disclosure root is the well');
  assert.equal((rejected.match(/surface-well/g) || []).length, 1, 'one well per disclosure');
  assert.match(rejected, /<summary[\s\S]*?<\/summary>[\s\S]*?<table/, 'the table sits in the body');
});

test('render: the story previews three tiers and catalogs every component', () => {
  const story = renderRoute('design-system');
  assert.match(story, /data-island="lab"/);
  assert.equal((story.match(/class="ds-tier-card /g) || []).length, 3);
  for (const name of ['Blocks', 'Structures', 'Compositions']) {
    assert.match(story, new RegExp(`<h3>${name}</h3>`), `missing ${name} preview`);
  }

  const catalog = renderRoute('design-system-components');
  for (const name of ['Button', 'Badge', 'Input', 'CodeBlock', 'Card', 'Table', 'DefinitionList',
    'NumberedList', 'Rail', 'Disclosure', 'AgentCard']) {
    assert.match(catalog, new RegExp(`<h3>${name}</h3>`), `missing ${name} catalog row`);
  }
  assert.equal((catalog.match(/class="ds-catalog-card /g) || []).length, 11);

  for (const [route, count] of [['design-system-components-blocks', 4],
    ['design-system-components-structures', 6], ['design-system-components-compositions', 1]]) {
    const html = renderRoute(route);
    assert.equal((html.match(/class="ds-catalog-card /g) || []).length, count,
      `${route}: wrong card count`);
    assert.doesNotMatch(html, /class="ds-demo"/, `${route}: specimens live on component pages`);
  }
  const button = renderRoute('design-system-components-button');
  assert.match(button, /<h1>Button<\/h1>/);
  assert.match(button, /class="ds-demo"/, 'the component page renders its specimen');
  assert.match(button, /id="props"/, 'the component page publishes its contract');
});

test('render: design system tells one story and points to the reference', () => {
  const html = renderRoute('design-system');
  const order = ['problem', 'principles', 'approach', 'kit', 'extend', 'next'];
  for (const id of order) assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  for (let i = 1; i < order.length; i += 1) {
    assert.ok(html.indexOf(`id="${order[i - 1]}"`) < html.indexOf(`id="${order[i]}"`),
      `#${order[i - 1]} precedes #${order[i]}`);
  }
  /* The h2 chain is the spine: read only the headings and the story holds. */
  const spine = ['Agent interfaces drift.', 'Six rules, three properties.',
    'Two hues in. One computed sheet out.', 'Blocks, structures, compositions.',
    'Change one owner, not the copy.', 'Every claim here has a gate.'];
  for (let i = 1; i < spine.length; i += 1) {
    assert.ok(html.indexOf(spine[i - 1]) < html.indexOf(spine[i]),
      `missing or misplaced heading: ${spine[i]}`);
  }
  assert.ok(html.includes(`href="${href('/design-system/reference/')}"`), 'the story points to the reference');
  assert.doesNotMatch(html, /<table/, 'token tables leave the landing');
});

test('render: the story sends each principle to its owner', () => {
  const html = renderRoute('design-system');
  for (const link of ['/design-system/reference/values/#tokens', '/design-system/reference/values/#colour',
    '/design-system/reference/values/#accessibility', '/design-system/reference/customize/#overrides',
    '/design-system/components/']) {
    assert.ok(html.includes(`href="${href(link)}"`), `missing principle link ${link}`);
  }
});

test('render: the reference exposes the registries', () => {
  const index = renderRoute('design-system-reference');
  const html = [index, ...REFERENCE_DOMAINS.map(renderRoute)].join('');
  for (const layer of THEME_LAYERS) assert.ok(html.includes(layer), `missing layer ${layer}`);
  for (const axis of Object.values(THEME_AXES)) assert.ok(html.includes(axis), `missing axis ${axis}`);
  for (const id of PACK_KEYS) assert.ok(html.includes(THEME_PACKS[id].label), `missing pack ${id}`);
  for (const id of Object.keys(DESIGN_RULES)) {
    assert.ok(html.includes(id), `missing rule ${id}`);
  }
  /* The index keeps one landing anchor per domain. */
  for (const id of ['values', 'rules', 'seams', 'customize', 'agent', 'operating']) {
    assert.match(index, new RegExp(`id="${id}"`), `missing index anchor #${id}`);
  }
  assert.ok(index.indexOf('id="values"') < index.indexOf('id="rules"'));
  assert.ok(index.indexOf('id="rules"') < index.indexOf('id="seams"'));
  assert.ok(index.indexOf('id="customize"') < index.indexOf('id="operating"'));

  const sections = {
    'design-system-reference-values': ['tokens', 'colour', 'accessibility', 'palettes', 'type', 'kits', 'surfaces'],
    'design-system-reference-rules': ['axes', 'precedence', 'design-rules', 'runtime', 'guards'],
    'design-system-reference-seams': ['extension-points'],
    'design-system-reference-customize': ['customize', 'overrides', 'recipes', 'grid', 'motion', 'component-seams'],
    'design-system-reference-agent': ['agent-workflow', 'agent-guards', 'commands'],
    'design-system-reference-operating': ['limits', 'workflow'],
  };
  for (const [route, ids] of Object.entries(sections)) {
    const page = renderRoute(route);
    for (const id of ids) assert.match(page, new RegExp(`id="${id}"`), `${route}: missing #${id}`);
  }
});

/* The agent page names the commands a reader runs. Each one must be a real
   root script, so the reference cannot drift from package.json. */
test('render: every named command is a root script', () => {
  const html = renderRoute('design-system-reference-agent');
  const { scripts } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../package.json'), 'utf8'));
  const named = new Set([...html.matchAll(/npm run ([a-z][a-z:-]*)/g)].map(([, name]) => name));
  assert.ok(named.size >= 5, `the page names ${named.size} commands`);
  for (const name of named) {
    assert.ok(scripts[name], `npm run ${name} is not a root script`);
  }
});

/* The jump row and the reference rail are hand-written links. Resolve every
   one against the rendered ids so neither can point at a missing block. */
test('render: every in-page anchor resolves', () => {
  for (const route of ROUTES) {
    const html = renderRoute(route);
    const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => id));
    for (const [, href] of html.matchAll(/<a[^>]*href="#([^"]+)"/g)) {
      assert.ok(ids.has(href), `${route}: missing target #${href}`);
    }
  }
});

test('render: unknown routes fail loudly', () => {
  assert.throws(() => renderRoute('missing'), /Unknown route/);
});

/* The ending is the handoff: three doors to the same repo, then the stage.
   Both are promises to the reader, so they are asserted from the prerendered
   document rather than from the component that happens to render them. */
test('render: the ending hands the repo over and names the stage', () => {
  const html = renderRoute('home');
  const close = /<section class="section close"[\s\S]*?<\/section>/.exec(html);
  assert.ok(close, 'the ending is one panel');
  assert.match(close[0], /Yours to break\./, 'the ending names the handover ');
  assert.match(close[0], /href="https:\/\/goatdb\.dev"/, 'the team link opens the site');
  assert.equal((close[0].match(/class="repo-row"/g) || []).length, 7, 'the working copy lists seven files');
  /* The doors are the anchors inside `.end-doors`, whatever class the shared
     button renders. Reading the region, not the component's class names, keeps
     this promise stable when the button's internals change. */
  const doors = /<div class="cta-row end-doors">([\s\S]*?)<\/div>/.exec(close[0]);
  assert.ok(doors, 'the doors sit in one row');
  const links = [...doors[1].matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
    .map(([, href, label]) => ({ href, label: label.replace(/<[^>]+>/g, '').trim() }));
  const base = 'https://github.com/agentmerlinai/merlin';
  assert.deepEqual(links.map((link) => link.href), [base, `${base}/fork`],
    'star and fork both resolve to the project');
  assert.deepEqual(links.map((link) => link.label), ['Star on GitHub', 'Fork it']);
  assert.equal((close[0].match(/rel="noopener"/g) || []).length, 3, 'every door opens safely');
  assert.match(close[0], /pre-alpha and under active development/, 'the stage sets the expectation');
  assert.match(close[0], /GoatDB/, 'the team is named');
  /* The claim states the guarantee, and the invitation answers it: one
     sentence each, so neither buries the doors. */
  assert.match(close[0], /come over to GitHub and lend a hand/, 'the ending asks for help');
  assert.doesNotMatch(close[0], /Deploy today/, 'a second closing row stays gone');
  assert.doesNotMatch(html, /One process\. One box\./, 'the duplicated line stays gone');
});

/* One source for the address: a second copy in a component would drift the day
   the repo moves, and only the reader would notice. */
test('render: the repo address has one source', () => {
  const root = 'apps/web/src';
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(?:tsx?|jsx?|mjs)$/.test(file))
    .filter((file) => !file.endsWith('data/project.ts'));
  for (const file of files) {
    const source = readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(source, /github\.com/, `${file} hardcodes the repo address`);
  }
});

/* One page per component, and one component per page. The route set and the
   kit manifest are two views of one kit, so they must be equal. */
test('render: every kit component has exactly one page', () => {
  const manifest = JSON.parse(readFileSync('packages/ui/kit-manifest.json', 'utf8'));
  const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  const pages = routes
    .filter((route) => route.kind === 'catalog-component')
    .map((route) => route.params.component)
    .sort();
  assert.deepEqual(pages, manifest.components.map((component) => kebab(component.name)).sort());
});
