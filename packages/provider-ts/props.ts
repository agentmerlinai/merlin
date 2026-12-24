/* Props come from the checker, never from source text. Own members are
   expanded; an imported base stays one named base. A type the checker cannot
   read is a build error, not an empty table. */

import ts from 'typescript';
import type { PropEntry } from '@merlin/ui/contract';
import { docOf, localAlias } from './symbols.ts';

export type Cva = {
  groups: Record<string, string[]>;
  defaults: Record<string, unknown>;
};

type PropRecord = {
  name: string;
  type: string;
  optional: boolean;
  description: string;
  values: string[] | null;
};

const EMPTY_CVA: Cva = { groups: {}, defaults: {} };

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();

const leadingComment = (member: ts.PropertySignature): string => {
  const source = member.getSourceFile();
  const ranges = ts.getLeadingCommentRanges(source.text, member.getFullStart()) ?? [];
  const block = ranges.filter((range) => range.kind === ts.SyntaxKind.MultiLineCommentTrivia).at(-1);
  if (!block) return '';
  return clean(source.text.slice(block.pos + 2, block.end - 2).replace(/^\*+/gm, ''));
};

const isVariantBase = (node: ts.TypeNode): boolean =>
  ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && node.typeName.text === 'VariantProps';

/* Expand local aliases and flatten intersections. A base declared in another
   package stays a base, so the page names it instead of printing 200 DOM props. */
function flatten(checker: ts.TypeChecker, node: ts.TypeNode, dir: string): ts.TypeNode[] {
  const alias = localAlias(checker, node, dir);
  if (alias) return flatten(checker, alias, dir);
  if (ts.isIntersectionTypeNode(node)) return node.types.flatMap((part) => flatten(checker, part, dir));
  return [node];
}

const isStringLiteral = (type: ts.Type): type is ts.StringLiteralType =>
  (type.flags & ts.TypeFlags.StringLiteral) !== 0;

const literalValues = (type: ts.Type): string[] | null => {
  if (!type.isUnion()) return null;
  const values: string[] = [];
  for (const part of type.types) {
    if (part.flags & ts.TypeFlags.Undefined) continue;
    if (!isStringLiteral(part)) return null;
    values.push(part.value);
  }
  return values.length > 0 ? values : null;
};

const quote = (values: string[]): string => values.map((value) => `'${value}'`).join(' | ');

function propOf(checker: ts.TypeChecker, member: ts.PropertySignature): PropRecord {
  const symbol = checker.getSymbolAtLocation(member.name);
  if (!symbol) throw new Error(`analysis: cannot resolve prop "${member.name.getText()}"`);
  const type = checker.getTypeOfSymbolAtLocation(symbol, member);
  const values = literalValues(type);
  return {
    name: member.name.getText(),
    /* The declared text is stable across machines; the checker is used for the
       variant values and for the own/inherited split, not for display. */
    type: values ? quote(values) : clean(member.type?.getText() ?? checker.typeToString(type, member)),
    optional: member.questionToken !== undefined,
    description: docOf(checker, symbol) || leadingComment(member),
    values,
  };
}

const entryOf = (prop: PropRecord): PropEntry => ({
  name: prop.name,
  type: prop.type,
  optional: prop.optional,
  description: prop.description,
});

function variantProps(cva: Cva, own: PropEntry[]): PropEntry[] {
  return Object.entries(cva.groups)
    .filter(([name]) => !own.some((prop) => prop.name === name))
    .map(([name, values]) => ({ name, type: quote(values), optional: true, description: '' }));
}

/* `type X = Base & { own }` -> own props and the named bases. `VariantProps`
   is not a base: its props arrive as CVA variants. */
export function propsFromTypeNode({
  checker,
  typeNode,
  dir,
  cva = EMPTY_CVA,
}: {
  checker: ts.TypeChecker;
  typeNode: ts.TypeNode;
  dir: string;
  cva?: Cva;
}): { props: PropEntry[]; variants: Record<string, string[]>; required: string[]; inherits: string[] } {
  const parts = flatten(checker, typeNode, dir);
  for (const part of parts) {
    if (part.kind === ts.SyntaxKind.AnyKeyword || part.kind === ts.SyntaxKind.UnknownKeyword) {
      throw new Error(`unsupported props type "${clean(part.getText())}"`);
    }
  }
  const members = parts.flatMap((part) => (ts.isTypeLiteralNode(part) ? part.members.filter(ts.isPropertySignature) : []));
  const own = members.map((member) => propOf(checker, member));
  const inherits = parts
    .filter((part) => !ts.isTypeLiteralNode(part) && !isVariantBase(part))
    .map((part) => clean(part.getText()));
  const variants: Record<string, string[]> = { ...cva.groups };
  for (const prop of own) if (prop.values) variants[prop.name] = prop.values;
  const props = [...variantProps(cva, own), ...own.map(entryOf)];
  const required = own.filter((prop) => !prop.optional).map((prop) => prop.name);
  return { props, variants, required, inherits };
}

const literalOf = (checker: ts.TypeChecker, node: ts.Node): string | number | boolean | undefined => {
  if (ts.isStringLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isEnumMember(node)) {
    return checker.getConstantValue(node);
  }
  return undefined;
};

/* Destructured parameter defaults are the second source after CVA defaults. */
export function defaultsOf(
  checker: ts.TypeChecker,
  fn: ts.SignatureDeclarationBase | undefined,
): Record<string, unknown> {
  const param = fn?.parameters[0];
  if (!param || !ts.isObjectBindingPattern(param.name)) return {};
  const found: Record<string, unknown> = {};
  for (const element of param.name.elements) {
    if (!ts.isBindingElement(element) || !element.initializer) continue;
    const key = (element.propertyName ?? element.name).getText();
    const value = literalOf(checker, element.initializer);
    if (value === undefined) throw new Error(`analysis: cannot read default for "${key}"`);
    found[key] = value;
  }
  return found;
}

const objectAt = (node: ts.Node, key: string): ts.ObjectLiteralExpression | null => {
  if (!ts.isCallExpression(node) || node.expression.getText() !== 'cva') return null;
  const options = node.arguments[1];
  if (!options || !ts.isObjectLiteralExpression(options)) return null;
  const prop = options.properties.find(
    (entry): entry is ts.PropertyAssignment => ts.isPropertyAssignment(entry) && entry.name.getText() === key,
  );
  return prop && ts.isObjectLiteralExpression(prop.initializer) ? prop.initializer : null;
};

const cvaCall = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) && node.expression.getText() === 'cva';

const namesOf = (node: ts.ObjectLiteralExpression): string[] =>
  node.properties.flatMap((entry) => (entry.name ? [entry.name.getText()] : []));

/* A CVA call owns the variant vocabulary and its defaults. Both are read from
   the one call expression; a second list would drift. */
export function cvaOf(checker: ts.TypeChecker, sourceFiles: readonly ts.SourceFile[]): Cva {
  const groups: Record<string, string[]> = {};
  const defaults: Record<string, unknown> = {};
  for (const source of sourceFiles) {
    const visit = (node: ts.Node): void => {
      if (cvaCall(node)) {
        for (const group of objectAt(node, 'variants')?.properties ?? []) {
          if (ts.isPropertyAssignment(group) && ts.isObjectLiteralExpression(group.initializer)) {
            groups[group.name.getText()] = namesOf(group.initializer);
          }
        }
        for (const entry of objectAt(node, 'defaultVariants')?.properties ?? []) {
          if (ts.isPropertyAssignment(entry)) defaults[entry.name.getText()] = literalOf(checker, entry.initializer);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { groups, defaults };
}
