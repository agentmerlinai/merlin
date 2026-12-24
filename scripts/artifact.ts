/* The dogfood artifact adapter. The engine owns the stamp; this file names the
   inputs and the routes, which are site facts. */
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createArtifact } from '@merlin/site/artifact';
import { routes } from '../apps/web/routes.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = join(ROOT, 'dist/client');
export const STAMP = join(ROOT, 'dist/artifact.json');
/* Every input that can change a byte of the document, styles, or client graph.
   Tests, guides, and the artifact itself are not inputs. */
export const INPUTS = [
  'package.json',
  'apps/web/src',
  'apps/web/routes.json',
  'apps/web/shell.html',
  'apps/web/vite.config.ts',
  'apps/web/merlin.config.ts',
  'apps/web/merlin.paths.ts',
  'packages/theme',
  'packages/ui/src',
  'packages/ui/kit-manifest.json',
  'packages/surface',
  'packages/contracts',
  'packages/engine',
  'packages/provider-ts',
  'packages/provider-merlin',
  'packages/site',
  'scripts/prerender.ts',
  'scripts/route-entries.ts',
  'scripts/postbuild.ts',
  'scripts/sprites.ts',
];

const artifact = createArtifact({
  root: ROOT,
  dist: DIST,
  stamp: STAMP,
  inputs: INPUTS,
  outputPaths: () => routes.filter((route) => route.ssr !== false).map((route) => route.out),
});

export const {
  fingerprint,
  expectedRoutes,
  buildId,
  read: readArtifact,
  status: artifactStatus,
  describe,
  verify: verifyArtifact,
  label: artifactLabel,
} = artifact;
export const writeArtifact = artifact.write;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'fingerprint') {
    process.stdout.write(`${fingerprint()}\n`);
  } else if (process.argv[2] === 'build') {
    process.stdout.write(`${buildId()}\n`);
  } else {
    const status = artifactStatus();
    if (!status.ok) {
      console.error(describe(status));
      process.exit(1);
    }
    console.log(`artifact: ${artifactLabel(status.stamp)}`);
  }
}
