/* The L3 compiler. It proves a typed surface against the catalog, the slot
   contract, and the page law, then publishes the agent contract. Node-only:
   the compiler imports no React and no page code. */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  SURFACE_COMPONENTS,
  SURFACE_RULES,
  SURFACE_SOURCE,
  catalogJsonSchema,
  surfaceComponentData,
  surfacePrompt,
  type ComponentGuidance,
  type GuidanceByL2,
  type SurfaceComponentDefinition,
  type SurfaceComponentName,
  type SurfaceElement,
  type SurfaceSource,
} from './catalog.ts';
import katex from 'katex';
import type { ManifestEntry } from '@merlin/ui/contract';
import type { SurfaceDefinition } from './source.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const INTERNAL = /^\/(?!\/)/;
const ABSOLUTE = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;

export type RouteRef = {
  readonly id: string;
  readonly path: string;
  readonly kind: string;
};

export type CompileOptions = {
  routes?: readonly RouteRef[];
  diagramIds?: readonly string[];
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const normalizePath = (path: string) => (path.endsWith('/') ? path : `${path}/`);
const refsOf = (element: SurfaceElement): readonly string[] => {
  const slots = (element.slots ?? {}) as Record<string, readonly string[] | undefined>;
  return [...(element.children ?? []), ...Object.values(slots).flatMap((ids) => ids ?? [])];
};

const linkOf = (value: unknown): string | undefined => {
  if (!isObject(value)) return undefined;
  const link = value['link'];
  if (!isObject(link)) return undefined;
  return typeof link['href'] === 'string' ? link['href'] : undefined;
};

function formatIssues(issues: readonly { path: readonly PropertyKey[]; message: string }[]) {
  return issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.map(String).join('.') : 'source';
    return `${path}: ${issue.message}`;
  });
}

function treeProblems(elements: Record<string, SurfaceElement>, root: string) {
  const problems: string[] = [];
  const visited = new Set<string>();
  const stack = new Set<string>();

  const visit = (id: string, path: string) => {
    const element = elements[id];
    if (!element) {
      problems.push(`${path}: child "${id}" is missing`);
      return;
    }
    if (stack.has(id)) {
      problems.push(`${path}: cycle through "${id}"`);
      return;
    }
    if (visited.has(id)) {
      problems.push(`${path}: "${id}" has more than one parent`);
      return;
    }
    visited.add(id);
    stack.add(id);
    for (const child of refsOf(element)) visit(child, `${path} > ${child}`);
    stack.delete(id);
  };

  visit(root, root);
  for (const id of Object.keys(elements)) {
    if (!visited.has(id)) problems.push(`element "${id}" is unreachable from root`);
  }
  return problems;
}

function slotProblems(elements: Record<string, SurfaceElement>) {
  return Object.entries(elements).flatMap(([id, element]) => {
    const definition = SURFACE_COMPONENTS[element.type];
    const problems: string[] = [];
    const allowed = new Set<string>(definition.slots);
    const slotNames = Object.keys(element.slots ?? {});
    if (slotNames.includes('default')) problems.push(`element "${id}": use children for the default slot`);
    for (const slot of slotNames) {
      if (!allowed.has(slot)) problems.push(`element "${id}": slot "${slot}" is not allowed`);
    }
    if ((element.children?.length ?? 0) > 0 && !allowed.has('default')) {
      problems.push(`element "${id}": ${element.type} has no default slot`);
    }
    const slots = (element.slots ?? {}) as Record<string, readonly string[] | undefined>;
    for (const slot of definition.requiredSlots) {
      const count = slot === 'default' ? (element.children?.length ?? 0) : (slots[slot]?.length ?? 0);
      if (count === 0) problems.push(`element "${id}": required slot "${slot}" is empty`);
    }
    return problems;
  });
}

function headingProblems(elements: Record<string, SurfaceElement>) {
  const levelOne = Object.values(elements).filter((element) => {
    if (element.type === 'Header') return element.props.level === 1;
    if (element.type === 'PageHeader') return (element.props.level ?? 1) === 1;
    return false;
  });
  return levelOne.length === 1 ? [] : [`expected one level-1 heading; found ${String(levelOne.length)}`];
}

