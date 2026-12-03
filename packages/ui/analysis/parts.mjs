/* Compound parts are declared by the implementation: a sibling export or an
   `Object.assign(Main, {...})`. A part that is attached but not exported is
   still a part; the analyzer reads its function directly. */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { defaultsOf, propsFromTypeNode } from './props.mjs';

export const sourceFilesOf = (program, dir) =>
  fs.readdirSync(dir)
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => program.getSourceFile(path.join(dir, file)))
    .filter(Boolean);

const assignedNames = (node, main, names) => {
  if (!ts.isCallExpression(node) || node.expression.getText() !== 'Object.assign') return;
  const props = node.arguments[1];
  const holder = node.parent;
  if (!props || !ts.isObjectLiteralExpression(props)) return;
  if (!ts.isVariableDeclaration(holder) || holder.name.getText() !== main) return;
  for (const prop of props.properties) names.push(prop.name.getText());
};

export function attachedNames(program, dir, main) {
  const names = [];
  const visit = (node, main) => {
    assignedNames(node, main, names);
    ts.forEachChild(node, (child) => visit(child, main));
  };
  for (const source of sourceFilesOf(program, dir)) visit(source, main);
  return names;
}

export function localSymbol(checker, files, name) {
  for (const source of files) {
    for (const statement of source.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.getText() === name) {
        return checker.getSymbolAtLocation(statement.name);
      }
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (declaration.name.getText() === name) return checker.getSymbolAtLocation(declaration.name);
        }
      }
    }
  }
  return null;
}

export function functionNode(checker, symbol, files) {
  const [declaration] = symbol.getDeclarations() ?? [];
  if (!declaration) throw new Error(`analysis: "${symbol.getName()}" has no declaration`);
  if (ts.isFunctionDeclaration(declaration)) return declaration;
  if (!ts.isVariableDeclaration(declaration)) throw new Error(`analysis: "${symbol.getName()}" is not a function`);
  const init = declaration.initializer;
  if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
  const inner = ts.isCallExpression(init) && ts.isIdentifier(init.arguments[0])
    ? localSymbol(checker, files, init.arguments[0].text)
    : null;
  if (inner) return functionNode(checker, inner, files);
  throw new Error(`analysis: "${symbol.getName()}" is not a function`);
}

export function partEntry({ checker, symbol, files, dir, cva }) {
  const fn = functionNode(checker, symbol, files);
  const typeNode = fn.parameters[0]?.type;
  const name = symbol.getName();
  if (!typeNode) return { name, props: [], variants: {}, defaults: {}, required: [], inherits: [] };
  const shape = propsFromTypeNode({ checker, typeNode, dir, cva });
  return { name, ...shape, defaults: defaultsOf(checker, fn) };
}
