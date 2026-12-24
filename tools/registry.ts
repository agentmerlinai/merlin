/* The shadcn-compatible registry is generated from the one kit manifest. Its
   items copy the component source; npm stays the canonical versioned package.
   Never hand-edit `registry.json` or `r/*`. This is repo codegen, not a package
   runtime, so it lives in tools. */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kebab, type KitManifest, type ManifestEntry } from '@merlin/ui/contract';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const UI = join(ROOT, 'packages/ui');
const OUT = join(ROOT, 'packages/registry');
const CHECK = process.argv.includes('--check');

type RegistryFile = { path: string; type: string; target: string };
type RegistryItem = {
  name: string;
  type: string;
  title: string;
  description: string;
  relation?: string;
  files: RegistryFile[];
  dependencies: string[];
  registryDependencies: string[];
};

const manifest = JSON.parse(readFileSync(join(UI, 'kit-manifest.json'), 'utf8')) as KitManifest;
const names = new Set(manifest.components.map((component) => kebab(component.name)));

function filesOf(dir: string, name: string): RegistryFile[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return filesOf(path, `${name}/${entry.name}`);
      if (!/\.(?:tsx?|css|json)$/.test(entry.name)) return [];
      return [{
        path: relative(ROOT, path).split('\\').join('/'),
        type: entry.name.endsWith('.css') || entry.name.endsWith('.json') ? 'registry:file' : 'registry:component',
        target: `components/merlin/${name}/${entry.name}`,
      }];
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

function dependenciesOf(files: RegistryFile[]): string[] {
  const found = new Set<string>(['react']);
  for (const file of files) {
    if (!/\.(?:tsx?)$/.test(file.path)) continue;
    const body = readFileSync(join(ROOT, file.path), 'utf8');
    for (const [, specifier] of body.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      if (specifier === undefined || specifier.startsWith('.') || specifier.startsWith('@merlin/')) continue;
      const first = specifier.split('/')[0];
      if (first === undefined) continue;
      const pkg = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : first;
      if (pkg !== 'react-dom' && pkg !== 'react') found.add(pkg);
    }
  }
  return [...found].sort();
}

function componentItem(component: ManifestEntry): RegistryItem {
  const slug = kebab(component.name);
  const dir = join(UI, 'src/components', component.name);
  const files = filesOf(dir, slug);
  const related = (component.contract.docs?.related ?? []).map(kebab).filter((name) => names.has(name));
  return {
    name: slug,
    type: 'registry:ui',
    title: component.name,
    description: component.contract.docs?.when ?? component.name,
    ...(component.contract.relation === undefined ? {} : { relation: component.contract.relation }),
    files,
    dependencies: dependenciesOf(files),
    registryDependencies: ['theme', ...related],
  };
}

const themeFiles = [
  'semantic.css', 'properties.css', 'surfaces.css', 'layout.css', 'measure.css', 'layers.css', 'fonts.css', 'icon-kits.css',
].map((name) => ({
  path: `packages/theme/${name}`,
  type: 'registry:file',
  target: `styles/merlin/${name}`,
}));

const items: RegistryItem[] = [
  {
    name: 'theme',
    type: 'registry:theme',
    title: 'Merlin theme',
    description: 'Semantic tokens, surfaces, layout, layers, fonts, and icon kits.',
    files: themeFiles,
    dependencies: [],
    registryDependencies: [],
  },
  ...manifest.components.map(componentItem),
];

const registry = {
  $schema: 'https://ui.shadcn.com/schema/registry.json',
  name: 'merlin',
  homepage: 'https://agentmerlin.com',
  items,
};

function bodyOf(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

const files = new Map<string, string>([
  [join(OUT, 'registry.json'), bodyOf(registry)],
  ...items.map((item) => [join(OUT, 'r', `${item.name}.json`), bodyOf(item)] as const),
]);

if (CHECK) {
  const stale = [...files].filter(([path, body]) => !existsSync(path) || readFileSync(path, 'utf8') !== body).map(([path]) => relative(ROOT, path));
  if (stale.length > 0) {
    console.error(`registry: stale files:\n${stale.map((file) => `  ${file}`).join('\n')}\nrun npm run generate:registry`);
    process.exitCode = 1;
  } else {
    console.log(`registry: current (${items.length} items)`);
  }
} else {
  rmSync(join(OUT, 'r'), { recursive: true, force: true });
  for (const [path, body] of files) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
  }
  console.log(`registry: wrote ${items.length} items`);
}