function rootProblems(root: SurfaceElement | undefined) {
  if (!root) return ['root is missing'];
  if (root.type !== 'PageFrame') return [`root is ${root.type}; expected PageFrame`];
  return [];
}

/* A document page takes its reading order from the shell pager. Its closing
   band states what the page proved and renders no door: a link there is a
   second navigation owner the pager cannot see. The band is also the page's
   last block, so "close" means the end. */
const CLOSE_LINK_TYPES: ReadonlySet<string> = new Set(['ButtonLink', 'CTAGroup', 'CardLink', 'LinkList']);

function carriesLink(elements: Record<string, SurfaceElement>, id: string, seen = new Set<string>()): boolean {
  const element = elements[id];
  if (!element || seen.has(id)) return false;
  seen.add(id);
  return CLOSE_LINK_TYPES.has(element.type) || refsOf(element).some((child) => carriesLink(elements, child, seen));
}

function closeBandProblems(
  definition: SurfaceDefinition,
  root: SurfaceElement | undefined,
  elements: Record<string, SurfaceElement>,
) {
  if (definition.frame !== 'document') return [];
  const bands = Object.keys(elements).filter((id) => {
    const element = elements[id];
    return element?.type === 'PageHeader' && element.props.spacing === 'close';
  });
  const problems: string[] = [];
  if (bands.length > 1) problems.push(`expected one closing band; found ${String(bands.length)}`);
  const top = root?.children ?? [];
  for (const id of bands) {
    if (top[top.length - 1] !== id) problems.push(`closing band "${id}" must be the last top-level block`);
    if (carriesLink(elements, id)) problems.push(`closing band "${id}": a document closes with the shell pager, not a link`);
  }
  return problems;
}

function sectionProblems(root: SurfaceElement | undefined, elements: Record<string, SurfaceElement>) {
  if (!root) return [];
  return (root.children ?? []).flatMap((id) => {
    const element = elements[id];
    if (!element) return [];
    const declared = (element.props as Record<string, unknown>)['id'];
    return declared === id ? [] : [`top-level element "${id}" must declare props.id "${id}"`];
  });
}

function linkValues(elements: Record<string, SurfaceElement>) {
  const links: string[] = [];
  for (const element of Object.values(elements)) {
    if (element.type === 'CTAGroup') {
      links.push(element.props.primary.href);
      if (element.props.secondary) links.push(element.props.secondary.href);
    }
    if (element.type === 'ButtonLink') links.push(element.props.href);
    if (element.type === 'CardLink') links.push(element.props.href);
    if (element.type === 'LinkList') {
      for (const link of element.props.links) links.push(link.href);
    }
    if (element.type === 'Prose') {
      for (const block of element.props.blocks) {
        if (block.kind === 'h3') continue;
        const runs = block.kind === 'p' || block.kind === 'quote' ? [block.runs] : block.items;
        for (const run of runs.flat()) {
          const link = linkOf(run);
          if (link) links.push(link);
        }
      }
    }
    if (element.type === 'Table') {
      for (const row of element.props.rows) {
        for (const value of row) {
          const link = linkOf(value);
          if (link) links.push(link);
        }
      }
    }
  }
  return links;
}

function linkProblems(links: readonly string[], routes: readonly RouteRef[], primaryAction?: string) {
  const problems: string[] = [];
  const paths = new Set(routes.map((route) => normalizePath(route.path)));
  for (const link of links) {
    if (link.startsWith('#')) continue;
    /* A fragment names a block on the target page; the page law checks the
       route, and the render test checks the anchor. */
    const target = link.split('#')[0] ?? link;
    if (INTERNAL.test(target)) {
      if (!paths.has(normalizePath(target))) problems.push(`link "${link}" has no route`);
    } else if (!ABSOLUTE.test(target)) {
      problems.push(`link "${link}" is neither a site path nor an absolute URL`);
    }
  }
  if (primaryAction && !links.includes(primaryAction)) problems.push(`primary action "${primaryAction}" is not linked`);
  return problems;
}

