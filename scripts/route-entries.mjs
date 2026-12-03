import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeRoutes } from '../apps/web/routes.mjs';
import { BOOT_SCRIPT } from '../apps/web/src/theme-boot.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = 'apps/web';

const escapeHtml = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

/* Styles must be linked from the head. A sheet imported by the client module
   arrives after first paint, and that frame renders the unstyled DOM. */
function stylesheets(route) {
  if (!route.styles?.length) throw new Error(`${route.id}: no styles declared`);
  return route.styles
    .map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`)
    .join('\n  ');
}

/* A no-op regeneration must not wake the dev watcher or dirty the tree. */
function writeIfChanged(file, body) {
  if (existsSync(file) && readFileSync(file, 'utf8') === body) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body);
}

/* The manifest as the disk holds it right now. A dev process rewrites
   `routes.json` while it runs, so anything that renders or reads route
   documents takes them from the file; the import-time `routes` of
   `apps/web/routes.mjs` stays the source for bundled consumers. */
export function readRoutes({ root = ROOT } = {}) {
  return composeRoutes(JSON.parse(readFileSync(join(root, WEB, 'routes.json'), 'utf8')));
}

/* One shell, one source of truth. Each route gets an HTML entry at its public
   path so Vite dev and the MPA build resolve the same URL the reader sees.
   Returns nothing: Vite reads a truthy return from `configureServer` as a post
   hook, and from `config` as a config patch. */
export function generateRouteEntries(options = {}) {
  const { root = ROOT } = options;
  /* A bare hook wiring hands Vite's own argument here, and its `root` is the web
     root. Refuse instead of writing documents beside the shell. */
  if (typeof root !== 'string') throw new TypeError(`generateRouteEntries: root must be a path string, got ${typeof root}`);
  const web = join(root, WEB);
  const shellPath = join(web, 'shell.html');
  if (!existsSync(shellPath)) throw new Error(`generateRouteEntries: "${root}" is not the repo root (no ${WEB}/shell.html)`);
  const shell = readFileSync(shellPath, 'utf8');
  if (!shell.includes('{{STYLESHEETS}}')) throw new Error(`${shellPath}: missing {{STYLESHEETS}}`);
  const routes = readRoutes({ root });
  for (const route of routes) {
    const html = shell
      .replaceAll('{{PAGE_ID}}', route.id)
      .replaceAll('{{TITLE}}', escapeHtml(route.title))
      .replaceAll('{{DESCRIPTION}}', escapeHtml(route.description))
      .replaceAll('{{CANONICAL}}', escapeHtml(route.canonical))
      .replaceAll('{{ENTRY}}', route.entry)
      .replaceAll('{{STYLESHEETS}}', stylesheets(route))
      .replaceAll('{{THEME_BOOT}}', BOOT_SCRIPT);
    const out = join(web, route.out);
    writeIfChanged(out, html);
  }
}

/* Build prerender, dev SSR, and any future consumer fill the outlet through
   this one rule, so a missing placeholder fails the same way everywhere. */
export function fillRouteDocument(template, appHtml, label) {
  if (!template.includes('<!--app-html-->')) {
    throw new Error(`${label}: missing <!--app-html--> outlet`);
  }
  return template.replace('<!--app-html-->', appHtml);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  generateRouteEntries();
  console.log(`route entries generated: ${readRoutes().map((r) => r.out).join(', ')}`);
}
