/* Authored prose and facts may name code, paths, commands, and tokens. None
   of those names may drift. Providers supply the symbol, command, and token
   index for their language; the engine supplies the file check and the scan. */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProviderBundle } from '@merlin/contracts';
import { mergeBundles } from './bundle.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_SOURCE_DIRS = [
  'packages/ui/src',
  'packages/theme',
  'packages/provider-merlin',
  'packages/provider-ts',
  'packages/engine',
  'packages/contracts',
  'packages/surface',
  'packages/site',
  'scripts',
];
export const DEFAULT_TOKEN_DIRS = ['packages/theme', 'packages/ui/src'];
export const DEFAULT_COPY_DIRS: string[] = [];
const SKIP = new Set(['node_modules', 'dist', '.git', 'test-results', 'playwright-report', '.agents', '.chunkhound']);
const EXT = /\.(?:js|mjs|cjs|ts|tsx|css|json|md|txt|py|go|rs|java|kt|toml|yaml|yml|xml|gradle)$/;

export const walk = (dir: string, files: string[] = []): string[] => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const file = join(dir, entry.name);
    if (entry.isDirectory()) walk(file, files);
    else if (EXT.test(entry.name)) files.push(file);
  }
  return files;
};

export type ClaimIndex = {
  readonly symbols: ReadonlySet<string>;
  readonly commands: ReadonlySet<string>;
  readonly commandVerbs: ReadonlySet<string>;
  readonly tokens: ReadonlySet<string>;
};

export type ClaimOptions = {
  root?: string;
  text?: string;
  copy?: string;
  index?: ClaimIndex;
  bundles?: readonly ProviderBundle[];
  sourceDirs?: string[];
  copyDirs?: string[];
  tokenDirs?: string[];
};

const indexes = new Map<string, { files: Set<string>; symbols: Set<string> }>();

const repoFiles = (root: string): Set<string> =>
  new Set(walk(root).map((file) => file.slice(root.length + 1).split(sep).join('/')));

const symbolPattern = /\bexport\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/g;
const namedExportPattern = /\bexport\s*\{([^}]+)\}/g;
const classPattern = /\b(?:class|def|func|type|struct|interface|trait|enum)\s+([A-Za-z_]\w*)/g;

export function symbolsOf(files: readonly string[]): Set<string> {
  const names = new Set<string>();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const [, name] of text.matchAll(symbolPattern)) {
      if (name !== undefined) names.add(name);
    }
    for (const [, block] of text.matchAll(namedExportPattern)) {
      if (block === undefined) continue;
      for (const part of block.split(',')) {
        const name = part.trim().split(/\s+as\s+/).pop();
        if (name !== undefined && /^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
      }
    }
    for (const [, name] of text.matchAll(classPattern)) {
      if (name !== undefined) names.add(name);
    }
  }
  return names;
}

export function declaredTokens(files: readonly string[]): Set<string> {
  const names = new Set<string>();
  for (const file of files) {
    if (!file.endsWith('.css')) continue;
    for (const [, name] of readFileSync(file, 'utf8').matchAll(/(--[a-z0-9][\w-]*)\s*:/g)) {
      if (name !== undefined) names.add(name);
    }
  }
  return names;
}

export function sourcedSymbols(root: string, dirs: readonly string[]): Set<string> {
  const key = `${root}\u0000${dirs.join(',')}`;
  const cached = indexes.get(key);
  if (cached) return cached.symbols;
  const symbols = symbolsOf(dirs.flatMap((dir) => walk(join(root, dir))));
  indexes.set(key, { files: repoFiles(root), symbols });
  return symbols;
}

export function sourcedTokens(root: string, dirs: readonly string[]): Set<string> {
  const key = `${root}\u0000tokens\u0000${dirs.join(',')}`;
  const cached = indexes.get(key);
  if (cached) return new Set(cached.symbols);
  const tokens = declaredTokens(dirs.flatMap((dir) => walk(join(root, dir))));
  indexes.set(key, { files: new Set(), symbols: tokens });
  return tokens;
}

export function claimIndexFrom(bundles: readonly ProviderBundle[]): ClaimIndex {
  const merged = mergeBundles(bundles);
  return {
    symbols: merged.symbols,
    commands: merged.commands,
    commandVerbs: merged.commandVerbs,
    tokens: merged.tokens,
  };
}

