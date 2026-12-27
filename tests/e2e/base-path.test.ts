/* The deployment-prefix contract. Vite serves the site under `base`
   (BASE_PATH); every internal link must carry that prefix, or a subpath
   deployment loses navigation. This boots the dev server with a non-root base
   and asserts the rendered documents link inside the prefix. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import { firstDocument } from '../../apps/web/src/data/nav.ts';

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

test('base path: the root links carry the prefix', async () => {
  assert.ok(base.endsWith('/merlin-preview'), `requests would miss the prefix: ${base}`);
  const html = await (await fetch(`${base}/runtime/`)).text();
  assert.ok(html.includes('href="/merlin-preview/process/"'), 'a tree link is prefixed');
  assert.ok(html.includes(`href="/merlin-preview${firstDocument().href}" aria-current="page"`), 'the Docs door is prefixed and targets the first document');
  assert.ok(html.includes('><span>Docs</span></a>'), 'the Docs door carries its label');
  assert.ok(html.includes('href="/merlin-preview/"'), 'the brand home link is prefixed');
  /* The retired hub path is a stub: its refresh must stay inside the prefix. */
  const stub = await (await fetch(`${base}/docs/`)).text();
  assert.ok(stub.includes('url=/merlin-preview/'), 'the docs redirect refresh is prefixed');
});

test('base path: styles and the entry script load inside the prefix', async () => {
  const html = await (await fetch(`${base}/runtime/`)).text();
  const head = html.slice(0, html.indexOf('</head>'));
  assert.ok(head.includes('<link rel="stylesheet" href="/merlin-preview/src/styles/base.css">'), 'base styles are prefixed');
  assert.ok(html.includes('src="/merlin-preview/@vite/client"'), 'the dev client entry is prefixed');
});
