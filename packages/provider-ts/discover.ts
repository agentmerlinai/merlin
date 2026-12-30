/* Discovery is a directory glob plus the public export graph. `src/index.ts`
   is an invariant: every component dir must be reachable from it, and the
   export must not point at another dir. The file is never the discovery list. */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import {
  contractProblems,
  CONTROL_CONTRACT_ROLES,
  type Contract,
  type ManifestEntry,
  type PartEntry,
  type Seams,
} from '@merlin/ui/contract';
import { attachedNames, functionNode, localSymbol, partEntry, sourceFilesOf } from './parts.ts';
import { cvaOf, defaultsOf, propsFromTypeNode, type Cva } from './props.ts';
import { declaresIn, exportedSymbols, moduleFile, valueExports } from './symbols.ts';

const IGNORED = (name: string): boolean => name.startsWith('_') || name.includes('.test.');

const contractOf = (dirPath: string, name: string): Contract => {
  const file = path.join(dirPath, 'contract.json');
  if (!fs.existsSync(file)) throw new Error(`${name}: missing contract.json`);
  const contract: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  const problems = contractProblems(contract);
  if (problems.length > 0) throw new Error(`${name}/contract.json: ${problems.join('; ')}`);
  return contract as Contract;
};

const sheetOf = (root: string, dirPath: string, name: string): string | null => {
  const sheets = fs.readdirSync(dirPath).filter((file) => file.endsWith('.module.css'));
  if (sheets.length > 1) throw new Error(`${name}: ${sheets.length} module sheets; expected one`);
  const [sheet] = sheets;
  if (!sheet) return null;
  return path.relative(root, path.join(dirPath, sheet)).split(path.sep).join('/');
};

