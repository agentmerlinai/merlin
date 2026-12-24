/* Workflow provider: an external ~/.pi/agent tree is a service repo. It owns
   the workflow code, its shared contracts, and the workflow-specific authored
   copy; this provider turns that source into one protocol 1 facts namespace
   plus source refs. Merlin never copies those values by hand. */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';
import { PROTOCOL_VERSION, type ProviderBundle, type ProviderSourceRef } from '@merlin/contracts';

export type WorkflowRoots = {
  readonly root: string;
};

type Literal = string | number | boolean | null | readonly Literal[] | { readonly [key: string]: Literal };

const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

export function workflowRoot(): string {
  return process.env['MERLIN_WORKFLOW_ROOT'] ?? process.env['PI_AGENT_ROOT'] ?? join(homedir(), '.pi/agent');
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8')) as unknown;

function literalOf(node: ts.Node): Literal | undefined {
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isParenthesizedExpression(node)) return literalOf(node.expression);
  if (ts.isArrayLiteralExpression(node)) {
    const values: Literal[] = [];
    for (const element of node.elements) {
      const value = literalOf(element);
      if (value === undefined) return undefined;
      values.push(value);
    }
    return values;
  }
  if (ts.isObjectLiteralExpression(node)) {
    const object: Record<string, Literal> = {};
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property) || !property.name || !ts.isIdentifier(property.name)) return undefined;
      const value = literalOf(property.initializer);
      if (value === undefined) return undefined;
      object[property.name.text] = value;
    }
    return object;
  }
  return undefined;
}

/* Collect literal constants declared directly inside the defineWorkflow
   callback body. Computed values stay code; only stable facts are projected. */
function constantsOf(source: string, fileName: string): Record<string, Literal> {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const values: Record<string, Literal> = {};
  const visit = (node: ts.Node): void => {
    if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
        if (!/^[A-Z][A-Z0-9_]+$/.test(declaration.name.text)) continue;
        const value = literalOf(declaration.initializer);
        if (value === undefined) continue;
        const size = JSON.stringify(value).length;
        if (size <= 600) values[declaration.name.text] = value;
      }
    }
  };
  /* Walk only the defineWorkflow callback so helper-local constants cannot
     collide with documented run facts. */
  const findCallback = (node: ts.Node): ts.ArrowFunction | ts.FunctionExpression | undefined => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'defineWorkflow') {
      const first = node.arguments[0];
      if (first && (ts.isArrowFunction(first) || ts.isFunctionExpression(first))) return first;
    }
    let found: ts.ArrowFunction | ts.FunctionExpression | undefined;
    ts.forEachChild(node, (child) => {
      if (found) return;
      found = findCallback(child);
    });
    return found;
  };
  const callback = findCallback(file);
  if (!callback) throw new Error(`provider-workflows: ${fileName} has no defineWorkflow callback`);
  const body = callback.body;
  if (!ts.isBlock(body)) {
    visit(body);
    return values;
  }
  for (const statement of body.statements) visit(statement);
  return values;
}

function firstHeading(markdown: string): string {
  const line = markdown.split('\n').find((entry) => entry.startsWith('# '));
  if (!line) throw new Error('provider-workflows: markdown file has no level-1 heading');
  return line.slice(2).trim();
}

function workflowDocs(root: string, id: string): Record<string, unknown> {
  const path = join(root, 'workflows/docs', `${id}.json`);
  if (!existsSync(path)) throw new Error(`provider-workflows: missing authored workflow docs ${path}`);
  return readJson(path) as Record<string, unknown>;
}

function gatesFrom(root: string, docs: Record<string, unknown>): { gates: unknown[]; refs: { path: string; hash: string }[] } {
  const dir = join(root, 'prompts/_shared');
  const files = readdirSync(dir).filter((name) => /^gates-.*\.md$/.test(name)).sort();
  const angles = (docs['angles'] as { id?: string; file?: string; title: string }[] | undefined) ?? [];
  if (files.length !== angles.length) {
    throw new Error(`provider-workflows: ${files.length} gate files but ${angles.length} documented angles`);
  }
  const gates = files.map((file, index) => {
    const path = join(dir, file);
    const body = readFileSync(path, 'utf8');
    const title = firstHeading(body).replace(/\s+gate$/i, '');
    const id = file.replace(/^gates-|\.md$/g, '');
    const angle = angles[index];
    if (angle === undefined || (angle.id !== undefined && angle.id !== id) || angle.file !== `prompts/_shared/${file}`) {
      throw new Error(`provider-workflows: documented angle ${String(index + 1)} does not name gate ${file}`);
    }
    return { id, file: `prompts/_shared/${file}`, heading: title, title: angle.title, body };
  });
  return {
    gates,
    refs: files.map((file) => ({
      path: `prompts/_shared/${file}`,
      hash: hashOf(readFileSync(join(dir, file), 'utf8')),
    })),
  };
}

