/* The deployment-prefix contract. Vite serves the site under `base`
   (BASE_PATH); every internal link must carry that prefix, or a subpath
   deployment loses navigation. This boots the dev server with a non-root base
   and asserts the rendered documents link inside the prefix. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import { routes } from '../../apps/web/routes.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const PREFIX = '/merlin-preview/';
let vite: ViteDevServer | undefined;
let base: string;

before(async () => {
  vite = await createServer({
    configFile: path.join(ROOT, 'apps/web/vite.config.ts'),
    base: PREFIX,
    server: { port: 5197, strictPort: true },
    logLevel: 'warn',
  });
  await vite.listen();
  const local = vite.resolvedUrls?.local?.[0];
  if (!local) throw new Error('vite: no local URL');
  base = local.replace(/\/$/, '');
});

after(async () => {
  await vite?.close();
});

test('base path: the fetch base already carries the prefix', async () => {
  // Vite bakes `base` into resolvedUrls: without this guard every URL below
  // could silently miss the prefix and still pass.
  assert.ok(base.endsWith('/merlin-preview'), `requests would miss the prefix: ${base}`);
});

test('base path: the root routes render under the prefix', async () => {
  for (const route of ['docs', 'design-system', 'surface']) {
    const id = routes.find((item) => item.id === route);
    if (!id) throw new Error(`${route}: route missing`);
    const res = await fetch(`${base}${id.path}`);
    const html = await res.text();
    assert.equal(res.status, 200, `${route}: status`);
    assert.ok(html.includes('<main id="main">'), `${route}: SSR document missing`);
  }
});

test('base path: the bare prefix, the slash, and queries render home', async () => {
  for (const suffix of ['/', '', '/?x=1', '?x=1']) {
    const res = await fetch(`${base}${suffix}`);
    const html = await res.text();
    assert.equal(res.status, 200, `${suffix || '(bare)'}: status`);
    assert.ok(html.includes('page-hero'), `${suffix || '(bare)'}: not the home route`);
  }
});

test('base path: unprefixed URLs fall through instead of rendering', async () => {
  const origin = new URL(base).origin;
  const res = await fetch(`${origin}/docs/`);
  const html = await res.text();
  assert.equal(res.status, 404, 'unprefixed docs rendered under a prefixed base');
  assert.ok(!html.includes('<main id="main">'), 'unprefixed URL leaked the SSR document');
});

test('base path: header, tree, and cards link inside the prefix', async () => {
  const html = await (await fetch(`${base}/docs/`)).text();
  assert.ok(html.includes('href="/merlin-preview/docs/"'), 'the header Docs door is prefixed');
  assert.ok(html.includes('href="/merlin-preview/"'), 'the brand home link is prefixed');
  assert.ok(html.includes('href="/merlin-preview/surface/"'), 'the docs tree prefixed the surface root');
  assert.ok(html.includes('href="/merlin-preview/design-system/"'), 'the docs tree prefixed the design-system root');
});

test('base path: authored root links are prefixed', async () => {
  const design = await (await fetch(`${base}/design-system/`)).text();
  assert.ok(design.includes('href="/merlin-preview/design-system/components/"'), 'the kit door is prefixed');
  assert.ok(design.includes('href="/merlin-preview/design-system/reference/"'), 'the reference door is prefixed');
});

test('base path: styles and the entry script load inside the prefix', async () => {
  const html = await (await fetch(`${base}/docs/`)).text();
  const head = html.slice(0, html.indexOf('</head>'));
  assert.ok(head.includes('<link rel="stylesheet" href="/merlin-preview/src/styles/base.css">'), 'base styles are prefixed');
  assert.ok(html.includes('src="/merlin-preview/@vite/client"'), 'the dev client entry is prefixed');
});
