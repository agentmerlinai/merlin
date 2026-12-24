/* Dev-server contract: every route is server-rendered through the same blocks
   the build uses. No browser here — this is the fast guard; the page contracts
   in pages.test.ts run against the same server with MERLIN_PAGES_TARGET=dev. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import { routes } from '../../apps/web/routes.ts';
import type { Route, RouteKind } from '../../apps/web/routes.ts';
import { DIST } from '../../scripts/serve-dist.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
let vite: ViteDevServer | undefined;
let base: string;

before(async () => {
  vite = await createServer({
    configFile: path.join(ROOT, 'apps/web/vite.config.ts'),
    server: { port: 5198, strictPort: true },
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

/* Dev must deliver the exact payload of the shared SSR entry; the artifact must
   contain that same payload after prerender. Vite moves the entry script into
   <head> at build time, so compare the render string, not a document slice. */
async function payloadFor(route: Route): Promise<string> {
  if (!vite) throw new Error('vite: not started');
  const module = (await vite.ssrLoadModule('/src/entry-server.tsx')) as {
    renderRoute: (id: string) => string;
  };
  return module.renderRoute(route.id);
}

/* One marker per page kind. The route manifest decides which kinds exist, so
   this map cannot fall behind a new page. */
const MARKERS: Partial<Record<RouteKind, string[]>> = {
  home: ['<main id="main">', 'data-component="Header"', 'id="top"'],
  docs: ['<main id="main">', 'data-component="Card"', 'docs-tree'],
  'surface-thesis': ['<main id="main">', 'data-component="Header"'],
  'surface-architecture': ['<main id="main">', 'data-component="Header"'],
  'surface-customization': ['<main id="main">', 'data-component="Header"'],
  'surface-safety': ['<main id="main">', 'data-component="Header"'],
  'surface-integration': ['<main id="main">', 'data-component="Header"'],
  'surface-milestone': ['<main id="main">', 'data-component="Header"'],
  story: ['<main id="main">', 'data-island="lab"'],
  catalog: ['<main id="main">', 'surface-card-link'],
  'catalog-tier': ['<main id="main">', 'surface-card-link'],
  'catalog-component': ['<main id="main">', 'surface-doc-block'],
  reference: ['<main id="main">', 'data-component="Card"'],
  'reference-domain': ['<main id="main">', 'surface-doc-block'],
  brands: ['<main id="main">', 'main'],
};

/* Spec prose legitimately names `undefined` inside a code span. A leak is a
   JavaScript value painted outside prose, so the guard drops code blocks
   before it looks. */
const withoutCode = (html: string): string => html.replace(/<(code|pre)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

test('dev SSR: every route renders the full document', async () => {
  for (const route of routes) {
    const res = await fetch(base + route.path);
    const html = await res.text();
    const prose = withoutCode(html);
    assert.equal(res.status, 200, `${route.id}: status`);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/, `${route.id}: content type`);
    assert.ok(!html.includes('<!--app-html-->'), `${route.id}: outlet left empty`);
    assert.ok(!/\bundefined\b/.test(prose), `${route.id}: undefined leaked`);
    assert.ok(!/\bNaN\b/.test(prose), `${route.id}: NaN leaked`);
    for (const marker of MARKERS[route.kind] ?? ['<main id="main">']) {
      assert.ok(html.includes(marker), `${route.id}: missing ${marker}`);
    }
    assert.match(html, /<symbol id="(?:ph|gh)-/, `${route.id}: sprites not inlaid`);
    assert.ok(html.includes('/@vite/client'), `${route.id}: live reload client missing`);
  }
});

/* The first frame must be styled. A sheet imported by the client module arrives
   after first paint, and that frame renders the unstyled DOM. */
test('dev SSR: every route links its styles from the head', async () => {
  for (const route of routes) {
    const html = await (await fetch(base + route.path)).text();
    const head = html.slice(0, html.indexOf('</head>'));
    for (const href of route.styles) {
      assert.ok(head.includes(`<link rel="stylesheet" href="${href}">`), `${route.id}: missing ${href}`);
    }
  }
});

test('dev SSR: the payload matches the prerendered artifact', { skip: !fs.existsSync(path.join(DIST, 'index.html')) && 'no build' }, async () => {
  for (const route of routes) {
    const dev = await (await fetch(base + route.path)).text();
    const artifact = fs.readFileSync(path.join(DIST, route.out), 'utf8');
    const payload = await payloadFor(route);
    assert.ok(dev.includes(payload), `${route.id}: dev document is missing the shared render`);
    assert.ok(artifact.includes(payload), `${route.id}: artifact differs from the shared render`);
  }
});

test('dev SSR: trailing slash and file name resolve to the same route', async () => {
  const payload = await payloadFor(routes.find((route) => route.id === 'design-system')!);
  for (const pathname of ['/design-system', '/design-system/', '/design-system/index.html']) {
    const html = await (await fetch(base + pathname)).text();
    assert.ok(html.includes(payload), `${pathname}: wrong route rendered`);
  }
});
