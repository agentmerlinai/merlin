import { execFile } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, ViteDevServer } from 'vite';
import { diagramOutputPaths } from '@merlin/ui/diagram';
import { surfaceOutputPaths } from '@merlin/surface/compile';
import { generateRouteEntries } from '../../../scripts/route-entries.ts';
import paths from '../merlin.paths.ts';

export const REPO_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
const CLI = join(REPO_ROOT, 'tools/site.ts');
const CONFIG = join(REPO_ROOT, 'apps/web/merlin.config.ts');
const OUTPUTS = new Set([
  ...paths.generated,
  ...diagramOutputPaths({ root: REPO_ROOT, ...paths.diagrams }),
  ...surfaceOutputPaths({ root: REPO_ROOT, ...paths.surfaces }),
  join(REPO_ROOT, paths.math.outDir, 'math.ts'),
]);
/* The manifest the pipeline writes, and the route table that reads it. Both are
   Vite config dependencies: Vite restarts on their writes, so this adapter must
   never restart too. */
export const ROUTE_MANIFEST = paths.targets.routes;
const ROUTE_SOURCE = 'apps/web/routes.ts';
/* chokidar 4 has no glob support. Watch the owning directories and filter
   here, so a new file in a source family is picked up without a config edit. */
export const SOURCES = [
  join(REPO_ROOT, 'packages/theme'),
  join(REPO_ROOT, 'packages/ui'),
  join(REPO_ROOT, 'packages/contracts'),
  join(REPO_ROOT, 'packages/engine'),
  join(REPO_ROOT, 'packages/provider-ts'),
  join(REPO_ROOT, 'packages/provider-merlin'),
  join(REPO_ROOT, 'packages/site'),
  join(REPO_ROOT, 'packages/surface'),
  join(REPO_ROOT, 'package.json'),
  join(REPO_ROOT, 'scripts/icons.ts'),
  join(REPO_ROOT, ROUTE_SOURCE),
  join(REPO_ROOT, 'apps/web/src/docs'),
  join(REPO_ROOT, 'apps/web/src/pages/design-system/component-meta.ts'),
  join(REPO_ROOT, 'apps/web/src/pages/design-system/reference-meta.ts'),
  join(REPO_ROOT, 'apps/web/src/pages/design-system/story-meta.ts'),
  join(REPO_ROOT, 'apps/web/src/pages/surface-meta.ts'),
  join(REPO_ROOT, 'apps/web/src/pages/diagram-meta.ts'),
  join(REPO_ROOT, 'apps/web/src/diagrams/specs'),
  join(REPO_ROOT, 'apps/web/src/pages'),
];

const relative = (file: string) =>
  file.startsWith(`${REPO_ROOT}/`) ? file.slice(REPO_ROOT.length + 1) : file;

function isSource(rel: string) {
  /* A build tree is never an input: packing writes dist/ and would otherwise
     start a regeneration storm. */
  if (rel.includes('/node_modules/') || rel.includes('/dist/') || rel.startsWith('dist/')) return false;
  if (rel === 'package.json' || rel === ROUTE_SOURCE || rel === 'scripts/icons.ts') return true;
  if (rel === 'apps/web/merlin.config.ts') return true;
  if (OUTPUTS.has(rel)) return false;
  if (rel.startsWith('packages/theme/')) return !rel.startsWith('packages/theme/design-system/');
  if (rel.startsWith('packages/ui/')) return true;
  if (rel.startsWith('packages/contracts/') || rel.startsWith('packages/engine/')) return true;
  if (rel.startsWith('packages/provider-ts/')) return true;
  if (rel.startsWith('packages/provider-merlin/')) return !rel.endsWith('model.json');
  if (rel.startsWith('packages/site/')) return !rel.endsWith('model.json');
  if (rel.startsWith('packages/surface/')) return true;
  if (rel.startsWith('apps/web/src/docs/')) return true;
  if (rel.startsWith('apps/web/src/diagrams/specs/')) return true;
  if (rel.startsWith('apps/web/src/pages/')) return !rel.endsWith('.css');
  if (rel.endsWith('/meta.ts') || rel.endsWith('-meta.ts')) return true;
  return false;
}

