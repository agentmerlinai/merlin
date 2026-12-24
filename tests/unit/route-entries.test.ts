/* Route documents are the entry point of every page, in dev and in the build.
   These gates hold the contracts a reader depends on: one document per manifest
   route, written from the manifest bytes on disk, a repeat that touches nothing,
   and a shell or route that cannot produce a document failing out loud. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fillRouteDocument, generateRouteEntries, readRoutes } from '../../scripts/route-entries.ts';

const ROOT = resolve(import.meta.dirname, '../..');
/* The production shell, so these gates cover the placeholders the site really
   ships. A broken shell is passed in where the guard is the subject. */
const SHELL = readFileSync(join(ROOT, 'apps/web/shell.html'), 'utf8');

type RouteDoc = {
  id: string;
  nav: null;
  path: string;
  out: string;
  kind: string;
  entry: string;
  styles: string[];
  title: string;
  description: string;
  canonical: string;
};

const route = (id: string, slug: string): RouteDoc => ({
  id,
  nav: null,
  path: `/${slug}/`,
  out: `${slug}/index.html`,
  kind: 'docs',
  entry: `/src/pages/${slug}/client.tsx`,
  styles: ['/src/styles/base.css'],
  title: `${id} title`,
  description: `${id} lead`,
  canonical: `https://agentmerlin.ai/${slug}/`,
});

/* A real tree, not a stub: a shell and a manifest in, documents on disk out. */
function workspace({ shell = SHELL, manifest }: { shell?: string; manifest: RouteDoc[] }): string {
  const dir = mkdtempSync(join(tmpdir(), 'route-entries-'));
  mkdirSync(join(dir, 'apps/web'), { recursive: true });
  writeFileSync(join(dir, 'apps/web/shell.html'), shell);
  writeManifest(dir, manifest);
  return dir;
}
const writeManifest = (dir: string, manifest: RouteDoc[]): void =>
  writeFileSync(join(dir, 'apps/web/routes.json'), `${JSON.stringify(manifest, null, 2)}\n`);
const read = (dir: string, out: string): string => readFileSync(join(dir, 'apps/web', out), 'utf8');

test('route entries: every manifest route gets a document of its own', () => {
  const dir = workspace({ manifest: [route('home', 'index'), route('docs', 'docs')] });
  try {
    generateRouteEntries({ root: dir });
    for (const entry of readRoutes({ root: dir })) {
      const html = read(dir, entry.out);
      assert.ok(html.includes(`<title>${entry.title}</title>`), `${entry.id}: title not filled`);
      assert.ok(html.includes(`data-page="${entry.id}"`), `${entry.id}: page id not stamped`);
      assert.ok(html.includes(`content="${entry.description}"`), `${entry.id}: description not filled`);
      assert.ok(html.includes(`href="${entry.canonical}"`), `${entry.id}: canonical not filled`);
      assert.ok(html.includes(`src="${entry.entry}"`), `${entry.id}: client entry not filled`);
      assert.ok(html.indexOf('rel="stylesheet"') < html.indexOf('</head>'), `${entry.id}: styles not in the head`);
      assert.equal(html.match(/\{\{[A-Z_]+\}\}/g), null, `${entry.id}: an unfilled placeholder shipped`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('route entries: a manifest rewritten after boot reaches the next call', () => {
  const dir = workspace({ manifest: [route('home', 'index')] });
  try {
    generateRouteEntries({ root: dir });
    const added = route('new-page', 'new-page');
    writeManifest(dir, [route('home', 'index'), added]);
    generateRouteEntries({ root: dir });
    assert.ok(read(dir, added.out).includes('data-page="new-page"'), 'a page added after boot has no document');
    const ids = readRoutes({ root: dir }).map((entry) => entry.id);
    assert.ok(ids.includes('home') && ids.includes('new-page'), 'the rewritten table is not the disk table');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('route entries: an unchanged manifest writes nothing', () => {
  const manifest = [route('home', 'index')];
  const dir = workspace({ manifest });
  try {
    generateRouteEntries({ root: dir });
    /* Push the stamp back, so any rewrite — even identical bytes — is visible. */
    const file = join(dir, 'apps/web', manifest[0].out);
    const old = new Date(Date.now() - 60_000);
    utimesSync(file, old, old);
    generateRouteEntries({ root: dir });
    assert.equal(statSync(file).mtime.getTime(), old.getTime(), 'a no-op regeneration dirtied the tree');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('route entries: a shell or route that cannot yield a document fails', () => {
  const noStyles = workspace({ shell: '<html><body><!--app-html--></body></html>', manifest: [route('home', 'index')] });
  const bareRoute = workspace({ manifest: [{ ...route('home', 'index'), styles: [] }] });
  try {
    assert.throws(() => generateRouteEntries({ root: noStyles }), /missing \{\{STYLESHEETS\}\}/);
    assert.throws(() => generateRouteEntries({ root: bareRoute }), /no styles declared/);
    assert.throws(() => fillRouteDocument('<html></html>', '<main></main>', 'docs/index.html'), /outlet/);
  } finally {
    for (const dir of [noStyles, bareRoute]) rmSync(dir, { recursive: true, force: true });
  }
});

/* Two readers of one manifest: the import-time table that Vite and the pages
   use, and the disk read that writes documents. Dev rewrites the JSON in place,
   so a committed drift here means a page with no document. */
/* `config: generateRouteEntries` would hand the hook Vite's own argument, whose
   `root` is the web root. Wiring bugs must fail at the hook, not write
   documents beside the shell. */
test('route entries: an argument that is not a repo root is refused', () => {
  const dir = workspace({ manifest: [route('home', 'index')] });
  try {
    assert.throws(() => generateRouteEntries({ root: join(dir, 'apps/web') }), /not the repo root/);
    // @ts-expect-error root must be a path string, not a number
    assert.throws(() => generateRouteEntries({ root: 5 }), /must be a path string/);
    assert.throws(() => generateRouteEntries({ root: join(dir, 'nowhere') }), /not the repo root/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('route entries: the committed manifest and the imported table agree', async () => {
  const { routes } = await import('../../apps/web/routes.ts');
  assert.deepEqual(readRoutes({ root: ROOT }), routes);
});
