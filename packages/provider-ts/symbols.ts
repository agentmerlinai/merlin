/* Small checker helpers. Every lookup fails loudly: a silent `undefined` would
   drop a component from the docs, which is the drift this analysis removes. */

import ts from 'typescript';

export const deref = (checker: ts.TypeChecker, symbol: ts.Symbol): ts.Symbol =>
  symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;

export function moduleFile(program: ts.Program, file: string): ts.SourceFile {
  const source = program.getSourceFile(file);
  if (!source) throw new Error(`analysis: ${file} is not in the TypeScript program`);
  return source;
}

export function exportedSymbols(checker: ts.TypeChecker, source: ts.SourceFile): Map<string, ts.Symbol> {
  const module = checker.getSymbolAtLocation(source);
  if (!module) throw new Error(`analysis: ${source.fileName} is not a module`);
  return new Map(checker.getExportsOfModule(module).map((symbol) => [symbol.getName(), deref(checker, symbol)]));
}

export function valueExports(checker: ts.TypeChecker, source: ts.SourceFile): [string, ts.Symbol][] {
  return [...exportedSymbols(checker, source)].filter(([, symbol]) => symbol.flags & ts.SymbolFlags.Value);
}

export const declaresIn = (symbol: ts.Symbol, dir: string): boolean =>
  (symbol.getDeclarations() ?? []).some((node) => node.getSourceFile().fileName.startsWith(dir));

export function docOf(checker: ts.TypeChecker, symbol: ts.Symbol): string {
  return ts.displayPartsToString(symbol.getDocumentationComment(checker)).replace(/\s+/g, ' ').trim();
}

/* Resolve a local `type X = ...` so both the main and a part split the same
   way. An imported base stays a named base, never an expanded prop list. */
export function localAlias(checker: ts.TypeChecker, typeNode: ts.TypeNode, dir: string): ts.TypeNode | null {
  if (!ts.isTypeReferenceNode(typeNode) || !ts.isIdentifier(typeNode.typeName)) return null;
  const symbol = checker.getSymbolAtLocation(typeNode.typeName);
  if (!symbol) return null;
  const [declaration] = deref(checker, symbol).getDeclarations() ?? [];
  if (!declaration || !ts.isTypeAliasDeclaration(declaration)) return null;
  if (!declaration.getSourceFile().fileName.startsWith(dir)) return null;
  return declaration.type;
}
