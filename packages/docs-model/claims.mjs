/* Authored system prose may name code, paths, commands, and tokens. None of
   those names may drift. This module resolves every named artifact against the
   tree and the generated model; an unresolved claim stops the build. */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const SOURCE_DIRS = ['packages/ui/src', 'packages/theme', 'packages/docs-model', 'scripts'];
const SKIP = new Set(['node_modules', 'dist', '.git', 'test-results', 'playwright-report', '.agents']);
const EXT = /\.(?:js|mjs|cjs|ts|tsx|css|json|md|txt)$/;

const indexes = new Map();

const walk = (dir, files = []) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const file = join(dir, entry.name);
    if (entry.isDirectory()) walk(file, files);
    else if (EXT.test(entry.name)) files.push(file);
  }
  return files;
};

function repoIndex(root) {
  const files = walk(root).map((file) => file.slice(root.length + 1).split(sep).join('/'));
  return { files: new Set(files) };
}

const symbolPattern = /\bexport\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/g;
const namedExportPattern = /\bexport\s*\{([^}]+)\}/g;

function symbolsOf(files) {
  const names = new Set();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const [, name] of text.matchAll(symbolPattern)) names.add(name);
    for (const [, block] of text.matchAll(namedExportPattern)) {
      for (const part of block.split(',')) {
        const name = part.trim().split(/\s+as\s+/).pop();
        if (/^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
      }
    }
  }
  return names;
}

const getIndex = (root) => {
  if (!indexes.has(root)) {
    indexes.set(root, {
      repo: repoIndex(root),
      symbols: symbolsOf(SOURCE_DIRS.flatMap((dir) => walk(join(root, dir)))),
    });
  }
  return indexes.get(root);
};

const knownPath = (candidate, repo, root) => {
  const clean = candidate.replace(/^\.\//, '');
  if (clean.includes('<')) {
    const prefix = clean.slice(0, clean.indexOf('<')).replace(/\/$/, '');
    return existsSync(join(root, prefix)) || existsSync(join(root, dirname(prefix)));
  }
  if (repo.files.has(clean)) return true;
  if (!clean.includes('/')) return [...repo.files].some((file) => file.endsWith(`/${clean}`));
  return [...repo.files].some((file) => file.endsWith(`/${clean}`));
};

/* A repo path in prose starts at the repo root; a bare name is a root file.
   Any other match is an import specifier or a comment example, not a claim. */
const ROOT_SEGMENT = /^(?:apps|packages|scripts|tests|docs)\//;
const claimablePath = (candidate, repo) => {
  const clean = candidate.replace(/^\.\//, '');
  return clean.includes('/') ? ROOT_SEGMENT.test(clean) : repo.files.has(clean);
};

const tokenSet = (model) => {
  const theme = model.theme ?? {};
  const componentSeams = (model.components ?? []).flatMap((component) => [
    ...(component.seams?.public ?? []),
    ...(component.seams?.private ?? []),
  ]);
  return new Set([
    ...Object.keys(theme.semanticLight ?? {}),
    ...Object.keys(theme.semanticDark ?? {}),
    ...Object.keys(theme.componentSemantic ?? {}),
    ...Object.keys(theme.primitives ?? {}),
    ...componentSeams,
  ]);
};

/* Authored copy outside the model: the story acts, the page heroes, and the
   plan. Every module that carries docs prose is scanned whole, so a path, a
   command, a token, or a symbol named in a comment, a literal, or JSX text is
   checked like one named in the model. */
const COPY_DIRS = ['apps/web/src/docs', 'apps/web/src/pages'];
const COPY_FILE = /\.(?:tsx|mjs)$/;
const COPY_SKIP = [/(?:^|\/)showcases\//, /(?:^|\/)client\.tsx$/];

export function authoredCopy(root = ROOT) {
  return COPY_DIRS
    .flatMap((dir) => walk(join(root, dir)))
    .filter((file) => COPY_FILE.test(file) && !COPY_SKIP.some((skip) => skip.test(file)))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}

const camelCase = (name) => /^[a-z][A-Za-z0-9$]*$/.test(name) && /[a-z][A-Z]/.test(name);

export function claimProblems(model, { root = ROOT, copy = authoredCopy(root) } = {}) {
  const { repo, symbols } = getIndex(root);
  const tokens = tokenSet(model);
  const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts;
  const text = `${JSON.stringify(model.system ?? {})}\n${copy}`;
  const problems = [];

  const add = (message) => problems.push(message);

  for (const [candidate] of text.matchAll(/\b[\w./-]+\.(?:js|mjs|cjs|ts|tsx|css|json|md|txt)\b/g)) {
    if (!claimablePath(candidate, repo)) continue;
    if (!knownPath(candidate, repo, root)) add(`path "${candidate}" does not exist`);
  }

  for (const [, command] of text.matchAll(/npm run ([a-z][\w:-]*)/g)) {
    if (!scripts[command]) add(`command "npm run ${command}" is not a root script`);
  }

  for (const [, span] of text.matchAll(/`([^`]+)`/g)) {
    if (span.startsWith('--') && !tokens.has(span)) add(`token "${span}" does not resolve`);
    const call = span.match(/^([a-z][\w$]*)\(/);
    const name = call?.[1] ?? (camelCase(span) ? span : null);
    if (name && !symbols.has(name)) add(`symbol "${name}" is not exported`);
  }

  return problems;
}

export function assertClaims(model, options) {
  const problems = claimProblems(model, options);
  if (problems.length > 0) throw new Error(`docs-model: unresolvable claims:\n${problems.join('\n')}`);
}
