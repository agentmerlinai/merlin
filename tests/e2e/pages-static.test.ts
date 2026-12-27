/* Page contracts: static group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DIST } from '../../scripts/serve-dist.ts';
import { routes } from '../../apps/web/routes.ts';
import { evaluate, navigate, registerPagesHarness } from '../support/pages-harness.ts';

registerPagesHarness();



async function expectNoJsContent(pathName: string, cardSelector?: string): Promise<void> {
  await navigate(pathName, { scripts: false });
  const selector = JSON.stringify(cardSelector ?? '');
  const probe = await evaluate<{ headings: string[]; cards: number }>(`(() => ({
    headings: [...document.querySelectorAll('main h1')].map((node) => node.textContent?.trim() ?? ''),
    cards: ${selector} ? document.querySelectorAll(${selector}).length : 0,
  }))()`);
  assert.equal(probe.headings.length, 1, `${pathName}: exactly one h1 without JS`);
  assert.ok(probe.headings[0], `${pathName}: a non-empty h1 without JS`);
  if (cardSelector) assert.ok(probe.cards >= 1, `${pathName}: cards render without JS`);
}

test('no JS: every route keeps its content', async () => {
  await expectNoJsContent('/');
  assert.ok(await evaluate<number>('document.querySelectorAll("main a[href]").length') > 0,
    'the home page offers a next step without JS');
  await expectNoJsContent('/design-system/', '#kit a[href^="/design-system/components/"]');
  await expectNoJsContent('/design-system/components/', '#main a.surface-card-link');
  await expectNoJsContent('/design-system/components/blocks/', '#main a.surface-card-link');
  await expectNoJsContent('/design-system/reference/', '#main [data-component="Card"]');
  await expectNoJsContent('/design-system/reference/values/');
  assert.ok(await evaluate<boolean>('document.querySelectorAll("main table").length >= 4'),
    'the reference renders its tables without JS');
  await expectNoJsContent('/design-system/components/button/');
  assert.ok(await evaluate<boolean>('document.querySelectorAll("#props table").length >= 1'),
    'the contract renders without JS');
});



test('built HTML: local assets exist and no undefined/NaN leaked', () => {
  for (const route of routes) {
    if (route.ssr === false) continue;
    const file = route.out;
    const html = fs.readFileSync(path.join(DIST, file), 'utf8');
    /* Symbols in code blocks are data, not leaked values. */
    const text = html.replace(/<(code|pre)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    assert.ok(!text.includes('undefined'), `${file}: undefined in HTML`);
    assert.ok(!text.includes('NaN'), `${file}: NaN in HTML`);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, /<link rel="stylesheet"[^>]*href="\/assets\/[^"]+\.css"/, `${file}: no stylesheet in head`);
    for (const [, url] of html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)) {
      assert.ok(fs.existsSync(path.join(DIST, url)), `${file}: missing ${url}`);
    }
  }
  const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /https:\/\/agentmerlin\.ai\//);
  assert.match(sitemap, /https:\/\/agentmerlin\.ai\/surface\//);
  /* The redirect path is no sitemap entry; its document canonicals the target. */
  assert.doesNotMatch(sitemap, /<loc>https:\/\/agentmerlin\.ai\/docs\/<\/loc>/);
  const redirect = routes.find((route) => route.kind === 'redirect');
  assert.ok(redirect?.redirect, 'the docs redirect route exists');
  const stubHtml = fs.readFileSync(path.join(DIST, redirect.out), 'utf8');
  assert.ok(stubHtml.includes(`<link rel="canonical" href="https://agentmerlin.ai${redirect.redirect}">`),
    'the stub canonicals its target');
  assert.ok(stubHtml.includes(`url=${redirect.redirect}`), 'the stub refreshes to its target');
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/blocks\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/structures\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/compositions\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/reference\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/surface\/architecture\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/components\/button\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/design-system\/reference\/values\/<\/loc>/);
});



test('component CSS: every scoped class on the design-system pages has a rule', () => {
  const css = fs
    .readdirSync(path.join(DIST, 'assets'))
    .filter((name) => name.endsWith('.css'))
    .map((name) => fs.readFileSync(path.join(DIST, 'assets', name), 'utf8'))
    .join('\n');
  for (const file of ['design-system/index.html', 'design-system/components/button/index.html',
    'design-system/reference/values/index.html']) {
    const html = fs.readFileSync(path.join(DIST, file), 'utf8');
    const classes = new Set([...html.matchAll(/(_[a-z]+_[a-z0-9]+_\d+)/g)].map(([, name]) => name));
    assert.ok(classes.size > 0, `${file}: expected component classes, got ${classes.size}`);
    for (const name of classes) assert.ok(css.includes(name), `${file}: missing CSS for .${name}`);
  }
});



/* The model is a build-time fact source. A page that imports it into the
   client graph ships every token value twice; the marker is unique. */
test('bundle: the documentation model stays server-only', () => {
  const code = fs
    .readdirSync(path.join(DIST, 'assets'))
    .filter((name) => name.endsWith('.js'))
    .map((name) => fs.readFileSync(path.join(DIST, 'assets', name), 'utf8'))
    .join('\n');
  assert.ok(!code.includes('schemaVersion'), 'the docs model leaked into a client bundle');
});
