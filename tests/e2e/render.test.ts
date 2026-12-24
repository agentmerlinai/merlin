import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { routes } from '../../apps/web/routes.ts';
import { docsEntry } from '../../apps/web/src/data/nav.ts';
import { repo } from '../../apps/web/src/data/project.ts';
import { THEME_AXES, THEME_LAYERS } from '../../packages/theme/axes.ts';
import { PACK_KEYS, THEME_PACKS } from '../../packages/theme/packs/index.ts';
import { DESIGN_RULES } from '../../packages/theme/rules.ts';
import { kebab } from '../../packages/ui/contract.ts';
import {
  DIAGRAM_KINDS,
  DIAGRAM_KIND_IDS,
  DIAGRAM_ROLES,
  DIAGRAM_ROLE_IDS,
  DIAGRAM_SHAPES,
  DIAGRAM_SHAPE_IDS,
} from '../../packages/ui/diagram-contract.ts';
import { GALLERY_IDS } from '../../apps/web/src/pages/diagrams/gallery.ts';
import type { KitManifest } from '../../packages/ui/contract.ts';

/* The build artifact has no declaration file. The render gate tests that built
   module, so the boundary names its one export instead of loading the source. */
const { renderRoute } = (await import('../../dist/server/entry-server.js' as string)) as {
  renderRoute: (id: string) => string;
};
/* The route set is the manifest. A hand list here was a second source of
   truth, and it had already dropped the brands route. */
const ROUTES = routes.filter((route) => route.ssr !== false).map((route) => route.id);
const REFERENCE_DOMAINS = routes
  .filter((route) => route.kind === 'reference-domain')
  .map((route) => route.id);
const href = (path: string): string => `${(process.env.BASE_PATH || '/').replace(/\/+$/, '')}${path}`;

/* A specimen is demo material, not page structure. The Header specimen shows
   every heading level, so a page-level h1 count must ignore it. */
const stripSpecimens = (html: string): string => {
  let result = '';
  let cursor = 0;
  const open = /<div[^>]*data-specimen="[^"]*"[^>]*>/g;
  let match: RegExpExecArray | null;
  while ((match = open.exec(html)) !== null) {
    result += html.slice(cursor, match.index);
    let depth = 1;
    const div = /<\/?div\b[^>]*>/g;
    div.lastIndex = open.lastIndex;
    let tag: RegExpExecArray | null;
    while (depth > 0 && (tag = div.exec(html)) !== null) {
      depth += tag[0].startsWith('</div') ? -1 : 1;
    }
    if (depth > 0) return html; /* unbalanced: keep the page as-is */
    cursor = div.lastIndex;
  }
  return result + html.slice(cursor);
};

