/* Static guards for the surface rearchitecture. Each guard states the law it
   protects; a failure names the file and the way out. Guards are added only
   when the tree satisfies them, so the routine gate is always green.

   Run with `npm run check:guards`. */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const SKIP = new Set(['node_modules', 'dist', '.git', 'public']);
const TEXT = /\.(?:mjs|cjs|js|ts|tsx|json|css|md)$/;

function files(directory: string, out: string[] = []): string[] {
  for (const name of readdirSync(directory)) {
    if (SKIP.has(name)) continue;
    const path = join(directory, name);
    if (statSync(path).isDirectory()) files(path, out);
    else if (TEXT.test(name)) out.push(path);
  }
  return out;
}

const rootFiles = files(ROOT);
const rel = (path: string): string => relative(ROOT, path);

function importProblems(): string[] {
  return rootFiles.flatMap((path) => {
    if (rel(path) === 'scripts/guards.ts') return [];
    const body = readFileSync(path, 'utf8');
    const imported = /(?:from|import)\s*\(?\s*['"]@json-render\//.test(body);
    return imported ? [`${rel(path)}: imports @json-render`] : [];
  });
}

function surfaceModuleProblems(): string[] {
  const dirs = ['packages/surface', 'apps/web/src/pages'];
  return dirs.flatMap((dir) =>
    files(join(ROOT, dir))
      .filter((path) => /\.(?:mjs|cjs|js)$/.test(path))
      .map((path) => `${rel(path)}: JavaScript is not allowed in the surface layer`),
  );
}

/* Authored source, scripts, tests, and tools are TypeScript. A shipped module
   may not stay JS. One exception: stylelint loads plugins with dynamic import,
   so tools/stylelint-merlin keeps its `.mjs` files. */
const TYPED_SOURCE = [
  'packages/theme',
  'packages/ui',
  'packages/contracts',
  'packages/engine',
  'packages/provider-ts',
  'packages/provider-merlin',
  'packages/surface',
  'packages/site',
  'packages/preset-docs',
  'packages/registry',
  'packages/create-merlin',
  'apps/web/src',
  'scripts',
  'tests',
  'tools',
];
const TYPED_SOURCE_EXCEPTIONS = ['tools/stylelint-merlin'];

function typedSourceProblems(): string[] {
  return TYPED_SOURCE.flatMap((dir) => files(join(ROOT, dir)))
    .filter((path) => !TYPED_SOURCE_EXCEPTIONS.some((dir) => rel(path).startsWith(`${dir}/`)))
    .filter((path) => /\.(?:mjs|cjs|js)$/.test(path))
    .map((path) => `${rel(path)}: authored source must be TypeScript`);
}

type PackageManifest = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

function dependencyProblems(): string[] {
  return ['package.json', 'apps/web/package.json', 'packages/surface/package.json'].flatMap((file) => {
    const body = JSON.parse(readFileSync(join(ROOT, file), 'utf8')) as PackageManifest;
    const all = { ...body.dependencies, ...body.devDependencies, ...body.peerDependencies };
    return Object.keys(all)
      .filter((name) => name.startsWith('@json-render/'))
      .map((name) => `${file}: depends on ${name}`);
  });
}

/* The retired model abstraction was a product boundary, not a package. A
   reference in copy, a spec path, or a package name would invite it back. */
const RETIRED: Array<readonly [string, RegExp]> = [
  ['Provider-Abstraction', /Provider-Abstraction/],
  ['provider-abstraction', /provider-abstraction/],
  ['@merlin/ai', /@merlin\/ai/],
  ['model abstraction', /model abstraction/i],
];

function retiredThesisProblems(): string[] {
  return rootFiles.flatMap((path) => {
    if (rel(path) === 'scripts/guards.ts') return [];
    const body = readFileSync(path, 'utf8');
    return RETIRED.filter(([, pattern]) => pattern.test(body)).map(([name]) => `${rel(path)}: ${name} is retired`);
  });
}

/* The three layers have one direction. Tokens stay framework-free, the kit
   never imports the app, and a page never reads the token registry. */
function layerProblems(): string[] {
  const problems: string[] = [];
  for (const path of files(join(ROOT, 'packages/theme'))) {
    if (/from\s+['"]react['"]/.test(readFileSync(path, 'utf8'))) problems.push(`${rel(path)}: theme imports React`);
  }
  for (const path of files(join(ROOT, 'packages/ui'))) {
    if (/(?:from|import)\s*\(?\s*['"](?:@merlin\/web|apps\/web)/.test(readFileSync(path, 'utf8'))) {
      problems.push(`${rel(path)}: kit imports the app`);
    }
  }
  for (const path of files(join(ROOT, 'apps/web/src/pages'))) {
    if (/from\s+['"]@merlin\/theme\/tokens/.test(readFileSync(path, 'utf8'))) {
      problems.push(`${rel(path)}: page reads the token registry`);
    }
  }
  for (const path of files(join(ROOT, 'apps/web/src/pages')).filter((file) => file.endsWith('.surface.ts'))) {
    if (/from\s+['"]@merlin\/ui['"]/.test(readFileSync(path, 'utf8'))) {
      problems.push(`${rel(path)}: surface imports the kit`);
    }
  }
  return problems;
}

/* A system package never reads the site. The site supplies data through config;
   a package that imports `apps/**` cannot ship or be adopted alone. */
function packageCouplingProblems(): string[] {
  return files(join(ROOT, 'packages'))
    .filter((path) => !/\.test\.ts$/.test(path))
    .flatMap((path) => {
      const body = readFileSync(path, 'utf8');
      const importsApp = /(?:from|import)\s*\(?\s*['"](?:\.\.\/)+apps\//.test(body);
      const importsWeb = /(?:from|import)\s*\(?\s*['"]@merlin\/web/.test(body);
      return importsApp || importsWeb ? [`${rel(path)}: a system package imports the site`] : [];
    });
}

/* A package is the unit that ships. A relative import that leaves its package
   root cannot be matched by the publish build's rootDir and leaves a dangling
   path in the tarball. */
const RELATIVE_SPECIFIER = /(?:\bfrom|\bimport)\s*\(?\s*['"](\.[^'"]+)['"]/g;

function packageEscapeProblems(): string[] {
  return readdirSync(join(ROOT, 'packages'))
    .map((name) => join(ROOT, 'packages', name))
    .filter((dir) => statSync(dir).isDirectory())
    .flatMap((dir) =>
      files(dir).flatMap((path) => {
        const body = readFileSync(path, 'utf8');
        return [...body.matchAll(RELATIVE_SPECIFIER)].flatMap((match) => {
          const specifier = match[1];
          if (!specifier) return [];
          const target = resolve(dirname(path), specifier);
          return relative(dir, target).startsWith('..')
            ? [`${rel(path)}: import "${specifier}" leaves ${rel(dir)}`]
            : [];
        });
      }),
    );
}

/* A system package never names the site. The adapter supplies paths; a
   hardcoded `apps/` literal would make one consumer the package's contract. */
function packagePathProblems(): string[] {
  return files(join(ROOT, 'packages'))
    .filter((path) => /\.(?:ts|tsx)$/.test(path) && !/\.test\.ts$/.test(path))
    .flatMap((path) => {
      const body = readFileSync(path, 'utf8');
      return /\bapps\//.test(body) ? [`${rel(path)}: a system package names the site`] : [];
    });
}


/* Shared scene primitives sit below Diagram, Illustration, and Chart. A
   consumer imports the scene module; the scene module never imports a
   consumer, so the vocabularies cannot fork. */
function sceneLayerProblems(): string[] {
  const scene = join(ROOT, 'packages/ui/src/internal/scene.tsx');
  const body = readFileSync(scene, 'utf8');
  const problems: string[] = [];
  if (/components\/(?:Diagram|Illustration|Chart)\//.test(body)) {
    problems.push('packages/ui/src/internal/scene.tsx: shared scene imports a figure layer');
  }
  if (/\b(?:SceneTile|SceneKey)\b/.test(body)) {
    problems.push('packages/ui/src/internal/scene.tsx: diagram notation belongs to Diagram, not the shared scene');
  }
  return problems;
}

/* Illustration owns an expressive grammar and shares only lower primitives.
   It never imports diagram roles, tiles, keys, or the diagram contract. */
function illustrationLayerProblems(): string[] {
  const files = [
    'packages/ui/illustration-contract.ts',
    'packages/ui/illustration.ts',
    'packages/ui/src/components/Illustration/Illustration.tsx',
  ];
  const problems: string[] = [];
  for (const rel of files) {
    const body = readFileSync(join(ROOT, rel), 'utf8');
    if (/diagram-contract|diagram-roles|internal\/diagram-scene/.test(body)) {
      problems.push(`${rel}: illustration imports diagram notation`);
    }
    if (/\b(?:SceneTile|SceneKey)\b/.test(body)) {
      problems.push(`${rel}: illustration reuses diagram tiles or keys`);
    }
  }
  return problems;
}

/* Illustration figures are compiled from kit primitives. A page or app island
   never opens a hand-painted shape or path recipe for a process figure. */
function pageArtProblems(): string[] {
  const dir = join(ROOT, 'apps/web/src/pages/process');
  return files(dir)
    .filter((path) => path.endsWith('.tsx'))
    .filter((path) => !path.endsWith('/GroundingIllustration.tsx'))
    .flatMap((path) => {
      const body = readFileSync(path, 'utf8');
      return /<svg\b|<path\b|<rect\b|<circle\b|<ellipse\b|<line\b/.test(body)
        ? [`${rel(path)}: process art is hand-painted instead of compiled`]
        : [];
    });
}

const GUARDS: Array<readonly [string, () => string[]]> = [
  ['@json-render is gone', importProblems],
  ['no package depends on @json-render', dependencyProblems],
  ['the surface layer is TypeScript', surfaceModuleProblems],
  ['authored source is TypeScript', typedSourceProblems],
  ['the retired model abstraction stays retired', retiredThesisProblems],
  ['the three layers point one way', layerProblems],
  ['system packages never import the site', packageCouplingProblems],
  ['system packages never name the site', packagePathProblems],
  ['package code stays inside its package', packageEscapeProblems],
  ['shared scene stays below its figure layers', sceneLayerProblems],
  ['illustration shares only lower primitives', illustrationLayerProblems],
  ['process art is compiled, not hand-painted', pageArtProblems],
];

let failed = false;
for (const [name, check] of GUARDS) {
  const problems = check();
  if (problems.length === 0) continue;
  failed = true;
  console.error(`✗ ${name}`);
  for (const problem of problems) console.error(`  ${problem}`);
}
if (failed) process.exitCode = 1;
else console.log(`guards pass (${GUARDS.length})`);