const seamsOf = (root: string, sheet: string | null): Seams => {
  if (!sheet) return { public: [], private: [] };
  const text = fs.readFileSync(path.join(root, sheet), 'utf8');
  const names = [...new Set(
    [...text.matchAll(/var\(\s*(--[\w-]+)/g)]
      .map((match) => match[1])
      .filter((seam): seam is string => seam !== undefined),
  )].sort();
  return {
    public: names.filter((seam) => !seam.startsWith('--_')),
    private: names.filter((seam) => seam.startsWith('--_')),
  };
};

function partsOf({
  program,
  checker,
  dirPath,
  dir,
  files,
  exports,
  cva,
}: {
  program: ts.Program;
  checker: ts.TypeChecker;
  dirPath: string;
  dir: string;
  files: readonly ts.SourceFile[];
  exports: [string, ts.Symbol][];
  cva: Cva;
}): PartEntry[] {
  const attached = attachedNames(program, dirPath, dir);
  const names = [...new Set([...attached, ...exports.map(([name]) => name).filter((name) => name !== dir)])];
  return names.map((name) => {
    const symbol = exports.find(([exportName]) => exportName === name)?.[1] ?? localSymbol(checker, files, name);
    if (!symbol) throw new Error(`${dir}: part "${name}" does not resolve`);
    return partEntry({ checker, symbol, files, dir: dirPath, cva });
  });
}

/* A component dir has one module per tsx file; the barrel used to aggregate
   them. Read the exports straight from the sources so the analysis owns the
   real surface, not a forwarding file. */
function dirExports(program: ts.Program, checker: ts.TypeChecker, dirPath: string): [string, ts.Symbol][] {
  const files = fs.readdirSync(dirPath).filter((file) => file.endsWith('.tsx')).sort();
  return files.flatMap((file) => valueExports(checker, moduleFile(program, path.join(dirPath, file))));
}

function analyzeDir({
  root,
  program,
  checker,
  srcDir,
  dir,
}: {
  root: string;
  program: ts.Program;
  checker: ts.TypeChecker;
  srcDir: string;
  dir: string;
}): { dirPath: string; entry: ManifestEntry } {
  const dirPath = path.join(srcDir, 'components', dir);
  const files = sourceFilesOf(program, dirPath);
  const exports = dirExports(program, checker, dirPath);
  const main = exports.find(([name]) => name === dir)?.[1];
  if (!main) throw new Error(`${dir}: ${dir}.tsx does not export "${dir}"`);
  const fn = functionNode(checker, main, files);
  const typeNode = fn.parameters[0]?.type;
  if (!typeNode) throw new Error(`${dir}: ${dir}() has no props parameter`);
  const cva = cvaOf(checker, files);
  const shape = propsFromTypeNode({ checker, typeNode, dir: dirPath, cva });
  const sheet = sheetOf(root, dirPath, dir);
  const entry: ManifestEntry = {
    name: dir,
    contract: contractOf(dirPath, dir),
    props: shape.props,
    variants: shape.variants,
    defaults: { ...cva.defaults, ...defaultsOf(checker, fn) },
    required: shape.required,
    inherits: shape.inherits,
    parts: partsOf({ program, checker, dirPath, dir, files, exports, cva }),
    seams: seamsOf(root, sheet),
    asChild: shape.props.some((prop) => prop.name === 'asChild'),
    sheet,
  };
  if (entry.props.length === 0 && entry.inherits.length === 0) {
    throw new Error(`${dir}: ${dir}Props resolved to no props and no base type`);
  }
  assertInset(entry, dir, files);
  assertTypography(entry, dir);
  return { dirPath, entry };
}

/* A component that composes an art frame declares who owns content clearance:
   the frame inset or a flush drawing that carries its own bounds. */
function assertInset(entry: ManifestEntry, dir: string, files: readonly ts.SourceFile[]): void {
  const usesFrame = files.some((file) => {
    const text = file.getFullText();
    return text.includes('internal/ArtFrame') || text.includes('<ArtScene');
  });
  if (usesFrame && entry.contract.inset === undefined) {
    throw new Error(`${dir}: contract.inset must be "frame" or "flush"`);
  }
}

/* The contract names the type role each size paints. The manifest is the one
   compiled copy, so a size or role the sheet cannot satisfy fails here. */
function assertTypography(entry: ManifestEntry, dir: string): void {
  const sizes = entry.contract.typography?.sizes;
  const variants = entry.variants['size'];
  const isControl = CONTROL_CONTRACT_ROLES.includes(entry.contract.a11y.roles[0] ?? '');
  if (!sizes) {
    if (isControl && variants) {
      throw new Error(`${dir}: a control with size variants must declare contract.typography.sizes`);
    }
    return;
  }
  if (!variants) throw new Error(`${dir}: contract.typography.sizes exists without a size variant`);
  const missing = variants.filter((variant) => !(variant in sizes));
  const extra = Object.keys(sizes).filter((size) => !variants.includes(size));
  if (missing.length) throw new Error(`${dir}: typography.sizes is missing ${missing.join(', ')}`);
  if (extra.length) throw new Error(`${dir}: typography.sizes has unknown ${extra.join(', ')}`);
}

export function discover({
  root,
  program,
  checker,
  srcDir,
}: {
  root: string;
  program: ts.Program;
  checker: ts.TypeChecker;
  srcDir: string;
}): ManifestEntry[] {
  const componentRoot = path.join(srcDir, 'components');
  const dirs = fs.readdirSync(componentRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !IGNORED(entry.name))
    .map((entry) => entry.name)
    .sort();
  const publicApi = exportedSymbols(checker, moduleFile(program, path.join(srcDir, 'index.ts')));
  const problems: string[] = [];
  const components: ManifestEntry[] = [];

  for (const dir of dirs) {
    try {
      const { dirPath, entry } = analyzeDir({ root, program, checker, srcDir, dir });
      const exported = publicApi.get(dir);
      if (!exported) problems.push(`${dir}: not exported from packages/ui/src/index.ts`);
      else if (!declaresIn(exported, dirPath)) problems.push(`${dir}: public export "${dir}" points outside its dir`);
      components.push(entry);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      problems.push(message.startsWith(`${dir}:`) ? message : `${dir}: ${message}`);
    }
  }

  if (problems.length > 0) throw new Error(`kit manifest:\n${problems.join('\n')}`);
  return components;
}
