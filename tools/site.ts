#!/usr/bin/env node
/* Repo orchestration for the site generator. The published `@merlin/site`
   package is a pure library; this adapter owns the repo paths and the manifest
   builder. `generate` writes; `check` never writes; `report` prints counts. */

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildDiagramArtifacts, checkDiagramArtifacts, pruneDiagramArtifacts } from '@merlin/ui/diagram';
import {
  buildSurfaceArtifacts,
  checkSurfaceArtifacts,
  type RouteRef,
} from '@merlin/surface/compile';
import type { SiteConfig } from '@merlin/site/config';
import type { MerlinFacts } from '@merlin/provider-merlin';
import { buildSiteArtifacts, checkArtifacts, writeArtifacts } from '@merlin/site';
import { kitManifest } from '@merlin/provider-ts';
import { snapshotMatchesSource, workflowDiagramSources } from '@merlin/provider-workflows';
import { repoBundles } from './bundles.ts';

const [, , mode = 'generate', ...args] = process.argv;
const outFlag = args.indexOf('--out');
const configFlag = args.indexOf('--config');
const jsonFlag = args.includes('--json');

const root = resolve(import.meta.dirname, '..');
const configArg = configFlag > -1 ? args[configFlag + 1] : undefined;
const configPath = resolve(root, configArg ?? 'apps/web/merlin.config.ts');
const loaded = (await import(pathToFileURL(configPath).href)) as { default?: SiteConfig };
if (!loaded.default) throw new Error(`site: ${configPath} has no default config`);
const config: SiteConfig = loaded.default;
const manifest = kitManifest();
const bundles = repoBundles(config, manifest, { refreshWorkflow: mode === 'generate' });

function generatedDiagramSpecs(): Map<string, string> {
  const bundle = bundles.find((entry) => entry.provider.id === 'workflows');
  if (bundle === undefined) return new Map();
  return new Map([...workflowDiagramSources(bundle)].map(([name, body]) => [
    `${config.diagrams.specDir}/${name}`,
    body,
  ]));
}

/* Every writer reads the same manifest. This fails loudly if the plan ever
   drops the row, rather than passing `undefined` into a parser. */
function routeBody(files: Map<string, string>): string {
  const body = files.get(config.targets.routes);
  if (body === undefined) throw new Error('site: the plan has no route manifest');
  return body;
}

function fail(lines: string[]): void {
  for (const line of lines) console.error(line);
  process.exitCode = 1;
}

async function diagramArtifacts() {
  return buildDiagramArtifacts({ root: config.root, specDir: config.diagrams.specDir, outDir: config.diagrams.outDir });
}

async function surfaceArtifacts(routes: readonly RouteRef[], diagramIds: string[]) {
  return buildSurfaceArtifacts({
    root: config.root,
    dir: config.surfaces.dir,
    publicDir: config.surfaces.publicDir,
    routes,
    components: manifest.components,
    diagramIds,
  });
}