function diagramProblems(elements: Record<string, SurfaceElement>, diagramIds: readonly string[]) {
  const diagrams = new Set(diagramIds);
  return Object.entries(elements).flatMap(([id, element]) =>
    element.type === 'Diagram' && !diagrams.has(element.props.id)
      ? [`element "${id}": diagram "${element.props.id}" is not compiled`]
      : [],
  );
}

function tableProblems(elements: Record<string, SurfaceElement>) {
  return Object.entries(elements).flatMap(([id, element]) => {
    if (element.type !== 'Table') return [];
    const width = element.props.columns.length;
    return element.props.rows.flatMap((row, index) =>
      row.length === width ? [] : [`element "${id}": row ${String(index + 1)} has ${String(row.length)} cells; expected ${String(width)}`],
    );
  });
}

/* A field ledger is one record's rows. Side by side in a Split each ledger
   computes its own row heights, so the rules drift. Compare with a Table. */
function ledgerSplitProblems(elements: Record<string, SurfaceElement>) {
  const countLedgers = (id: string, seen = new Set<string>()): number => {
    const element = elements[id];
    if (!element || seen.has(id)) return 0;
    seen.add(id);
    const own = element.type === 'DefinitionList' && element.props.variant === 'field' ? 1 : 0;
    return own + refsOf(element).reduce((total, child) => total + countLedgers(child, seen), 0);
  };
  return Object.entries(elements).flatMap(([id, element]) => {
    if (element.type !== 'Split') return [];
    const count = (element.children ?? []).reduce((total, child) => total + countLedgers(child), 0);
    return count > 1
      ? [`element "${id}": Split pairs ${String(count)} field ledgers as columns; stack them with Stack for independent records, or compare columns with Table`]
      : [];
  });
}

function routeProblems(definition: SurfaceDefinition, routes: readonly RouteRef[], elements: Record<string, SurfaceElement>) {
  const route = routes.find((item) => item.id === definition.id);
  if (!route) return [`surface id "${definition.id}" has no route`];
  const { primaryAction } = definition;
  if (primaryAction === undefined) {
    if (definition.frame !== 'document') return ['primary action is required on a page frame'];
  } else {
    if (!primaryAction.startsWith('/')) return [`primary action "${primaryAction}" must be a site path`];
    const target = primaryAction.split('#')[0] ?? primaryAction;
    if (!routes.some((item) => normalizePath(item.path) === normalizePath(target))) {
      return [`primary action "${primaryAction}" has no route`];
    }
  }
  if (!route.path.startsWith('/design-system/')) {
    return Object.entries(elements).flatMap(([id, element]) =>
      (SURFACE_COMPONENTS[element.type] as SurfaceComponentDefinition).scope === 'design-system'
        ? [`element "${id}": ${element.type} is only allowed on a design-system route`]
        : [],
    );
  }
  return [];
}

export function compileSurface(definition: SurfaceDefinition, options: CompileOptions = {}) {
  const { routes = [], diagramIds = [] } = options;
  if (!definition.id) throw new Error('surface: id is required');

  const parsed = SURFACE_SOURCE.safeParse(definition.source);
  if (!parsed.success) {
    throw new Error(`surface ${definition.id}:\n${formatIssues(parsed.error.issues).map((problem) => `  ${problem}`).join('\n')}`);
  }
  const source = parsed.data as SurfaceSource;
  const root = source.elements[source.root];
  const problems = [
    ...rootProblems(root),
    ...treeProblems(source.elements, source.root),
    ...slotProblems(source.elements),
    ...sectionProblems(root, source.elements),
    ...headingProblems(source.elements),
    ...closeBandProblems(definition, root, source.elements),
    ...linkProblems(linkValues(source.elements), routes, definition.primaryAction),
    ...diagramProblems(source.elements, diagramIds),
    ...tableProblems(source.elements),
    ...ledgerSplitProblems(source.elements),
    ...routeProblems(definition, routes, source.elements),
  ];
  if (problems.length > 0) {
    throw new Error(`surface ${definition.id}:\n${problems.map((problem) => `  ${problem}`).join('\n')}`);
  }
  return source;
}

/* Coverage is the final law. It is enforced once every route has a surface;
   the migration runs it as an explicit gate so a half-converted tree stays
   buildable. */
