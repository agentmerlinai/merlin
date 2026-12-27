/* Static build stop point: fill every generated route document with the same
   React tree the live build renders, write the sitemap, and mint the stamp
   last. The site supplies the entry module and the fill rule. */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Route } from './config.ts';
import type { ArtifactStamp } from './artifact.ts';

export type PrerenderConfig = {
  client: string;
  routes: readonly Route[];
  entryServer: string;
  fill: (template: string, appHtml: string, label: string) => string;
  writeArtifact: () => ArtifactStamp;
};

export type PrerenderResult = {
  rendered: number;
  stamp: ArtifactStamp;
};

export async function prerender(config: PrerenderConfig): Promise<PrerenderResult> {
  const loaded = (await import(pathToFileURL(config.entryServer).href)) as {
    renderRoute?: (id: string) => string;
  };
  const renderRoute = loaded.renderRoute;
  if (typeof renderRoute !== 'function') {
    throw new Error(`prerender: ${config.entryServer} does not export renderRoute`);
  }

  let rendered = 0;
  for (const route of config.routes) {
    if (route.ssr === false) continue;
    const file = join(config.client, route.out);
    const template = readFileSync(file, 'utf8');
    writeFileSync(file, config.fill(template, renderRoute(route.id), route.out));
    rendered += 1;
  }

  mkdirSync(config.client, { recursive: true });
  const urls = config.routes
    .filter((route) => route.ssr !== false && !route.redirect)
    .map((route) => `  <url><loc>${route.canonical}</loc></url>`)
    .join('\n');
  writeFileSync(
    join(config.client, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
  );
  /* The stamp is minted last: it describes a complete build, never a partial
     one. Every consumer (preview, tests, deploy check) reads this one file. */
  return { rendered, stamp: config.writeArtifact() };
}
