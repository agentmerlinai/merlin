#!/usr/bin/env node
/* Scaffold a Merlin app from a template. The templates are plain Vite + React
   projects; they consume the published @merlin packages, never the monorepo. */

import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATES = resolve(HERE, '../templates');
const TEXT = /\.(?:json|ts|tsx|js|jsx|html|css|md|gitignore)$/;

const args = process.argv.slice(2);
const templateFlag = args.indexOf('--template');
const template = templateFlag > -1 ? args[templateFlag + 1] : 'app';
const force = args.includes('--force');
const targetArg = args.find((arg, index) => !arg.startsWith('-') && index !== templateFlag + 1);

function usage(): void {
  console.log(`create-merlin <directory> [--template app|docs] [--force]

  app   a Vite + React app with the theme and kit (default)
  docs  a docs-style static page with the same theme and kit`);
}

if (args.includes('--help') || args.includes('-h') || targetArg === undefined) {
  usage();
  process.exit(targetArg === undefined && !args.includes('--help') && !args.includes('-h') ? 1 : 0);
}

if (template !== 'app' && template !== 'docs') {
  console.error(`create-merlin: unknown template "${template}". Use app or docs.`);
  process.exit(1);
}

const source = join(TEMPLATES, template);
if (!existsSync(source)) {
  console.error(`create-merlin: template "${template}" is missing at ${source}`);
  process.exit(1);
}

const target = resolve(process.cwd(), targetArg);
if (existsSync(target) && readdirSync(target).length > 0 && !force) {
  console.error(`create-merlin: "${target}" is not empty. Pass --force to replace it.`);
  process.exit(1);
}

cpSync(source, target, { recursive: true });
const name = basename(target);
for (const file of walk(target)) {
  if (!TEXT.test(file)) continue;
  const body = readFileSync(file, 'utf8');
  writeFileSync(file, body.replaceAll('__PROJECT_NAME__', name));
}

console.log(`created ${name} from the ${template} template`);
console.log(`  cd ${targetArg}`);
console.log('  npm install');
console.log('  npm run dev');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}
