/* The adoption gate: install the packed tarballs into a clean project and use
   the public entries. A tarball that only works inside the monorepo fails here.
   The check covers runtime imports, every published type entry, and the tarball
   manifest itself. */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const TARBALLS = join(ROOT, '.pack/tarballs');
const BIN = join(ROOT, 'node_modules/.bin');
const dir = mkdtempSync(join(tmpdir(), 'merlin-adopt-'));

const PACKAGES = ['theme', 'ui', 'surface', 'contracts', 'engine', 'provider-ts', 'provider-merlin', 'site', 'preset-docs', 'create-merlin'] as const;
const LIBRARIES = PACKAGES.filter((name) => name !== 'create-merlin');

const find = (name: string): string => {
  const prefix = name === 'create-merlin' ? 'create-merlin-' : `merlin-${name}-`;
  const matches = readdirSync(TARBALLS).filter((entry) => entry.startsWith(prefix));
  const [file] = matches;
  if (matches.length !== 1 || !file) throw new Error(`pack-check: ${name} has ${matches.length} tarballs; run npm run pack`);
  return join(TARBALLS, file);
};

const tarballs = Object.fromEntries(PACKAGES.map((name) => [name, find(name)])) as Record<(typeof PACKAGES)[number], string>;

const dependencies: Record<string, string> = {
  '@merlin/theme': `file:${tarballs.theme}`,
  '@merlin/ui': `file:${tarballs.ui}`,
  '@merlin/surface': `file:${tarballs.surface}`,
  '@merlin/contracts': `file:${tarballs.contracts}`,
  '@merlin/engine': `file:${tarballs.engine}`,
  '@merlin/provider-ts': `file:${tarballs['provider-ts']}`,
  '@merlin/provider-merlin': `file:${tarballs['provider-merlin']}`,
  '@merlin/site': `file:${tarballs.site}`,
  '@merlin/preset-docs': `file:${tarballs['preset-docs']}`,
  'create-merlin': `file:${tarballs['create-merlin']}`,
  react: '19.3.1',
  'react-dom': '19.3.1',
  typescript: '5.9.3',
  '@types/node': '^22.20.5',
  '@types/react': '^19.0.0',
  '@types/react-dom': '^19.0.0',
  vite: '8.3.5',
  '@vitejs/plugin-react': '6.1.2',
};

const check = `
import manifest from '@merlin/ui/kit-manifest' with { type: 'json' };
import { computeTheme } from '@merlin/theme/tokens';
import { toDtcg } from '@merlin/theme/dtcg';
import { themeArtifacts } from '@merlin/theme/artifacts';
import { kebab } from '@merlin/ui/contract';
import { MODEL_VERSION } from '@merlin/engine';
import { SURFACE_COMPONENTS } from '@merlin/surface/catalog';
import { buildRoutes } from '@merlin/site/routes';
import { docsPreset } from '@merlin/preset-docs';

const theme = computeTheme();
if (!theme.semanticLight['--text-primary']) throw new Error('theme has no semantic text token');
if (!Object.keys(toDtcg(theme)).length) throw new Error('dtcg is empty');
if (![...themeArtifacts(theme)].length) throw new Error('theme artifacts are empty');
if (kebab('CTAGroup') !== 'cta-group') throw new Error('contract kebab changed shape');
if (MODEL_VERSION < 1) throw new Error('model version is missing');
if (!Object.keys(SURFACE_COMPONENTS).length) throw new Error('surface catalog is empty');
if (!Array.isArray(manifest.components) || manifest.components.length === 0) throw new Error('kit manifest is empty');

const model = { facts: { merlin: { components: [] } } };
const plan = {
  origin: 'https://example.test',
  siteName: 'Fixture',
  home: { id: 'home', path: '/', kind: 'home', title: 'Home', description: 'Home.' },
  docs: { id: 'docs', label: 'Docs', lead: '', path: '/docs/', kind: 'docs', title: 'Docs', description: 'Docs.', children: [] },
  journeys: [],
  kinds: { home: { entry: '/src/home.tsx', styles: ['/src/base.css'] }, docs: { entry: '/src/docs.tsx', styles: ['/src/base.css'] } },
  sections: () => [],
};
if (buildRoutes(model, plan).length !== 2) throw new Error('route build changed shape');
if (typeof docsPreset !== 'function') throw new Error('docs preset is missing');
console.log('adoption: theme, dtcg, artifacts, contract, model, surface, ui, site all resolve');
`;

