/* Page contracts: static group. Harness lives in tests/support/pages-harness.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { TIERS } from '../../apps/web/src/docs/tiers.ts';
import { DIST } from '../../scripts/serve-dist.ts';
import { routes } from '../../apps/web/routes.ts';
import { CATALOG_COUNT, DIST_ONLY, TIER_COUNT, evaluate, navigate, registerPagesHarness } from '../support/pages-harness.ts';

registerPagesHarness();



test('no JS: every route keeps its content', async () => {
  await navigate('/', { scripts: false });
  assert.ok(await evaluate<string | null>('document.querySelector("main h1")?.textContent'), 'the home heading renders without JS');
  assert.ok(await evaluate<number>('document.querySelectorAll("main a[href]").length') > 0,
    'the home page offers a next step without JS');
  await navigate('/design-system/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'A design system agents can change safely.');
  assert.equal(await evaluate<number>('document.querySelectorAll("#kit a[href^=\\"/design-system/components/\\"]:not([href=\\"/design-system/components/\\"])").length'), 4);
  await navigate('/design-system/components/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'Every piece, one level at a time.');
  assert.equal(await evaluate<number>('document.querySelectorAll("#main .page-section__body a.surface-card-link").length'), CATALOG_COUNT);
  const blocks = TIERS.find((tier) => tier.id === 'blocks');
  if (!blocks) throw new Error('blocks tier missing');
  await navigate('/design-system/components/blocks/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), blocks.label);
  assert.equal(await evaluate<number>('document.querySelectorAll("#main a.surface-card-link").length'), TIER_COUNT(blocks.id));
  await navigate('/design-system/reference/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'The sheet, unfolded.');
  assert.equal(await evaluate<number>('document.querySelectorAll("#main [data-component=\'Card\']").length'), 6);
  await navigate('/design-system/reference/values/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'Values');
  assert.ok(await evaluate<boolean>('document.querySelectorAll("main table").length >= 4'),
    'the reference renders its tables without JS');
  await navigate('/design-system/components/button/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'Button');
  assert.ok(await evaluate<boolean>('document.querySelectorAll("#props table").length >= 1'),
    'the contract renders without JS');
  await navigate('/docs/', { scripts: false });
  assert.equal(await evaluate<string | null>('document.querySelector("h1").textContent'), 'Three layers, one discipline.');
  assert.equal(await evaluate<number>('document.querySelectorAll("#map [data-component=\'Card\']").length'), 6);
});



test('built HTML: local assets exist and no undefined/NaN leaked', { skip: DIST_ONLY }, () => {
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
  assert.match(sitemap, /<loc>https:\/\/agentmerlin\.ai\/docs\/<\/loc>/);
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



test('component CSS: every scoped class on the design-system pages has a rule', { skip: DIST_ONLY }, () => {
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
test('bundle: the documentation model stays server-only', { skip: DIST_ONLY }, () => {
  const code = fs
    .readdirSync(path.join(DIST, 'assets'))
    .filter((name) => name.endsWith('.js'))
    .map((name) => fs.readFileSync(path.join(DIST, 'assets', name), 'utf8'))
    .join('\n');
  assert.ok(!code.includes('schemaVersion'), 'the docs model leaked into a client bundle');
});