export function coverageProblems(surfaceIds: readonly string[], routes: readonly RouteRef[]) {
  const ids = new Set(surfaceIds);
  const required = routes.filter((route) => route.kind !== 'probe' && route.path !== '/design-system/probe/');
  const missing = required.filter((route) => !ids.has(route.id)).map((route) => `route "${route.id}" has no surface`);
  const unknown = [...ids].filter((id) => !routes.some((route) => route.id === id)).map((id) => `surface "${id}" has no route`);
  return [...missing, ...unknown];
}

type SurfaceModule = { default?: SurfaceDefinition; surfaces?: readonly SurfaceDefinition[] };

/* Surfaces live beside their route (one folder per screen). Discovery walks
   the route tree recursively: a `*.surface.ts` in any page folder is a
   surface, and anything else there is private to that folder. */
async function discover(root: string, dir: string) {
  const directory = join(root, dir);
  if (!existsSync(directory)) return [] as { file: string; definition: SurfaceDefinition }[];
  const files: string[] = [];
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.surface.ts')) files.push(relative(root, full));
    }
  };
  walk(directory);
  files.sort();
  const found: { file: string; definition: SurfaceDefinition }[] = [];
  for (const file of files) {
    const module = (await import(pathToFileURL(join(root, file)).href)) as SurfaceModule;
    const exported = module.surfaces ?? (module.default ? [module.default] : []);
    for (const definition of exported) found.push({ file, definition });
  }
  return found;
}

function duplicateProblems(found: readonly { file: string; definition: SurfaceDefinition }[]) {
  const seen = new Map<string, string>();
  return found.flatMap(({ file, definition }) => {
    const previous = seen.get(definition.id);
    seen.set(definition.id, file);
    return previous ? [`surface id "${definition.id}" is declared in ${previous} and ${file}`] : [];
  });
}

/* The build joins the component contracts to the surface catalog. One owner for
   the selection guidance, published where the agent chooses a structure. */
function guidanceFrom(components: readonly ManifestEntry[]): GuidanceByL2 {
  const guidance: Record<string, ComponentGuidance> = {};
  for (const { name, contract } of components) {
    const { docs } = contract;
    if (!docs) continue;
    guidance[name] = {
      when: docs.when,
      ...(docs.instead === undefined ? {} : { instead: docs.instead }),
      ...(contract.relation === undefined ? {} : { relation: contract.relation }),
    };
  }
  return guidance;
}

function publishedArtifacts(
  found: readonly { definition: SurfaceDefinition }[],
  routes: readonly RouteRef[],
  guidance: GuidanceByL2,
) {
  const components = surfaceComponentData(guidance);
  const json = {
    $comment: 'Generated by @merlin/surface from packages/surface/catalog.ts. Do not edit.',
    version: 2,
    protocol: 1,
    rules: SURFACE_RULES,
    components,
    surfaces: found.map(({ definition }) => ({
      id: definition.id,
      primaryAction: definition.primaryAction ?? null,
      route: routes.find((route) => route.id === definition.id)?.path ?? null,
    })),
    schema: catalogJsonSchema(),
  };
  const list = found
    .map(({ definition }) =>
      definition.primaryAction === undefined
        ? `- \`${definition.id}\`: the shell owns navigation`
        : `- \`${definition.id}\`: primary action \`${definition.primaryAction}\``,
    )
    .join('\n');
  return {
    json,
    md: `# Merlin surface catalog\n\nGenerated by @merlin/surface from \`packages/surface/catalog.ts\`. Do not edit.\n\n## Surfaces\n\n${list}\n\n## Components\n\n${surfacePrompt(guidance)}\n`,
  };
}

/* Math elements and inline math runs compile here, once, at generate time:
   TeX in, markup out, keyed by the exact source string plus display mode.
   The converter is a dependency of this node-only module, so no math
   JavaScript can reach the client graph; the artifact is pure data the app
   binding looks up. */
function convertMath(tex: string, display: boolean): string {
  return katex.renderToString(tex, {
    displayMode: display,
    output: 'htmlAndMathml',
    throwOnError: true,
    strict: 'error',
    trust: false,
    maxExpand: 1000,
  });
}

function mathKey(tex: string, display: boolean): string {
  return `${display ? 'd' : 'i'}:${tex}`;
}

