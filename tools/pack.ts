/* Build the publishable form of every system package. The workspace keeps raw
   TypeScript for fast dev; this script emits ESM + declarations and rewrites
   the export map to the built paths. The tarballs are the adoption artifact. */

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rewriteSpecifiers } from './pack-specifiers.ts';
import { publishManifest, type PackageManifest } from './pack-manifest.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TSC = join(ROOT, 'node_modules/.bin/tsc');
const PACK = join(ROOT, '.pack');
const TARBALLS = join(PACK, 'tarballs');
const PACKAGES = ['theme', 'ui', 'surface', 'contracts', 'engine', 'provider-ts', 'provider-merlin', 'site', 'preset-docs', 'create-merlin'];
/* registry is data-only: it builds `registry.json` and `r/` in place and has no
   publish target. Do not add it without a build tsconfig and a public entry. */
const SKIP = new Set(['node_modules', 'dist', '.pack', '.git', 'templates']);
const SOURCE = /\.(?:ts|tsx)$/;

const run = (command: string, args: string[], cwd: string): void => {
  execFileSync(command, args, { cwd, stdio: 'inherit' });
};

function walk(dir: string, base = dir, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, base, out);
    else out.push(relative(base, path));
  }
  return out;
}

function build(name: string): void {
  const dir = join(ROOT, 'packages', name);
  const dist = join(dir, 'dist');
  rmSync(dist, { recursive: true, force: true });
  run(TSC, ['-p', 'tsconfig.build.json'], dir);
  for (const file of walk(dist)) {
    if (!file.endsWith('.d.ts') && !file.endsWith('.js')) continue;
    const target = join(dist, file);
    const body = readFileSync(target, 'utf8');
    const next = rewriteSpecifiers(body);
    if (next !== body) writeFileSync(target, next);
  }
  for (const rel of walk(dir)) {
    if (SOURCE.test(rel) || rel === 'package.json' || rel.startsWith('tsconfig')) continue;
    const target = join(dist, rel);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(dir, rel), target);
  }
}

function pack(name: string): void {
  const dir = join(ROOT, 'packages', name);
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as PackageManifest;
  const stage = join(PACK, name);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  cpSync(join(dir, 'dist'), join(stage, 'dist'), { recursive: true });
  for (const entry of manifest.files ?? []) {
    if (entry === 'dist') continue;
    cpSync(join(dir, entry), join(stage, entry), { recursive: true });
  }
  for (const name of ['README.md', 'LICENSE']) {
    const file = join(ROOT, name);
    if (existsSync(file)) cpSync(file, join(stage, name));
  }
  writeFileSync(join(stage, 'package.json'), `${JSON.stringify(publishManifest(manifest), null, 2)}\n`);
  mkdirSync(TARBALLS, { recursive: true });
  run('npm', ['pack', '--pack-destination', TARBALLS], stage);
}

const check = process.argv.includes('--check');
rmSync(TARBALLS, { recursive: true, force: true });
for (const name of PACKAGES) {
  build(name);
  pack(name);
}
if (check) {
  for (const name of PACKAGES) {
    const prefix = name === 'create-merlin' ? 'create-merlin-' : `merlin-${name}-`;
    const matches = readdirSync(TARBALLS).filter((file) => file.startsWith(prefix));
    const [tarball] = matches;
    if (matches.length !== 1 || !tarball) throw new Error(`pack: ${name} produced ${matches.length} tarballs`);
    const size = readFileSync(join(TARBALLS, tarball)).length;
    if (size === 0) throw new Error(`pack: ${name} produced an empty tarball`);
    const files = execFileSync('tar', ['-tzf', join(TARBALLS, tarball)], { encoding: 'utf8' })
      .trim()
      .split('\n');
    if (!files.some((file) => file.endsWith('.d.ts'))) throw new Error(`pack: ${name} has no declarations`);
    if (!files.some((file) => file.endsWith('.js'))) throw new Error(`pack: ${name} has no ESM`);
    console.log(`${tarball}: ${(size / 1024).toFixed(0)} KB, ${files.length} files`);
  }
}
console.log(`packed ${PACKAGES.length} packages into ${relative(ROOT, TARBALLS)}`);
