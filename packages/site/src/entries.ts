/* Route documents are the one place Vite finds an HTML entry. The engine owns
   the shell fill, the stale-entry prune, and the no-op write; the site supplies
   the shell, the boot script, the route table, and the build id. */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Route } from './config.ts';

export type EntryConfig = {
  root: string;
  web: string;
  shell: string;
  bootScript: string;
  routes: () => Route[];
  buildId: () => string;
};

const escapeHtml = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

/* Styles must be linked from the head. A sheet imported by the client module
   arrives after first paint, and that frame renders the unstyled DOM. */
function stylesheets(route: Route): string {
  if (!route.styles.length) throw new Error(`${route.id}: no styles declared`);
  return route.styles
    .map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`)
    .join('\n  ');
}

/* A no-op regeneration must not wake the dev watcher or dirty the tree. */
function writeIfChanged(file: string, body: string): void {
  if (existsSync(file) && readFileSync(file, 'utf8') === body) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body);
}

/* A route that left the manifest must not leave a document behind. Only this
   writer creates a route document at an app path, so every index outside the
   current manifest is stale by construction. */
function pruneStaleEntries(web: string, routes: readonly Route[]): void {
  const current = new Set(routes.map((route) => join(web, route.out)));
  const walk = (dir: string, files: string[] = []): string[] => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'public' || entry.name === 'node_modules') continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path, files);
      else if (entry.name === 'index.html' && !current.has(path)) files.push(path);
    }
    return files;
  };
  for (const file of walk(web)) unlinkSync(file);
  /* Remove the empty route folders a removed page owned, but never the web
     root. A later route can reuse the name. */
  const pruneEmpty = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || ['public', 'node_modules', 'src'].includes(entry.name)) continue;
      const child = join(dir, entry.name);
      pruneEmpty(child);
      if (readdirSync(child).length === 0) rmdirSync(child);
    }
  };
  pruneEmpty(web);
}

/* Build prerender, dev SSR, and any future consumer fill the outlet through
   this one rule, so a missing placeholder fails the same way everywhere. */
export function fillRouteDocument(template: string, appHtml: string, label: string): string {
  if (!template.includes('<!--app-html-->')) {
    throw new Error(`${label}: missing <!--app-html--> outlet`);
  }
  return template.replace('<!--app-html-->', appHtml);
}

export function createEntries(config: EntryConfig) {
  const { root, web: webRel, shell: shellRel, bootScript, routes: routeTable, buildId } = config;

  /* `null` is never a route root. A bare hook wiring hands Vite's own argument
     here, and its `root` is the web root; refuse instead of writing documents
     beside the shell. */
  const generate = (): void => {
    if (typeof root !== 'string') {
      throw new TypeError(`generateRouteEntries: root must be a path string, got ${typeof root}`);
    }
    const web = join(root, webRel);
    const shellPath = join(root, shellRel);
    if (!existsSync(shellPath)) {
      throw new Error(`generateRouteEntries: "${root}" is not the repo root (no ${shellRel})`);
    }
    const shell = readFileSync(shellPath, 'utf8');
    if (!shell.includes('{{STYLESHEETS}}')) throw new Error(`${shellPath}: missing {{STYLESHEETS}}`);
    const routes = routeTable();
    /* Every document states its origin. The id changes only on a commit, so a
       source edit does not rewrite every entry file and restart the dev server. */
    const build = buildId();
    pruneStaleEntries(web, routes);
    for (const route of routes) {
      const html = shell
        .replaceAll('{{BUILD}}', build)
        .replaceAll('{{PAGE_ID}}', route.id)
        .replaceAll('{{PAGE_KIND}}', route.kind)
        .replaceAll('{{TITLE}}', escapeHtml(route.title))
        .replaceAll('{{DESCRIPTION}}', escapeHtml(route.description))
        .replaceAll('{{CANONICAL}}', escapeHtml(route.canonical))
        .replaceAll('{{ENTRY}}', route.entry)
        .replaceAll('{{STYLESHEETS}}', stylesheets(route))
        .replaceAll('{{THEME_BOOT}}', bootScript);
      writeIfChanged(join(web, route.out), html);
    }
  };

  return { generate };
}