/* Inline math runs hide inside any props tree (prose blocks, table cells,
   definition details, list items). A run object is exactly `{ math: tex }`;
   walk props values and collect those strings for inline conversion. */
function collectMathRuns(value: unknown, out: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectMathRuns(item, out);
    return;
  }
  if (value === null || typeof value !== 'object') return;
  const record = value as Record<string, unknown>;
  if (typeof record['math'] === 'string' && Object.keys(record).length === 1) out.add(record['math']);
  for (const child of Object.values(record)) collectMathRuns(child, out);
}

function compiledMath(found: readonly { definition: SurfaceDefinition }[]): Map<string, string> {
  const byKey = new Map<string, string>();
  const convert = (tex: string, display: boolean, where: string): void => {
    const key = mathKey(tex, display);
    if (byKey.has(key)) return;
    try {
      byKey.set(key, convertMath(tex, display));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`${where}: math: ${detail}`);
    }
  };
  for (const { definition } of found) {
    for (const [id, element] of Object.entries(definition.source.elements)) {
      const where = `surface ${definition.id} element "${id}"`;
      if (element.type === 'Math') {
        const { tex } = element.props;
        convert(tex, element.props.display !== false, where);
      }
      const runs = new Set<string>();
      collectMathRuns(element.props, runs);
      for (const tex of runs) convert(tex, false, where);
    }
  }
  return byKey;
}

function mathArtifact(byKey: ReadonlyMap<string, string>): string {
  const body = JSON.stringify(Object.fromEntries(byKey), null, 2);
  return [
    '/* Generated by @merlin/surface from Math elements in *.surface.ts. Do not edit. */',
    `const MATH_BY_TEX: Readonly<Record<string, string>> = ${body};`,
    '',
    'export function compiledMath(tex: string, display: boolean): string | undefined {',
    "  return MATH_BY_TEX[`${display ? 'd' : 'i'}:${tex}`];",
    '}',
    '',
  ].join('\n');
}

export async function buildSurfaceArtifacts({
  root = ROOT,
  dir,
  publicDir,
  routes = [],
  components,
  diagramIds = [],
  requireCoverage = false,
  mathOutDir,
}: {
  root?: string;
  dir: string;
  publicDir: string;
  routes?: readonly RouteRef[];
  components: readonly ManifestEntry[];
  diagramIds?: readonly string[];
  requireCoverage?: boolean;
  mathOutDir?: string;
}) {
  const found = await discover(root, dir);
  const files = new Map<string, string>();
  const ids = found.map(({ definition }) => definition.id);
  const problems = [...duplicateProblems(found)];
  if (requireCoverage) problems.push(...coverageProblems(ids, routes));
  if (problems.length > 0) throw new Error(problems.map((problem) => `surface: ${problem}`).join('\n'));

  for (const { definition } of found) compileSurface(definition, { routes, diagramIds });

  const docs = publishedArtifacts(found, routes, guidanceFrom(components));
  files.set(`${publicDir}/surfaces.json`, `${JSON.stringify(docs.json, null, 2)}\n`);
  files.set(`${publicDir}/surfaces.md`, docs.md);
  const math = compiledMath(found);
  if (math.size > 0 && mathOutDir === undefined) {
    throw new Error('surface: Math elements need a math outDir so the compiled artifact has one owner');
  }
  if (mathOutDir !== undefined) files.set(`${mathOutDir}/math.ts`, mathArtifact(math));
  return { files, ids, definitions: found.map(({ definition }) => definition) };
}

export function checkSurfaceArtifacts(files: Map<string, string>, { root = ROOT } = {}) {
  const stale: string[] = [];
  for (const [relative, body] of files) {
    const file = join(root, relative);
    if (!existsSync(file) || readFileSync(file, 'utf8') !== body) stale.push(relative);
  }
  return stale;
}

export function surfaceOutputPaths({ root = ROOT, dir, publicDir }: { root?: string; dir: string; publicDir: string }) {
  const directory = join(root, dir);
  if (!existsSync(directory)) return [];
  return [`${publicDir}/surfaces.json`, `${publicDir}/surfaces.md`];
}

export type { SurfaceComponentName };
