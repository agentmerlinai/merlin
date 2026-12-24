/* Compound parts are declared by the implementation: a sibling export or an
   `Object.assign(Main, {...})`. A part that is attached but not exported is
   still a part; the analyzer reads its function directly. */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { PartEntry } from '@merlin/ui/contract';
import { defaultsOf, propsFromTypeNode, type Cva } from './props.ts';

type FunctionNode = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

export const sourceFilesOf = (program: ts.Program, dir: string): ts.SourceFile[] =>
  fs.readdirSync(dir)
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => program.getSourceFile(path.join(dir, file)))
    .filter((source): source is ts.SourceFile => source !== undefined);

const assignedNames = (node: ts.Node, main: string, names: string[]): void => {
  if (!ts.isCallExpression(node) || node.expression.getText() !== 'Object.assign') return;
  const props = node.arguments[1];
  const holder = node.parent;
  if (!props || !ts.isObjectLiteralExpression(props)) return;
  if (!ts.isVariableDeclaration(holder) || holder.name.getText() !== main) return;
  for (const prop of props.properties) if (prop.name) names.push(prop.name.getText());
};

export function attachedNames(program: ts.Program, dir: string, main: string): string[] {
  const names: string[] = [];
  const visit = (node: ts.Node, main: string): void => {
    assignedNames(node, main, names);
    ts.forEachChild(node, (child) => { visit(child, main); });
  };
  for (const source of sourceFilesOf(program, dir)) visit(source, main);
  return names;
}

export function localSymbol(
  checker: ts.TypeChecker,
  files: readonly ts.SourceFile[],
  name: string,
): ts.Symbol | null {
  for (const source of files) {
    for (const statement of source.statements) {
      if (ts.isFunctionDeclaration(statement)) {
        const declared = statement.name;
        if (declared && declared.getText() === name) return checker.getSymbolAtLocation(declared) ?? null;
      }
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (declaration.name.getText() === name) return checker.getSymbolAtLocation(declaration.name) ?? null;
        }
      }
    }
  }
  return null;
}

export function functionNode(
  checker: ts.TypeChecker,
  symbol: ts.Symbol,
  files: readonly ts.SourceFile[],
): FunctionNode {
  const [declaration] = symbol.getDeclarations() ?? [];
  if (!declaration) throw new Error(`analysis: "${symbol.getName()}" has no declaration`);
  if (ts.isFunctionDeclaration(declaration)) return declaration;
  if (!ts.isVariableDeclaration(declaration)) throw new Error(`analysis: "${symbol.getName()}" is not a function`);
  const init = declaration.initializer;
  if (!init) throw new Error(`analysis: "${symbol.getName()}" is not a function`);
  if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
  const firstArg = ts.isCallExpression(init) ? init.arguments[0] : undefined;
  const inner = firstArg && ts.isIdentifier(firstArg) ? localSymbol(checker, files, firstArg.text) : null;
  if (inner) return functionNode(checker, inner, files);
  throw new Error(`analysis: "${symbol.getName()}" is not a function`);
}

export function partEntry({
  checker,
  symbol,
  files,
  dir,
  cva,
}: {
  checker: ts.TypeChecker;
  symbol: ts.Symbol;
  files: readonly ts.SourceFile[];
  dir: string;
  cva: Cva;
}): PartEntry {
  const fn = functionNode(checker, symbol, files);
  const typeNode = fn.parameters[0]?.type;
  const name = symbol.getName();
  if (!typeNode) return { name, props: [], variants: {}, defaults: {}, required: [], inherits: [] };
  const shape = propsFromTypeNode({ checker, typeNode, dir, cva });
  return { name, ...shape, defaults: defaultsOf(checker, fn) };
}
