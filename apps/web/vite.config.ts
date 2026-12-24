import { join, resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { routes } from './routes.ts';
import { generateRouteEntries } from '../../scripts/route-entries.ts';
import { devSsr } from '../../scripts/dev-ssr.ts';
import { docsPipeline } from './plugins/docs-pipeline.ts';

const REPO_ROOT = resolve(import.meta.dirname, '../..');

/* Route HTML must exist before Vite resolves its MPA inputs. The hooks below
   replace the old import-time write, so a config import stays pure. Each hook
   wraps the call: Vite hands a hook its own argument, and `generateRouteEntries`
   takes options. */
function routeEntries(): { name: string; config: () => void; buildStart: () => void; configureServer: () => void } {
  const write = () => { generateRouteEntries({ root: REPO_ROOT }); };
  return {
    name: 'merlin-route-entries',
    config: write,
    buildStart: write,
    configureServer: write,
  };
}

export default defineConfig({
  // Explicit root: every entry point (dev, build, tests, other cwds) must resolve
  // the same files, so the dev server never depends on where it was started.
  root: import.meta.dirname,
  base: process.env.BASE_PATH || '/',
  plugins: [
    react(),
    routeEntries(),
    docsPipeline(),
    devSsr(),
  ],
  build: {
    outDir: '../../dist/client',
    emptyOutDir: true,
    assetsDir: 'assets',
    rolldownOptions: {
      input: Object.fromEntries(
        routes.map((route) => [route.id, join(import.meta.dirname, route.out)])
      ),
    },
  },
  server: {
    fs: {
      allow: ['../..'],
    },
  },
});