function relativePath(root: string, path: string): string {
  return relative(root, path).split(sep).join('/');
}

export function extractWorkflowFacts(root = workflowRoot()) {
  const sourceFiles = [
    'workflows/precommit-review.js',
    'workflows/pr-review-ensemble.js',
    'workflows/docs/precommit-review.json',
    'workflows/docs/pr-review-ensemble.json',
    'workflows/docs/review-gates.json',
    'prompts/_shared/review-spec.json',
    'prompts/_shared/review-core.md',
    'prompts/_shared/review-scope.md',
  ];
  for (const file of sourceFiles) {
    const path = join(root, file);
    if (!existsSync(path) || !statSync(path).isFile()) {
      throw new Error(`provider-workflows: missing source ${path}`);
    }
  }
  const hashes = Object.fromEntries(sourceFiles.map((file) => [file, hashOf(readFileSync(join(root, file), 'utf8'))]));
  const preDocs = workflowDocs(root, 'precommit-review');
  const prDocs = workflowDocs(root, 'pr-review-ensemble');
  const gatesDocs = workflowDocs(root, 'review-gates');
  const precommit = constantsOf(readFileSync(join(root, 'workflows/precommit-review.js'), 'utf8'), 'precommit-review.js');
  const prReview = constantsOf(readFileSync(join(root, 'workflows/pr-review-ensemble.js'), 'utf8'), 'pr-review-ensemble.js');
  const reviewSpec = readJson(join(root, 'prompts/_shared/review-spec.json')) as Record<string, unknown>;
  const { gates, refs: gateRefs } = gatesFrom(root, gatesDocs);

  const facts = {
    precommit: preDocs,
    prReview: prDocs,
    reviewGates: gatesDocs,
    constants: { precommit, prReview },
    shared: {
      reviewSpec,
      core: { path: 'prompts/_shared/review-core.md', heading: firstHeading(readFileSync(join(root, 'prompts/_shared/review-core.md'), 'utf8')) },
      scope: { path: 'prompts/_shared/review-scope.md', heading: firstHeading(readFileSync(join(root, 'prompts/_shared/review-scope.md'), 'utf8')) },
      gates,
    },
    sources: {
      root,
      files: hashes,
    },
  };

  const sourceRefs: ProviderSourceRef[] = [];
  const addFileRef = (fact: string, path: string, symbol?: string) => {
    const id = `${fact.replaceAll('.', '-').replaceAll('/', '-')}-${symbol ?? path.replaceAll(/[^a-z0-9]+/gi, '-')}`;
    sourceRefs.push({
      id,
      owner: 'workflows',
      fact,
      path,
      ...(symbol === undefined ? {} : { symbol }),
      hash: hashes[path] ?? hashOf(readFileSync(join(root, path), 'utf8')),
    });
  };
  addFileRef('precommit', 'workflows/precommit-review.js');
  addFileRef('prReview', 'workflows/pr-review-ensemble.js');
  addFileRef('precommit', 'workflows/docs/precommit-review.json');
  addFileRef('prReview', 'workflows/docs/pr-review-ensemble.json');
  addFileRef('reviewGates', 'workflows/docs/review-gates.json');
  addFileRef('shared.reviewSpec', 'prompts/_shared/review-spec.json');
  addFileRef('shared.core', 'prompts/_shared/review-core.md');
  addFileRef('shared.scope', 'prompts/_shared/review-scope.md');
  for (const gate of gateRefs) addFileRef('shared.gates', gate.path);
  for (const [name] of Object.entries(precommit)) addFileRef(`constants.precommit.${name}`, 'workflows/precommit-review.js', name);
  for (const [name] of Object.entries(prReview)) addFileRef(`constants.prReview.${name}`, 'workflows/pr-review-ensemble.js', name);
  return { facts, sourceRefs, sources: sourceFiles };
}

export function buildWorkflowBundle(options: { root?: string } = {}): ProviderBundle {
  const root = options.root ?? workflowRoot();
  const extracted = extractWorkflowFacts(root);
  return {
    protocol: PROTOCOL_VERSION,
    provider: { id: 'workflows', language: 'javascript', version: '0.1.0' },
    capabilities: ['facts'],
    sources: extracted.sources.map((path) => ({ path, role: 'workflow' })),
    facts: { workflows: extracted.facts as unknown as Record<string, unknown> },
    sourceRefs: extracted.sourceRefs,
  };
}
