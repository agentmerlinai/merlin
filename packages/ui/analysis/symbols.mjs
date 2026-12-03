/* Small checker helpers. Every lookup fails loudly: a silent `undefined` would
   drop a component from the docs, which is the drift this analysis removes. */

import ts from 'typescript';

export const deref = (checker, symbol) =>
  symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;

export function moduleFile(program, file) {
  const source = program.getSourceFile(file);
  if (!source) throw new Error(`analysis: ${file} is not in the TypeScript program`);
  return source;
}

export function exportedSymbols(checker, source) {
  const module = checker.getSymbolAtLocation(source);
  if (!module) throw new Error(`analysis: ${source.fileName} is not a module`);
  return new Map(checker.getExportsOfModule(module).map((symbol) => [symbol.getName(), deref(checker, symbol)]));
}

export function valueExports(checker, source) {
  return [...exportedSymbols(checker, source)].filter(([, symbol]) => symbol.flags & ts.SymbolFlags.Value);
}

export const declaresIn = (symbol, dir) =>
  (symbol.getDeclarations() ?? []).some((node) => node.getSourceFile().fileName.startsWith(dir));

export function docOf(checker, symbol) {
  return ts.displayPartsToString(symbol.getDocumentationComment(checker)).replace(/\s+/g, ' ').trim();
}

/* Resolve a local `type X = ...` so both the main and a part split the same
   way. An imported base stays a named base, never an expanded prop list. */
export function localAlias(checker, typeNode, dir) {
  if (!ts.isTypeReferenceNode(typeNode) || !ts.isIdentifier(typeNode.typeName)) return null;
  const symbol = checker.getSymbolAtLocation(typeNode.typeName);
  if (!symbol) return null;
  const [declaration] = deref(checker, symbol).getDeclarations() ?? [];
  if (!declaration || !ts.isTypeAliasDeclaration(declaration)) return null;
  if (!declaration.getSourceFile().fileName.startsWith(dir)) return null;
  return declaration.type;
}