const knownPath = (candidate: string, files: Set<string>, root: string): boolean => {
  const clean = candidate.replace(/^\.\//, '');
  if (clean.includes('<')) {
    const prefix = clean.slice(0, clean.indexOf('<')).replace(/\/$/, '');
    return existsSync(join(root, prefix)) || existsSync(join(root, dirname(prefix)));
  }
  if (files.has(clean)) return true;
  if (!clean.includes('/')) return [...files].some((file) => file.endsWith(`/${clean}`));
  return [...files].some((file) => file.endsWith(`/${clean}`));
};

/* A repo path in prose starts at a root directory; a bare name is a root file.
   Any other match is an import specifier or a comment example, not a claim. */
const ROOT_SEGMENT = /^(?:apps|packages|scripts|tests|docs|tools)\//;
const claimablePath = (candidate: string, files: Set<string>): boolean => {
  const clean = candidate.replace(/^\.\//, '');
  return clean.includes('/') ? ROOT_SEGMENT.test(clean) : files.has(clean);
};

const COPY_FILE = /\.(?:tsx?|mjs|py|go|rs|java|md)$/;
const COPY_SKIP = [/(?:^|\/)showcases\//, /(?:^|\/)client\.tsx$/];

export function authoredCopy(root = ROOT, dirs: string[] = DEFAULT_COPY_DIRS): string {
  return dirs
    .flatMap((dir) => walk(join(root, dir)))
    .filter((file) => COPY_FILE.test(file) && !COPY_SKIP.some((skip) => skip.test(file)))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}

const camelCase = (name: string): boolean => /^[a-z][A-Za-z0-9$]*$/.test(name) && /[a-z][A-Z]/.test(name);
const CSS_FUNCTIONS = new Set(['calc', 'var', 'min', 'max', 'clamp', 'color-mix', 'rgb', 'rgba', 'oklch', 'translateX', 'translateY']);

export function defaultIndex(
  root = ROOT,
  { sourceDirs = DEFAULT_SOURCE_DIRS, tokenDirs = DEFAULT_TOKEN_DIRS }: Pick<ClaimOptions, 'sourceDirs' | 'tokenDirs'> = {},
): ClaimIndex {
  return {
    symbols: sourcedSymbols(root, sourceDirs),
    commands: new Set(),
    commandVerbs: new Set(),
    tokens: sourcedTokens(root, tokenDirs),
  };
}

export function claimProblems(options: ClaimOptions = {}): string[] {
  const {
    root = ROOT,
    text = '',
    copy = '',
    index = defaultIndex(root, {
      sourceDirs: options.sourceDirs ?? DEFAULT_SOURCE_DIRS,
      tokenDirs: options.tokenDirs ?? DEFAULT_TOKEN_DIRS,
    }),
    bundles,
  } = options;
  const merged = bundles === undefined ? index : claimIndexFrom(bundles);
  const files = repoFiles(root);
  const source = `${text}\n${copy}`;
  const problems: string[] = [];
  const add = (message: string) => problems.push(message);

  for (const [candidate] of source.matchAll(/\b[\w./-]+\.(?:js|mjs|cjs|ts|tsx|css|json|md|txt)\b/g)) {
    if (!claimablePath(candidate, files)) continue;
    if (!knownPath(candidate, files, root)) add(`path "${candidate}" does not exist`);
  }

  for (const [, span] of source.matchAll(/`([^`]+)`/g)) {
    if (span === undefined) continue;
    const verb = [...merged.commandVerbs].find((candidate) => span === candidate || span.startsWith(`${candidate} `));
    if (verb !== undefined) {
      if (!merged.commands.has(span)) add(`command "${span}" is not registered by a provider`);
      continue;
    }
    if (/^--[a-z0-9][a-z0-9-]*$/.test(span) && !merged.tokens.has(span)) add(`token "${span}" does not resolve`);
    const call = span.match(/^([a-z][\w$]*)\(/);
    const called = call?.[1];
    const name = called !== undefined && !CSS_FUNCTIONS.has(called) ? called : (camelCase(span) ? span : null);
    if (name && !merged.symbols.has(name)) add(`symbol "${name}" is not exported`);
  }

  return problems;
}

export function assertClaims(options: ClaimOptions): void {
  const problems = claimProblems(options);
  if (problems.length > 0) throw new Error(`engine: unresolvable claims:\n${problems.join('\n')}`);
}
