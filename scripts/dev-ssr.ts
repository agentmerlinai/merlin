import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { devSsr as createDevSsr } from '@merlin/site/dev-ssr';
import { fillRouteDocument, readRoutes } from './route-entries.ts';
import { inlineSprites } from './sprites.ts';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');

export function devSsr() {
  return createDevSsr({
    web: join(ROOT, 'apps/web'),
    routes: () => readRoutes({ root: ROOT }),
    ssrEntry: '/src/entry-server.tsx',
    fill: fillRouteDocument,
    inlineSprites,
  });
}
