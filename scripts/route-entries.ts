import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEntries, fillRouteDocument } from '@merlin/site/entries';
import { composeRoutes, type Route } from '../apps/web/routes.ts';
import { BOOT_SCRIPT } from '../apps/web/src/theme-boot.ts';
import { buildId } from './artifact.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = 'apps/web';

/* The manifest as the disk holds it right now. A dev process rewrites
   `routes.json` while it runs, so anything that renders or reads route
   documents takes them from the file; the import-time `routes` of
   `apps/web/routes.ts` stays the source for bundled consumers. */
export function readRoutes({ root = ROOT }: { root?: string } = {}): Route[] {
  return composeRoutes(JSON.parse(readFileSync(join(root, WEB, 'routes.json'), 'utf8')) as Route[]);
}

/* One shell, one source of truth. Each route gets an HTML entry at its public
   path so Vite dev and the MPA build resolve the same URL the reader sees.
   Returns nothing: Vite reads a truthy return from `configureServer` as a post
   hook, and from `config` as a config patch. */
export function generateRouteEntries({ root = ROOT } = {}) {
  createEntries({
    root,
    web: WEB,
    shell: `${WEB}/shell.html`,
    bootScript: BOOT_SCRIPT,
    routes: () => readRoutes({ root }),
    buildId,
  }).generate();
}

export { fillRouteDocument };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  generateRouteEntries();
  console.log(`route entries generated: ${readRoutes().map((route) => route.out).join(', ')}`);
}
