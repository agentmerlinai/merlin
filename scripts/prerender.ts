import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prerender } from '@merlin/site/prerender';
import { routes } from '../apps/web/routes.ts';
import { artifactLabel, writeArtifact } from './artifact.ts';
import { fillRouteDocument } from './route-entries.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const result = await prerender({
  client: join(ROOT, 'dist/client'),
  routes,
  entryServer: join(ROOT, 'dist/server/entry-server.js'),
  fill: fillRouteDocument,
  writeArtifact,
});
console.log(`prerendered ${result.rendered} routes + sitemap`);
console.log(`artifact: ${artifactLabel(result.stamp)}`);