test('render: every route is deterministic and complete', () => {
  for (const route of ROUTES) {
    const first = renderRoute(route);
    const second = renderRoute(route);
    assert.equal(first, second, `${route}: render changed between calls`);
    /* Symbols in code blocks are data, not leaked values. */
    const text = first.replace(/<(code|pre)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    assert.ok(!text.includes('undefined'), `${route}: undefined leaked`);
    assert.ok(!text.includes('NaN'), `${route}: NaN leaked`);
    assert.ok(first.includes('<main id="main">'), `${route}: main landmark`);
    const outline = stripSpecimens(first);
    assert.equal((outline.match(/<h1/g) || []).length, 1, `${route}: exactly one h1`);
  }
});

test('render: the process key is derived and mirrors the structure list', () => {
  const html = renderRoute('process');
  assert.match(html, /data-diagram-legend/, 'the key is painted under each frame');
  for (const line of ['Agent work — Behavioral spec', 'Agent work — Milestones → PRs', 'Human work — Spec check', 'Execution · agents (unattended)']) {
    assert.ok(html.includes(line), `the structure list is missing "${line}"`);
  }
  assert.doesNotMatch(html, /Violet nodes are human work/, 'the prose key is gone');
});

test('render: each drawing ships its compiled readings', () => {
  const html = renderRoute('process');
  const figures = (html.match(/data-diagram-figure="/g) || []).length;
  const frames = (html.match(/data-diagram-reading="/g) || []).length;
  assert.ok(figures > 0, 'the route carries a drawing');
  assert.ok(frames >= figures, 'every drawing ships at least one reading');
  assert.doesNotMatch(html, /data-diagram-orientation/);
  /* Each frame names its own structure list, so the hidden copy cannot answer a
     reference meant for the painted one. */
  const ids = [...html.matchAll(/id="(diagram-structure-[^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, frames, 'every frame owns one structure id');
  assert.equal(new Set(ids).size, ids.length, 'the ids are unique');
});

test('render: home promises docs, decks, and live pages through live examples', () => {
  const html = renderRoute('home');
  assert.match(html, /<h1\b[^>]*>[\s\S]*?Make something worth showing\.[\s\S]*?<\/h1>/);
  for (const copy of [
    'A design system built for agents',
    'Build docs sites, presentations, and UI prototypes with your agents.',
    'a design system they can use, shape, and extend',
    'One direction. Many ways to show it.',
    '02 · Diagrams',
    'Draw the system once. Show it everywhere.',
    'Laid out by ELK.',
    'Fully static at build time.',
    'Reflows across screens.',
    'the ELK engine lays out every reading',
    '03 · From idea to experience',
    'Skip the handoff. Experience the idea.',
    'A working experience',
    'Skip the handoff and review the experience itself. The build checks the code behind it.',
    'Star on GitHub',
    'Start with the docs',
    'Documentation site',
    'Presentation',
    'UI/UX prototype',
  ]) {
    assert.ok(html.includes(copy), `home states "${copy}"`);
  }
  assert.ok(!html.includes('Start with an idea. Make it yours.'), 'the old start cards are gone');
  for (const id of ['top', 'usecases', 'diagrams', 'live', 'source']) {
    assert.ok(html.includes(`id="${id}"`), `home has ${id}`);
  }
  assert.ok(html.includes('data-island="mark-orbit"'), 'home mounts the mark orbit');
  assert.ok(html.includes('data-island="use-cases"'), 'home mounts the live use cases');
  assert.ok(html.includes('data-island="live-story"'), 'home mounts the live page story');
  assert.ok(html.includes('role="img"'), 'the hero art is one named image');
  assert.ok(html.includes('href="#merlin-mark-m"'), 'the hero art places the addressable brand mark');
  assert.ok(html.includes('data-illustration-layout="story"'), 'the live section uses the story grammar');
  assert.ok(!html.includes('role="tablist"'), 'the hero is not a tabbed mock');
  const docsDiagrams = [...html.matchAll(/data-diagram-figure="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(docsDiagrams.sort(), ['home-diagrams', 'home-docs-band', 'home-docs-shapes'], 'home renders the diagram proof and the two docs motifs');
  assert.equal((html.match(/data-diagram-presentation="abstract"/g) || []).length, 2, 'every docs drawing uses the abstract presentation');
  assert.equal((html.match(/data-diagram-presentation="standard"/g) || []).length, 1, 'the capability proof uses the standard presentation');
  const docsCode = html.slice(html.indexOf('id="usecases"'), html.indexOf('id="diagrams"'));
  assert.equal((docsCode.match(/data-code-presentation="abstract"/g) || []).length, 2, 'two docs pages show abstract code blocks');
  const liveSection = html.slice(html.indexOf('id="live"'));
  assert.ok(liveSection.includes('data-illustration-layout="story"'), 'the live section renders one story illustration');
  assert.ok(liveSection.includes('Your agent'), 'the story starts with the agent');
  assert.ok(liveSection.includes('A working experience'), 'the story ends with a working experience');
  assert.match(liveSection, /data-art-part="handoff"[^>]*data-art-state="retired"/, 'the mockup handoff is retired');
  assert.ok(liveSection.includes('data-art-link-bypass'), 'the story bypasses the handoff');
  assert.ok(liveSection.includes('aria-label="Your agent builds a working experience directly, bypassing the Markdown, PowerPoint, or Figma mockup handoff."'),
    'the accessible story names each bypassed format');
  assert.ok(!liveSection.includes('data-art-mark'), 'the story carries no timeline marks');
  assert.ok(!liveSection.includes('Inspect page'), 'the story has no interactive control');
  assert.ok(!liveSection.includes('data-component="Table"'), 'the live proof drops the literal workspace table');
  assert.ok(!liveSection.includes('data-code-block'), 'the live proof ships no code block');
  assert.ok(!/lorem|ipsum/i.test(liveSection), 'the live proof uses real system vocabulary');
  const hero = html.slice(html.indexOf('id="top"'), html.indexOf('id="usecases"'));
  assert.ok(hero.includes(`href="${repo.star}"`), 'the hero secondary action links to the repo star page');
  assert.ok(hero.includes('href="#gh-logo"'), 'the repo action carries the GitHub partner mark');
  assert.ok(!hero.includes('data-component="CodeBlock"'), 'the hero shows no code block');
  assert.ok(html.includes('Lorem ipsum'), 'the docs example uses abstract copy');
  assert.ok(!html.includes('data-island="home-lab"'), 'the old laboratory island is gone');
  for (const path of ['/docs/', '/diagrams/', '/design-system/components/diagram/']) {
    assert.ok(html.includes(`href="${href(path)}"`), `home links to ${path}`);
  }
});

test('render: the diagrams guide compiles every gallery drawing', () => {
  const html = renderRoute('diagrams');
  const figures = [...html.matchAll(/data-diagram-figure="([^"]+)"/g)].map((match) => match[1] ?? '').sort();
  assert.deepEqual(figures, [...GALLERY_IDS].sort(), 'the page renders the gallery once each');
  assert.equal((html.match(/data-diagram-presentation="abstract"/g) || []).length, 1, 'one drawing demonstrates abstract presentation');
  assert.equal((html.match(/data-component="CodeBlock"/g) || []).length, 0, 'the guide carries no code block');
  assert.match(html, /data-diagram-structure/, 'every drawing ships its text equivalent');
  assert.match(html, /data-diagram-legend/, 'the derived key paints under the drawing');
  assert.match(html, /data-diagram-stop/, 'a stop marker paints');
  assert.equal((html.match(/data-detail-set/g) ?? []).length, 4, 'the role, shape, and truth drawings own a detail set');
  assert.match(html, /id="vocabulary-figure-detail-neutral"/, 'the role panels are scoped to the figure');
  assert.match(html, /id="rendering-flows-detail-stadium"/, 'the shape panels are scoped to the figure');
  assert.match(html, /id="structure-repeats-detail-card"/, 'the repeat card panel is scoped to the figure');
  assert.match(html, /id="truth-figure-detail-source"/, 'the truth panels are scoped to the figure');
  assert.match(html, /href="#vocabulary-figure-detail-classifier"[^>]*aria-controls="vocabulary-figure-detail-classifier"/, 'tiles declare their controlled panel');
  assert.match(html, /href="#rendering-flows-detail-hexagon"[^>]*aria-controls="rendering-flows-detail-hexagon"/, 'shape tiles declare their controlled panel');
  assert.doesNotMatch(html, /id="vocabulary-roles"/, 'the role table is replaced by the detail panel');
  assert.doesNotMatch(html, /id="vocabulary-shapes"/, 'the shapes table is replaced by contextual panels');
  assert.doesNotMatch(html, /id="vocabulary-kinds"/, 'the kinds table is replaced by contextual notes');
  for (const role of DIAGRAM_ROLE_IDS) {
    assert.ok(html.includes(DIAGRAM_ROLES[role].label), `missing role label ${role}`);
    assert.match(html, new RegExp(`id="vocabulary-figure-detail-${role}"`), `missing role panel ${role}`);
  }
  for (const shape of DIAGRAM_SHAPE_IDS) {
    assert.ok(html.includes(DIAGRAM_SHAPES[shape].label), `missing shape label ${shape}`);
    assert.ok(html.includes(DIAGRAM_SHAPES[shape].summary), `missing shape summary ${shape}`);
  }
  for (const kind of DIAGRAM_KIND_IDS) {
    assert.ok(html.includes(DIAGRAM_KINDS[kind].label), `missing kind label ${kind}`);
    assert.ok(html.includes(DIAGRAM_KINDS[kind].summary), `missing kind summary ${kind}`);
  }
  for (const id of ['compiled', 'vocabulary', 'structure', 'rendering', 'truth', 'reference']) {
    assert.match(html, new RegExp(`id="${id}"`), `missing section #${id}`);
  }
});

test('render: the docs zone renders one trail and one current leaf', () => {
  const hub = renderRoute('docs');
  const map = hub.slice(hub.indexOf('id="map"'));
  for (const door of ['/surface/', '/design-system/', '/diagrams/', '/engine/', '/process/', '/batch/']) {
    assert.ok(map.includes(`href="${href(door)}"`), `missing door ${door}`);
  }
  assert.equal((map.match(/data-component="Card"/g) || []).length, 6, 'six documents, six doors');
  const journeys = hub.slice(hub.indexOf('id="journeys"'), hub.indexOf('id="map"'));
  assert.equal((journeys.match(/data-component="Card"/g) || []).length, 5, 'five ways in');
  assert.ok(hub.includes(`href="${docsEntry().href}" aria-current="page">Docs`), 'the header door targets the first docs page');
  assert.ok(!hub.includes('docs-tree-root'), 'the sidebar does not repeat the docs root');
  assert.ok(!hub.includes('aria-label="Breadcrumb"'), 'a lone hub crumb is hidden');

  const routes = ['surface-architecture', 'design-system', 'design-system-components-blocks', 'design-system-reference'];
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

/* A document names its place once. The trail is derived from the manifest; a
   page-level kicker must not restate an ancestor, or the reader sees two
   breadcrumbs and the copies can drift. */
test('render: the trail is the only place that names the ancestry', () => {
  const byId = new Map(routes.map((route) => [route.id, route]));
  const labelsFor = (id: string): string[] => {
    const labels: string[] = [];
    let node = byId.get(id);
    while (node) {
      if (node.nav?.label) labels.push(node.nav.label);
      node = node.nav?.parent ? byId.get(node.nav.parent) : undefined;
    }
    return labels;
  };
  const names = (text: string, label: string): boolean =>
    new RegExp(`\\b${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text);

  for (const route of routes.filter((item) => item.ssr !== false && item.nav)) {
    const html = renderRoute(route.id);
    if (!html.includes('<nav class="docs-trail" aria-label="Breadcrumb">')) continue;
    const labels = labelsFor(route.id);
    const eyebrows = [...html.matchAll(/<p class="eyebrow">([\s\S]*?)<\/p>/g)]
      .map(([, body]) => body.replace(/<[^>]+>/g, '').replace(/<!-- -->/g, '').trim());
    for (const text of eyebrows) {
      const named = labels.filter((label) => names(text, label));
      assert.ok(named.length <= 1,
        `${route.id}: eyebrow "${text}" repeats the trail (${named.join(', ')})`);
    }
  }
});

/* One table renderer: every table has a name, and every body cell carries the
   column name that the narrow layout paints above it. */
test('render: every table names itself and its cells', () => {
  const html = renderRoute('surface-architecture') + renderRoute('surface-milestone');
  const tables = html.match(/<table [^>]*>/g) || [];
  assert.ok(tables.length >= 4, `expected the document tables, found ${tables.length}`);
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
  const first = renderRoute('surface-milestone').match(/<ol[^>]*aria-label="The first demo"[^>]*>([\s\S]*?)<\/ol>/);
  assert.ok(first, 'the default list renders');
  assert.match(first[1], /<span[^>]*aria-hidden="true"[^>]*>01<\/span>/, 'a default list starts at one');
});

test('render: a disclosure owns the table it reveals', () => {
  const html = renderRoute('design-system-components-disclosure');
  const rejected = html
    .split('</details>')
    .find((block) => block.includes('aria-label="Rejected alternatives showcase"'));
  assert.ok(rejected, 'the rejected alternatives disclosure renders');
  assert.match(rejected, /<details class="surface-well/, 'the disclosure root is the well');
  assert.equal((rejected.match(/surface-well/g) || []).length, 1, 'one well per disclosure');
  assert.match(rejected, /<summary[\s\S]*?<\/summary>[\s\S]*?<table/, 'the table sits in the body');
});

test('render: the code block showcase documents the abstract presentation', () => {
  const html = renderRoute('design-system-components-code-block');
  assert.equal((html.match(/data-code-presentation="abstract"/g) || []).length, 1, 'one showcase code block is abstract');
  const block = html.slice(html.indexOf('data-code-presentation="abstract"'));
  assert.ok(block.includes('data-code-token'), 'the abstract code block keeps its token spans');
  assert.ok(block.includes('data-code-text'), 'the abstract code block paints its code text');
  assert.ok(block.includes('lorem'), 'the abstract code block uses placeholder code');
  assert.ok(block.includes('data-line="1"'), 'the abstract code block keeps line numbers');
  assert.ok(!block.includes('data-code-action'), 'the abstract code block paints no actions');
  assert.ok(!block.includes('data-code-kind'), 'the abstract code block carries no bar kinds');
});

test('render: the diagram showcase documents the abstract presentation', () => {
  const html = renderRoute('design-system-components-diagram');
  assert.equal((html.match(/data-diagram-figure="/g) || []).length, 3, 'the showcase paints three compiled readings');
  assert.equal((html.match(/data-diagram-presentation="abstract"/g) || []).length, 1, 'one showcase drawing is abstract');
  const figure = html.slice(html.indexOf('data-diagram-presentation="abstract"'));
  assert.ok(figure.includes('data-diagram-structure'), 'the abstract drawing keeps its structure list');
  assert.ok(figure.includes('Abstract presentation keeps'), 'the abstract drawing keeps its caller caption');
});

test('render: the story previews four tiers and catalogs every component', () => {
  const story = renderRoute('design-system');
  assert.match(story, /data-island="lab"/);
  const kit = story.slice(story.indexOf('id="kit"'), story.indexOf('id="extend"'));
  assert.equal((kit.match(/id="kit-/g) || []).length, 4);
  for (const name of ['Blocks', 'Structures', 'Compositions', 'Page']) {
    assert.match(story, new RegExp(`<h3[^>]*>${name}</h3>`), `missing ${name} preview`);
  }

  const catalog = renderRoute('design-system-components');
  for (const name of ['Button', 'Badge', 'Input', 'Select', 'Slider', 'CodeBlock', 'Card', 'Table', 'DefinitionList',
    'NumberedList', 'Rail', 'Disclosure', 'AgentCard', 'Header', 'Prose', 'Callout', 'FeatureGroup',
    'CTAGroup', 'NestedList', 'SearchTrigger', 'Shape', 'Connector', 'WavyArrow', 'Chart', 'Diagram', 'Illustration', 'Inspector', 'TokenRow', 'Surface', 'Tabs', 'Pager']) {
    assert.match(catalog, new RegExp(`<h3[^>]*>${name}</h3>`), `missing ${name} catalog row`);
  }
  assert.equal((catalog.match(/class="surface-card-link"/g) || []).length, 32);

  const cardCounts: Array<[string, number]> = [['design-system-components-blocks', 16],
    ['design-system-components-structures', 6], ['design-system-components-compositions', 4],
    ['design-system-components-page', 6]];
  for (const [route, count] of cardCounts) {
    const html = renderRoute(route);
    assert.equal((html.match(/class="surface-card-link"/g) || []).length, count,
      `${route}: wrong card count`);
    assert.doesNotMatch(html, /class="[^"]*\bds-demo\b/, `${route}: specimens live on component pages`);
  }
  const button = renderRoute('design-system-components-button');
  assert.match(button, new RegExp('<h1[^>]*>[\\s\\S]*?Button[\\s\\S]*?</h1>'), 'the component page titles itself with the component name');
  assert.match(button, /class="[^"]*\bds-demo\b/, 'the component page renders its specimen');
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
    'Two hues in. One computed sheet out.', 'Blocks, structures, compositions, pages.',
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
  const { scripts }: { scripts: Record<string, string> } =
    JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../package.json'), 'utf8'));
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

/* The drawing is the page's index. Every step tile resolves to one panel, every
   panel is reachable, parallel branches of one step share its panel, and the
   panel carries the same node identity (title, icon, role, channel) as the tile
   that opens it. */
function assertStepTilesMatchPanels(route: string, goneIds: readonly string[]) {

  const html = renderRoute(route);
  const attr = (tag: string, name: string): string | null =>
    tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? null;
  const allTiles = [...html.matchAll(/(<div[^>]*data-diagram-node="[^"]+"[^>]*>)(?=.*?<a[^>]*href="#([^"]+)")/gs)]
    .map((match) => ({
      node: attr(match[1] ?? '', 'data-diagram-node') ?? '',
      href: match[2] ?? '',
      role: attr(match[1] ?? '', 'data-diagram-role') ?? '',
      channel: attr(match[1] ?? '', 'data-diagram-channel'),
      icon: attr(match[1] ?? '', 'data-diagram-icon'),
    }));
  const panels = [...html.matchAll(/<[^>]*data-detail-panel[^>]*>/g)]
    .map((match) => ({ at: match.index ?? 0, tag: match[0] }))
    .map(({ at, tag }) => ({ at, tag, id: attr(tag, 'id') ?? '' }));
  const panelById = new Map(panels.map((panel) => [panel.id, panel]));
  const stepTiles = allTiles.filter((tile) => panelById.has(tile.href));
  assert.ok(new Set(allTiles.map((tile) => tile.node)).size >= 12, `the drawing paints ${allTiles.length} step tiles`);
  assert.deepEqual([...panelById.keys()].filter(Boolean).sort(),
    [...new Set(stepTiles.map((tile) => tile.href))].sort(),
    'one panel per distinct step, and none without a tile');
  const nodesByHref = new Map<string, string[]>();
  for (const tile of stepTiles) nodesByHref.set(tile.href, [...(nodesByHref.get(tile.href) ?? []), tile.node]);
  for (const tile of stepTiles) {
    const panel = panelById.get(tile.href);
    assert.ok(panel, `${tile.node}: no panel #${tile.href}`);
    assert.equal(attr(panel.tag, 'data-diagram-role'), tile.role, `${tile.node}: panel role matches the tile`);
    assert.equal(attr(panel.tag, 'data-diagram-channel'), tile.channel, `${tile.node}: panel channel matches the tile`);
    const detailNode = attr(panel.tag, 'data-detail-node');
    assert.ok((nodesByHref.get(tile.href) ?? []).includes(detailNode ?? ''),
      `${tile.node}: panel names a node that links to it (${detailNode ?? 'none'})`);
    const next = panels.map((entry) => entry.at).filter((at) => at > panel.at).sort((a, b) => a - b)[0] ?? html.length;
    const body = html.slice(panel.at, next);
    if (tile.icon !== null) {
      assert.ok(body.includes(`-${tile.icon}"`), `${tile.node}: panel repeats the node icon ${tile.icon}`);
    }
  }
  const sweep = [...new Set(stepTiles
    .filter((tile) => /-detail-step-sweep$/.test(tile.href))
    .map((tile) => tile.node))];
  assert.ok(sweep.length >= 2, 'parallel branches share the gate sweep panel');
  for (const gone of goneIds) {
    assert.ok(!html.includes(`id="${gone}"`), `#${gone} is gone`);
  }
}

test('render: every precommit step tile resolves to one panel with the node identity', () => {
  assertStepTilesMatchPanels('process-precommit-review', ['loop', 'sweep', 'budget']);
});

test('render: the routing story follows the ledger and keeps one visual beat', () => {
  const html = renderRoute('process-precommit-review');
  const map = html.indexOf('id="map"');
  const ledger = html.indexOf('id="ledger"');
  const routing = html.indexOf('id="routing"');
  const guardrails = html.indexOf('id="guardrails"');
  assert.ok(map >= 0 && ledger > map && routing > ledger && guardrails > routing, 'map, then ledger, then routing, then guardrails');
  const routingSection = html.slice(routing, guardrails);
  const header = routingSection.indexOf('data-component="Header"');
  const figure = routingSection.indexOf('data-component="ArtScene"');
  const choose = routingSection.indexOf('Choose where judgment matters.');
  const evidence = routingSection.indexOf('Check the evidence, not the claim.');
  const bound = routingSection.indexOf('Bound the run.');
  assert.ok(header >= 0 && figure > header && choose > figure && evidence > choose && bound > evidence,
    'routing copy, figure, then the three-part story');
  assert.doesNotMatch(routingSection, /data-component="Disclosure"/, 'the story is not hidden in disclosures');
  assert.match(routingSection, /The right model for the job\./);
  assert.match(routingSection, /6 models rotated across reviewers/);
  assert.match(routingSection, /Mercury 3 · default/);
  assert.match(routingSection, /Review group/);
  assert.match(routingSection, /href="\/process\/gates\/"[^>]*>review gates page<\/a>/);
  assert.ok(!routingSection.includes('data-component="FeatureGroup"'), 'the old handoff cards are gone');
  assert.ok(!routingSection.includes('data-component="Callout"'), 'the old callouts are gone');
  assert.ok(!html.includes('id="models"') && !html.includes('id="handoff"'), 'the old model and handoff sections are gone');
});

test('render: guardrails bound the run before the PR bridge', () => {
  const html = renderRoute('process-precommit-review');
  const routing = html.indexOf('id="routing"');
  const guardrails = html.indexOf('id="guardrails"');
  const close = html.indexOf('id="close"');
  assert.ok(routing >= 0 && guardrails > routing && close > guardrails, 'routing, then guardrails, then close');
  const section = html.slice(guardrails, close);
  const header = section.indexOf('data-component="Header"');
  const group = section.indexOf('data-component="FeatureGroup"');
  assert.ok(header >= 0 && group > header, 'guardrails header, then the ruled group');
  assert.match(section, /03 · Guardrails/);
  assert.match(section, /Know when to stop\./);
  for (const title of ['Stop when tests fail.', 'Treat time and cost as signals.', 'Limit review rounds.']) {
    assert.ok(section.includes(title), `guardrail "${title}" is present`);
  }
  assert.match(section, /data-presentation="ruled"/);
  assert.doesNotMatch(section, /data-component="Disclosure"/, 'guardrails are visible, not folded');
  assert.ok(!section.includes('data-component="Callout"'), 'guardrails are not an aside');
});

test('render: the ledger schema follows the map in one hero band', () => {
  const html = renderRoute('process-precommit-review');
  const map = html.indexOf('id="map"');
  const start = html.indexOf('id="ledger"');
  const routing = html.indexOf('id="routing"');
  const end = html.indexOf('id="close"', start);
  assert.ok(map >= 0 && start > map && routing > start && end > start, 'map, then ledger, then routing, then close');
  const section = html.slice(start, end);
  const header = section.indexOf('data-component="Header"');
  const callout = section.indexOf('data-component="Callout"');
  const code = section.indexOf('data-component="CodeBlock"');
  assert.ok(header >= 0 && callout > header, 'the callout sits below the ledger header and lead');
  assert.ok(code > callout, 'the callout sits before the ledger code block');
  assert.match(section, /data-variant="note"/);
  assert.match(section, /Two kinds of ids\./);
  assert.match(section, /stable key/);
  assert.match(section, /never stored on entries\./);
  assert.match(section, /LedgerEntry/);
  assert.match(section, /actionFiles/);
  const pre = section.slice(section.indexOf('<pre'), section.indexOf('</pre>'));
  assert.doesNotMatch(pre, /stable key/, 'the id explainer leaves the code block');
});

test('render: every PR step tile resolves to one panel with the node identity', () => {
  assertStepTilesMatchPanels('process-pr-review', ['pipeline', 'preflight', 'depth', 'compare']);
});

test('render: PR review tells the harness, inputs, exit story before the close', () => {
  const html = renderRoute('process-pr-review');
  const map = html.indexOf('id="map"');
  const harness = html.indexOf('id="harness"');
  const inputs = html.indexOf('id="inputs"');
  const exit = html.indexOf('id="exit"');
  const close = html.indexOf('id="close"');
  assert.ok(map >= 0 && harness > map && inputs > harness && exit > inputs && close > exit,
    'map, then harness, inputs, exit, then close');
  const harnessSection = html.slice(harness, inputs);
  assert.match(harnessSection, /Same gates, two stances\./);
  const figure = harnessSection.indexOf('data-component="ArtScene"');
  const story = harnessSection.indexOf('<h3');
  assert.ok(figure >= 0 && story > figure, 'the harness figure leads the narrative');
  assert.match(harnessSection, /Inside the loop/);
  assert.match(harnessSection, /Outside the snapshot/);
  assert.match(harnessSection, /Reviewer, then fixer/);
  assert.match(harnessSection, /Readonly judge/);
  assert.match(harnessSection, /Perspective/);
  assert.match(harnessSection, /Role/);
  assert.match(harnessSection, /Converged worktree the operator commits/);
  assert.match(harnessSection, /One deterministic report the operator merges from/);
  assert.match(harnessSection, /Different perspectives, shared gates\./);
  assert.match(harnessSection, /Precommit reviews and fixes the live tree with a ledger/);
  assert.match(harnessSection, /PR review independently judges a frozen diff without edits/);
  assert.match(harnessSection, /fixing findings before commit reduces repeat findings and can speed up PR review/);
  assert.match(harnessSection, /href="\/process\/gates\/"[^>]*>review gates page<\/a>/);
  assert.doesNotMatch(harnessSection, /data-component="Disclosure"/, 'the harness story is visible, not folded');
  const inputsSection = html.slice(inputs, exit);
  assert.match(inputsSection, /One snapshot, independent reviews\./);
  assert.match(inputsSection, /data-component="FeatureGroup"/);
  for (const topic of ['Protect the operator.', 'Reduce repeated work.', 'Keep judgments independent.']) {
    assert.ok(inputsSection.includes(topic), `the inputs story explains ${topic}`);
  }
  assert.match(inputsSection, /current branch and working tree in place/);
  assert.match(inputsSection, /reduces duplicated effort and review cost/);
  assert.match(inputsSection, /fetch both refs with Git without checkout/);
  assert.match(inputsSection, /Verify the fetched head against GitHub/);
  assert.match(inputsSection, /Fetch up to five referenced issues when available/);
  assert.match(inputsSection, /pinned range, changed files, and staged diff or an assigned slice/);
  assert.doesNotMatch(inputsSection, /data-component="Disclosure"/, 'the inputs story is visible, not folded');
  assert.doesNotMatch(inputsSection, /data-component="CodeBlock"/, 'the report template leaves the inputs section');
  const exitSection = html.slice(exit, close);
  assert.match(exitSection, /Every ending names its cause\./);
  assert.match(exitSection, /The decision comes first\./);
  assert.match(exitSection, /data-component="Table"/);
  assert.match(exitSection, /data-component="FeatureGroup"/);
  assert.ok(exitSection.indexOf('data-component="FeatureGroup"') < exitSection.indexOf('data-component="Table"'),
    'the verdict rating leads the failure table');
  for (const verdict of ['Approve', 'ApproveWithChanges', 'RequireChanges', 'Skipped']) {
    assert.ok(exitSection.includes(verdict), `the exit story explains the ${verdict} verdict`);
  }
  assert.match(exitSection, /review-artifacts-written/);
  assert.match(exitSection, /blocking findings/);
  assert.doesNotMatch(exitSection, /data-component="Disclosure"/, 'the exit table is visible, not folded');
  const closeSection = html.slice(close);
  assert.match(closeSection, /The decision stays human\./);
  assert.match(closeSection, /Models judge\. Code builds the report\./);
  assert.match(closeSection, /A repeated run can produce different findings/);
  for (const stage of ['Validate and compose', 'Rate and order', 'Render and record', 'Publish one file']) {
    assert.ok(closeSection.includes(stage), `the close section explains ${stage}`);
  }
  assert.match(closeSection, /PR_REVIEW-&lt;number&gt;\.md/);
  assert.match(closeSection, /runtime verification/);
  assert.match(closeSection, /The report is where the operator takes over\./);
  assert.match(closeSection, /reruns the review after any edit/);
  assert.match(closeSection, /Where the workflow stops/);
  assert.match(closeSection, /never edits the tree, never runs a fix loop, and never merges/);
  assert.ok(
    closeSection.indexOf('Models judge') < closeSection.indexOf('How one report is produced') &&
      closeSection.indexOf('How one report is produced') < closeSection.indexOf('The report is where the operator takes over') &&
      closeSection.indexOf('The report is where the operator takes over') < closeSection.indexOf('Where the workflow stops'),
    'the artifact path leads to the human decision',
  );
  assert.doesNotMatch(closeSection, /data-component="Disclosure"/, 'the close is visible, not folded');
});

test('render: unknown routes fail loudly', () => {
  assert.throws(() => renderRoute('missing'), /Unknown route/);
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
  const manifest: KitManifest = JSON.parse(readFileSync('packages/ui/kit-manifest.json', 'utf8'));
  const pages = routes
    .filter((route) => route.kind === 'catalog-component')
    .map((route) => route.params?.component ?? '')
    .sort();
  assert.deepEqual(pages, manifest.components.map((component) => kebab(component.name)).sort());
});
