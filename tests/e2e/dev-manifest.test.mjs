/* The contract the fake-server unit test could not prove: a real Vite dev
   server, a real pipeline child, and a route answer. Two triggers — a source
   edit and an external `npm run generate` — must each restart the server once
   and leave `/race/` renderable. A second restart means the pipeline reacted
   to its own manifest write; the tree must stay quiet afterwards. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { createLogger, createServer } from 'vite';
import { REPO_ROOT, SOURCES } from '../../apps/web/plugins/docs-pipeline.ts';
import { createTempRepo } from '../support/temp-repo.mjs';

const exec = promisify(execFile);
const ROUTE = { id: 'race', path: '/race/', out: 'race/index.html' };
const settle = (ms = 1200) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

/* Authored IA is the one manifest input a test can extend without inventing a
   component. Both the document and its journey are required by the pipeline. */
function addRouteSource(root) {
  appendFileSync(
    join(root, 'apps/web/src/docs/plan.mjs'),
    `\nDOCUMENTS.push({ id: '${ROUTE.id}', label: 'Race', lead: 'Race probe.', path: '${ROUTE.path}', kind: 'docs', title: 'Race probe', description: 'Race probe route.' });\n`,
  );
  appendFileSync(
    join(root, 'apps/web/src/docs/journeys.mjs'),
    `\nJOURNEYS.push({ id: 'race-journey', label: 'Race', note: 'Race probe.', steps: ['${ROUTE.id}'] });\n`,
  );
}

async function start(root) {
  const restarts = [];
  const errors = [];
  const base = createLogger('warn', { allowClearScreen: false });
  const logger = {
    ...base,
    info(message, options) {
      if (String(message).includes('server restarted')) restarts.push(message);
      base.info(message, options);
    },
    error(message, options) {
      errors.push(String(message));
      base.error(message, options);
    },
  };
  const server = await createServer({
    configFile: join(root, 'apps/web/vite.config.ts'),
    server: { port: 0, strictPort: true },
    customLogger: logger,
  });
  await server.listen();
  return {
    server,
    url: server.resolvedUrls.local[0].replace(/\/$/, ''),
    restarts: () => restarts.length,
    errors,
  };
}

async function waitForRoute(dev) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const response = await fetch(dev.url + ROUTE.path).catch(() => undefined);
    const body = response ? await response.text().catch(() => '') : '';
    if (response?.status === 200 && body.includes(`data-page="${ROUTE.id}"`) && body.includes('<main id="main">')) {
      return body;
    }
    await settle(200);
  }
  throw new Error(`${ROUTE.path} never rendered; restarts=${dev.restarts()} errors=${dev.errors.join('\n')}`);
}

const manifest = (root) => readFileSync(join(root, 'apps/web/routes.json'), 'utf8');

test('dev: a source edit regenerates the manifest and the new route answers once', async () => {
  const repo = createTempRepo();
  let dev;
  try {
    dev = await start(repo.root);
    assert.equal((await fetch(dev.url + '/')).status, 200, 'the dev server did not boot');
    addRouteSource(repo.root);
    await waitForRoute(dev);
    assert.match(manifest(repo.root), new RegExp(`"id": "${ROUTE.id}"`), 'the pipeline did not write the route');
    assert.ok(existsSync(join(repo.root, 'apps/web', ROUTE.out)), 'the route document is missing');
    /* The pipeline's own manifest write must not look like an external change. */
    await settle();
    assert.equal(dev.restarts(), 1, 'one source edit restarted the server more than once');
    assert.deepEqual(dev.errors, []);
  } finally {
    await dev?.server.close();
    repo.cleanup();
  }
});

test('dev: an external generate writes the manifest, restarts once, and the route answers', async () => {
  const repo = createTempRepo();
  let dev;
  try {
    dev = await start(repo.root);
    /* Mute source notifications so the external generate is the only trigger:
       the config hook must regenerate the documents from Vite's manifest reload. */
    await dev.server.watcher.unwatch(SOURCES.map((path) => join(repo.root, relative(REPO_ROOT, path))));
    addRouteSource(repo.root);
    await exec(process.execPath, [join(repo.root, 'packages/docs-model/cli.mjs'), 'generate'], { cwd: repo.root });
    assert.match(manifest(repo.root), new RegExp(`"id": "${ROUTE.id}"`), 'the external generate did not write the route');
    await waitForRoute(dev);
    await settle();
    assert.equal(dev.restarts(), 1, 'an external manifest write restarted the server more than once');
    assert.deepEqual(dev.errors, []);
  } finally {
    await dev?.server.close();
    repo.cleanup();
  }
});