type PublishedManifest = {
  exports?: Record<string, string | { types?: string; default?: string }>;
};

/* Every published type entry is imported by a consumer with nodenext. This is
   the gate that catches a declaration pointing at a file the tarball omits. */
const typeEntries = (): string[] => {
  const lines: string[] = [];
  for (const name of LIBRARIES.map((item) => `@merlin/${item}`)) {
    const manifest = JSON.parse(readFileSync(join(dir, 'node_modules', name, 'package.json'), 'utf8')) as PublishedManifest;
    for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
      if (subpath.includes('*')) continue;
      const js = typeof target === 'string' ? target.endsWith('.js') : target.default?.endsWith('.js');
      if (!js) continue;
      lines.push(`import '${subpath === '.' ? name : `${name}/${subpath.slice(2)}`}';`);
    }
  }
  return lines.sort();
};

const run = (command: string, args: string[], cwd = ROOT): void => {
  execFileSync(command, args, { cwd, stdio: 'inherit' });
};

/* attw checks every export key as a type entrypoint. CSS, JSON, and asset
   entries have no types; exclude them instead of pretending they are modules. */
const attwExcludes = (name: string): string[] => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'packages', name, 'package.json'), 'utf8')) as {
    exports?: Record<string, string>;
  };
  return Object.entries(manifest.exports ?? {})
    .filter(([key, target]) => key.includes('*') || !/\.(?:ts|tsx|mts|cts)$/.test(target))
    .map(([key]) => key);
};

try {
  writeFileSync(
    join(dir, 'package.json'),
    `${JSON.stringify({ name: 'merlin-adopt-fixture', private: true, type: 'module', dependencies }, null, 2)}\n`,
  );
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--legacy-peer-deps'], dir);
  writeFileSync(join(dir, 'check.mjs'), check);
  run(process.execPath, ['check.mjs'], dir);

  writeFileSync(join(dir, 'entries.ts'), `${typeEntries().join('\n')}\n`);
  writeFileSync(join(dir, 'tsconfig.json'), `${JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      strict: true,
      skipLibCheck: false,
      noEmit: true,
      jsx: 'react-jsx',
      lib: ['ES2022', 'DOM'],
      types: ['node'],
      esModuleInterop: true,
      allowSyntheticDefaultImports: true,
    },
    include: ['entries.ts'],
  }, null, 2)}\n`);
  run(join(dir, 'node_modules/.bin/tsc'), ['--noEmit', '-p', 'tsconfig.json'], dir);

  /* The scaffold bin is a published entry too: run it from the tarball. */
  const scaffold = join(dir, 'scaffold');
  mkdirSync(scaffold, { recursive: true });
  run(join(dir, 'node_modules/.bin/create-merlin'), ['fixture', '--template', 'app'], scaffold);
  for (const file of ['fixture/package.json', 'fixture/src/main.tsx']) {
    if (!existsSync(join(scaffold, file))) throw new Error(`create-merlin: missing ${file}`);
  }

  /* The UI barrel imports CSS modules, so a bare Node import cannot exercise
     it. A minimal Vite build is the runtime adoption check for the kit. */
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), '<div id="root"></div><script type="module" src="/src/main.tsx"></script>\n');
  writeFileSync(join(dir, 'vite.config.ts'), "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ plugins: [react()] });\n");
  writeFileSync(
    join(dir, 'src/main.tsx'),
    "import '@merlin/ui/styles';\nimport { createRoot } from 'react-dom/client';\nimport { Badge } from '@merlin/ui';\ncreateRoot(document.getElementById('root')!).render(<Badge>adoption</Badge>);\n",
  );
  run(join(dir, 'node_modules/.bin/vite'), ['build', '--logLevel', 'warn'], dir);

  for (const name of PACKAGES) {
    const tarball = tarballs[name];
    run(join(BIN, 'publint'), [tarball, '--strict']);
    if (name === 'create-merlin') continue;
    const excludes = attwExcludes(name);
    run(join(BIN, 'attw'), [
      tarball,
      '--profile',
      'esm-only',
      ...(excludes.length > 0 ? ['--exclude-entrypoints', ...excludes] : []),
    ]);
  }
  console.log('adoption: every public entry resolves, every type entry typechecks, and the scaffold runs');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