async function generate(): Promise<void> {
  const { files, model } = buildSiteArtifacts(config, bundles, manifest);
  const specs = generatedDiagramSpecs();
  writeArtifacts(specs, { root: config.root });
  const diagrams = await diagramArtifacts();
  const routes = JSON.parse(routeBody(files)) as RouteRef[];
  /* A surface imports the route manifest through the app's nav module and
     reads the generated model while it evaluates. Write both before the
     surface compile so a new route or model fact is visible to the module
     that names it. The final write is idempotent. */
  const modelBody = files.get(config.targets.model);
  if (modelBody === undefined) throw new Error('site: the plan has no model artifact');
  writeArtifacts(new Map([
    [config.targets.routes, routeBody(files)],
    [config.targets.model, modelBody],
  ]), { root: config.root });
  const surfaces = await surfaceArtifacts(routes, diagrams.ids);
  const all = new Map([...files, ...diagrams.files, ...surfaces.files]);
  if (outFlag > -1) {
    const outDir = args[outFlag + 1];
    if (outDir === undefined) throw new Error('site: --out needs a directory');
    const changed = writeArtifacts(all, { root: config.root, outDir });
    console.log(`wrote ${changed.length} artifacts to ${relative(config.root, resolve(config.root, outDir))}`);
    return;
  }
  const changed = writeArtifacts(all, { root: config.root });
  const removed = pruneDiagramArtifacts(diagrams.files, { root: config.root, outDir: config.diagrams.outDir });
  changed.push(...removed);
  if (jsonFlag) {
    console.log(JSON.stringify({ changed }));
    return;
  }
  console.log(`generated ${all.size} artifacts (${changed.length} changed)`);
  const merlin = model.facts['merlin'] as unknown as MerlinFacts;
  console.log(`model: ${merlin.components.length} components, ${merlin.axes.config.length} axes`);
  console.log(`diagrams: ${diagrams.ids.length} laid out`);
  console.log(`surfaces: ${surfaces.ids.length} compiled`);
}

async function check(): Promise<void> {
  const { files } = buildSiteArtifacts(config, bundles, manifest);
  const specs = generatedDiagramSpecs();
  const diagrams = await diagramArtifacts();
  const routes = JSON.parse(routeBody(files)) as RouteRef[];
  const surfaces = await surfaceArtifacts(routes, diagrams.ids);
  const stale = [
    ...checkArtifacts(files, { root: config.root }),
    ...checkArtifacts(specs, { root: config.root }),
    ...checkDiagramArtifacts(diagrams.files, { root: config.root, outDir: config.diagrams.outDir }),
    ...checkSurfaceArtifacts(surfaces.files, { root: config.root }),
    ...(snapshotMatchesSource() ? [] : ['packages/provider-workflows/workflows.bundle.json']),
  ];
  if (stale.length > 0) {
    fail([
      'generated artifacts are stale. Run `npm run generate`.',
      ...stale.map((file) => `  ${file}`),
    ]);
    return;
  }
  console.log(`generated artifacts are current (${files.size + diagrams.files.size + surfaces.files.size} files)`);
}

function report(): void {
  const { model } = buildSiteArtifacts(config, bundles, manifest);
  const merlin = model.facts['merlin'] as unknown as MerlinFacts;
  const { theme } = merlin;
  console.log(`schema version: ${model.schemaVersion}`);
  console.log(`components: ${merlin.components.length}`);
  console.log(`axes: ${merlin.axes.config.length} config, ${Object.keys(merlin.axes.runtime).length} runtime`);
  console.log(`tokens: ${Object.keys(theme.semanticLight).length} light, ${Object.keys(theme.semanticDark).length} dark`);
  console.log(`component tokens: ${Object.keys(theme.componentSemantic).length}`);
  console.log(`rules: ${Object.keys(merlin.rules).length}`);
  console.log(`packs: ${merlin.packs.length}`);
  console.log(`icon kits: ${merlin.iconKits.length} × ${merlin.icons.canonical.length} glyphs`);
  console.log(`fonts: ${merlin.fonts.families.length} families, ${merlin.fonts.presets.length} presets`);
}

/* Generators may run concurrently (the dev pipeline's trigger and an external
   `npm run generate`). Serialize writes so one process never observes another's
   half-written artifact tree. `check` is read-only and needs no lock. */
async function withGenerateLock(body: () => Promise<void>): Promise<void> {
  const lock = join(root, '.site-generate.lock');
  const started = Date.now();
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      if (Date.now() - started > 60_000) throw new Error('site: timed out waiting for the generate lock');
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 50));
    }
  }
  try {
    writeFileSync(join(lock, 'pid'), String(process.pid));
    await body();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  if (mode === 'generate') await withGenerateLock(generate);
  else if (mode === 'check') await check();
  else if (mode === 'report') report();
  else fail([`unknown mode "${mode}". Use generate, check, or report.`]);
}

await main();