/* The build check runs in the CLI child, the same way dev regeneration does.
   This adapter never imports the authored plan. */
function checkGenerated(): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    execFile(process.execPath, ['--import', 'tsx', CLI, 'check', '--config', CONFIG], { cwd: REPO_ROOT }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error((stderr || stdout || error.message).trim()));
        return;
      }
      resolvePromise();
    });
  });
}

/* The pipeline runs in a child process. Node caches ESM modules, so an
   in-process build would keep the old registry after a source edit. A fresh
   process is also exactly what `npm run generate` and CI run. */
function regenerate(): Promise<string[]> {
  return new Promise((resolvePromise, reject) => {
    execFile(process.execPath, ['--import', 'tsx', CLI, 'generate', '--json', '--config', CONFIG], { cwd: REPO_ROOT }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error((stderr || stdout || error.message).trim()));
        return;
      }
      const line = stdout.trim().split('\n').at(-1) ?? '';
      try {
        const parsed = JSON.parse(line) as { changed?: string[] };
        resolvePromise(parsed.changed ?? []);
      } catch {
        reject(new Error(`docs pipeline returned no JSON:\n${stdout}\n${stderr}`));
      }
    });
  });
}

/* One adapter: the pipeline stays framework-free. The adapter owns watching,
   debounce, and the HMR decision; the pipeline owns bytes. */
export function docsPipeline(): Plugin {
  let server: ViteDevServer | undefined;
  let timer: NodeJS.Timeout | undefined;
  let running = false;
  let queued = false;

  /* `routes.json` is a Vite config dependency: the config imports `routes.ts`
     for its build inputs. Vite already restarts on a manifest write, so owning
     a second restart here doubled it and raced the regeneration child's write
     against its own `execFile` result. Vite is the one restart owner. */
  const run = async () => {
    if (running) {
      queued = true;
      return;
    }
    running = true;
    try {
      const changed = await regenerate();
      /* A page added since boot has no HTML entry yet. Write it before any
         module patching; the config hook owns the boot-time pass. */
      if (changed.includes(ROUTE_MANIFEST)) generateRouteEntries({ root: REPO_ROOT });
      if (!server || changed.length === 0) return;
      for (const rel of changed) {
        const modules = server.moduleGraph.getModulesByFile(join(REPO_ROOT, rel)) ?? [];
        for (const module of modules) server.moduleGraph.invalidateModule(module);
      }
      /* SSR-only pages have no module to patch. A CSS sheet is handled by
         Vite's own CSS HMR; a JSON or raw change needs a document reload. */
      if (changed.some((rel) => !rel.endsWith('.css'))) {
        server.ws.send({ type: 'full-reload' });
      }
    } catch (error) {
      /* A failed first build must stop dev; a later failure logs and keeps the
         server alive so the next edit can recover. */
      if (!server) throw error;
      server.config.logger.error(`[docs] ${(error as Error).message}`);
    } finally {
      running = false;
      if (queued) {
        queued = false;
        void run();
      }
    }
  };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), 75);
  };

  return {
    name: 'merlin-docs-pipeline',
    /* Dev builds before Vite resolves the page graph, so a clean checkout has
       the model on first request. A production build must not silently repair
       a stale tree: `npm run build` generates first, and this hook checks. */
    async config(_config, env) {
      if (env.command === 'build') {
        await checkGenerated();
        return;
      }
      await run();
      /* A restart caused by an external `npm run generate` runs this hook with
         a manifest Vite already reloaded. Always regenerate the documents so a
         manifest-only change still has its HTML entry. */
      generateRouteEntries({ root: REPO_ROOT });
    },
    configureServer(dev) {
      server = dev;
      dev.watcher.add(SOURCES);
      const onChange = (file: string) => {
        const rel = relative(file);
        if (!isSource(rel)) return;
        if (rel === ROUTE_SOURCE) {
          generateRouteEntries({ root: REPO_ROOT });
          return;
        }
        schedule();
      };
      dev.watcher.on('change', onChange);
      dev.watcher.on('add', onChange);
      dev.watcher.on('unlink', onChange);
    },
  };
}
