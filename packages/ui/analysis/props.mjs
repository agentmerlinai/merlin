/* Props come from the checker, never from source text. Own members are
   expanded; an imported base stays one named base. A type the checker cannot
   read is a build error, not an empty table. */

import ts from 'typescript';
import { docOf, localAlias } from './symbols.mjs';

const clean = (text) => text.replace(/\s+/g, ' ').trim();

const leadingComment = (member) => {
  const ranges = ts.getLeadingCommentRanges(member.getSourceFile().text, member.getFullStart()) ?? [];
  const block = ranges.filter((range) => range.kind === ts.SyntaxKind.MultiLineCommentTrivia).at(-1);
  if (!block) return '';
  return clean(member.getSourceFile().text.slice(block.pos + 2, block.end - 2).replace(/^\*+/gm, ''));
};

const isVariantBase = (node) =>
  ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && node.typeName.text === 'VariantProps';

/* Expand local aliases and flatten intersections. A base declared in another
   package stays a base, so the page names it instead of printing 200 DOM props. */
function flatten(checker, node, dir) {
  const alias = localAlias(checker, node, dir);
  if (alias) return flatten(checker, alias, dir);
  if (ts.isIntersectionTypeNode(node)) return node.types.flatMap((part) => flatten(checker, part, dir));
  return [node];
}

const literalValues = (type) => {
  if (!type.isUnion()) return null;
  const values = [];
  for (const part of type.types) {
    if (part.flags & ts.TypeFlags.Undefined) continue;
    if (!(part.flags & ts.TypeFlags.StringLiteral)) return null;
    values.push(part.value);
  }
  return values.length > 0 ? values : null;
};

const quote = (values) => values.map((value) => `'${value}'`).join(' | ');

function propOf(checker, member) {
  const symbol = checker.getSymbolAtLocation(member.name);
  if (!symbol) throw new Error(`analysis: cannot resolve prop "${member.name.getText()}"`);
  const type = checker.getTypeOfSymbolAtLocation(symbol, member);
  const values = literalValues(type);
  return {
    name: member.name.getText(),
    /* The declared text is stable across machines; the checker is used for the
       variant values and for the own/inherited split, not for display. */
    type: values ? quote(values) : clean(member.type?.getText() ?? checker.typeToString(type, member)),
    optional: Boolean(member.questionToken),
    description: docOf(checker, symbol) || leadingComment(member),
    values,
  };
}

function variantProps(cva, own) {
  return Object.entries(cva.groups)
    .filter(([name]) => !own.some((prop) => prop.name === name))
    .map(([name, values]) => ({ name, type: quote(values), optional: true, description: '' }));
}

/* `type X = Base & { own }` -> own props and the named bases. `VariantProps`
   is not a base: its props arrive as CVA variants. */
export function propsFromTypeNode({ checker, typeNode, dir, cva = { groups: {} } }) {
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
  const variants = { ...cva.groups };
  for (const prop of own) if (prop.values) variants[prop.name] = prop.values;
  const props = [...variantProps(cva, own), ...own.map(({ values, ...prop }) => prop)];
  const required = own.filter((prop) => !prop.optional).map((prop) => prop.name);
  return { props, variants, required, inherits };
}

const literalOf = (checker, node) => {
  if (ts.isStringLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  return checker.getConstantValue(node);
};

/* Destructured parameter defaults are the second source after CVA defaults. */
export function defaultsOf(checker, fn) {
  const param = fn?.parameters?.[0];
  if (!param || !ts.isObjectBindingPattern(param.name)) return {};
  const found = {};
  for (const element of param.name.elements) {
    if (!ts.isBindingElement(element) || !element.initializer) continue;
    const key = (element.propertyName ?? element.name).getText();
    const value = literalOf(checker, element.initializer);
    if (value === undefined) throw new Error(`analysis: cannot read default for "${key}"`);
    found[key] = value;
  }
  return found;
}

const objectAt = (node, key) => {
  if (!ts.isCallExpression(node) || node.expression.getText() !== 'cva') return null;
  const options = node.arguments[1];
  if (!options || !ts.isObjectLiteralExpression(options)) return null;
  const prop = options.properties.find((entry) => entry.name?.getText() === key);
  return prop && ts.isPropertyAssignment(prop) && ts.isObjectLiteralExpression(prop.initializer) ? prop.initializer : null;
};

const cvaCall = (node) => ts.isCallExpression(node) && node.expression.getText() === 'cva';

/* A CVA call owns the variant vocabulary and its defaults. Both are read from
   the one call expression; a second list would drift. */
export function cvaOf(checker, sourceFiles) {
  const groups = {};
  const defaults = {};
  for (const source of sourceFiles) {
    const visit = (node) => {
      if (cvaCall(node)) {
        for (const group of objectAt(node, 'variants')?.properties ?? []) {
          if (ts.isPropertyAssignment(group) && ts.isObjectLiteralExpression(group.initializer)) {
            groups[group.name.getText()] = group.initializer.properties.map((entry) => entry.name.getText());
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
