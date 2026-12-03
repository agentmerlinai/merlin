/* Discovery is a directory glob plus the public export graph. `src/index.ts`
   is an invariant: every component dir must be reachable from it, and the
   export must not point at another dir. The file is never the discovery list. */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { contractProblems, CONTROL_CONTRACT_ROLES } from '../contract.mjs';
import { attachedNames, functionNode, localSymbol, partEntry, sourceFilesOf } from './parts.mjs';
import { cvaOf, defaultsOf, propsFromTypeNode } from './props.mjs';
import { declaresIn, exportedSymbols, moduleFile, valueExports } from './symbols.mjs';

const IGNORED = (name) => name.startsWith('_') || name.includes('.test.');

const contractOf = (dirPath, name) => {
  const file = path.join(dirPath, 'contract.json');
  if (!fs.existsSync(file)) throw new Error(`${name}: missing contract.json`);
  const contract = JSON.parse(fs.readFileSync(file, 'utf8'));
  const problems = contractProblems(contract);
  if (problems.length > 0) throw new Error(`${name}/contract.json: ${problems.join('; ')}`);
  return contract;
};

const sheetOf = (root, dirPath, name) => {
  const sheets = fs.readdirSync(dirPath).filter((file) => file.endsWith('.module.css'));
  if (sheets.length > 1) throw new Error(`${name}: ${sheets.length} module sheets; expected one`);
  if (!sheets[0]) return null;
  return path.relative(root, path.join(dirPath, sheets[0])).split(path.sep).join('/');
};

const seamsOf = (root, sheet) => {
  if (!sheet) return { public: [], private: [] };
  const names = [...new Set([...fs.readFileSync(path.join(root, sheet), 'utf8').matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]))].sort();
  return {
    public: names.filter((seam) => !seam.startsWith('--_')),
    private: names.filter((seam) => seam.startsWith('--_')),
  };
};

function partsOf({ program, checker, dirPath, dir, files, exports, cva }) {
  const attached = attachedNames(program, dirPath, dir);
  const names = [...new Set([...attached, ...exports.map(([name]) => name).filter((name) => name !== dir)])];
  return names.map((name) => {
    const symbol = exports.find(([exportName]) => exportName === name)?.[1] ?? localSymbol(checker, files, name);
    if (!symbol) throw new Error(`${dir}: part "${name}" does not resolve`);
    return partEntry({ checker, symbol, files, dir: dirPath, cva });
  });
}

function analyzeDir({ root, program, checker, srcDir, dir }) {
  const dirPath = path.join(srcDir, 'components', dir);
  const files = sourceFilesOf(program, dirPath);
  const exports = valueExports(checker, moduleFile(program, path.join(dirPath, 'index.ts')));
  const main = exports.find(([name]) => name === dir)?.[1];
  if (!main) throw new Error(`${dir}: ${dir}/index.ts does not export "${dir}"`);
  const fn = functionNode(checker, main, files);
  const typeNode = fn.parameters[0]?.type;
  if (!typeNode) throw new Error(`${dir}: ${dir}() has no props parameter`);
  const cva = cvaOf(checker, files);
  const shape = propsFromTypeNode({ checker, typeNode, dir: dirPath, cva });
  const sheet = sheetOf(root, dirPath, dir);
  const entry = {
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
  assertTypography(entry, dir);
  return { dirPath, entry };
}

/* The contract names the type role each size paints. The manifest is the one
   compiled copy, so a size or role the sheet cannot satisfy fails here. */
function assertTypography(entry, dir) {
  const sizes = entry.contract.typography?.sizes;
  const variants = entry.variants?.size;
  const isControl = CONTROL_CONTRACT_ROLES.includes(entry.contract.a11y.roles[0]);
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

export function discover({ root, program, checker, srcDir }) {
  const componentRoot = path.join(srcDir, 'components');
  const dirs = fs.readdirSync(componentRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !IGNORED(entry.name))
    .map((entry) => entry.name)
    .sort();
  const publicApi = exportedSymbols(checker, moduleFile(program, path.join(srcDir, 'index.ts')));
  const problems = [];
  const components = [];

  for (const dir of dirs) {
    try {
      const { dirPath, entry } = analyzeDir({ root, program, checker, srcDir, dir });
      const exported = publicApi.get(dir);
      if (!exported) problems.push(`${dir}: not exported from packages/ui/src/index.ts`);
      else if (!declaresIn(exported, dirPath)) problems.push(`${dir}: public export "${dir}" points outside its dir`);
      components.push(entry);
    } catch (error) {
      problems.push(error.message.startsWith(`${dir}:`) ? error.message : `${dir}: ${error.message}`);
    }
  }

  if (problems.length > 0) throw new Error(`kit manifest:\n${problems.join('\n')}`);
  return components;
}
