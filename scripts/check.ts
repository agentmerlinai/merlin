/* Changed-only verification funnel. Static checks and targeted geometry run
   on every edit; risky shared edits escalate to the full gate unless the caller
   passes --no-full. Selection is printed so the chosen lane is auditable. */
import { execFileSync, spawnSync } from 'node:child_process';
import { checkRoutes, findRoute, routeForComponent } from './check-ui.ts';
import type { Route } from './check-ui.ts';

const ROOT = new URL('..', import.meta.url).pathname;
const RISKY = [
  'packages/theme/tokens.ts', 'packages/theme/typography.ts', 'packages/theme/scale.ts',
  'packages/theme/fonts.ts', 'packages/theme/rules.ts', 'packages/theme/layout.ts',
  'packages/theme/measure.ts', 'packages/surface/catalog.ts', 'packages/ui/src/styles/layouts.css',
  'apps/web/routes.ts', 'apps/web/routes.json',
];
const UI_UNIT = [
  'tests/unit/components.test.ts', 'tests/unit/contract.test.ts',
  'tests/unit/surface.test.ts', 'tests/unit/icons.test.ts', 'tests/unit/coverage.test.ts',
];

type Selection = {
  components: Set<string>; routes: Set<string>; docs: boolean; risky: string[]; unit: boolean;
  batch: boolean; engine: boolean; tools: boolean;
};

const BATCH_UNIT = ['tests/unit/batch-catalog.test.ts', 'tests/unit/batch-estimation.test.ts'];
const ENGINE_UNIT = ['tests/unit/engine.test.ts', 'tests/unit/provider-workflows.test.ts'];

function changedFiles(): string[] {
  const output = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
  return output.split('\n').filter(Boolean).map((line) => line.slice(3).split(' -> ').pop() ?? '');
}

function componentName(file: string): string | null {
  const match = file.match(/^packages\/ui\/src\/components\/([^/]+)\//)
    ?? file.match(/^apps\/web\/src\/pages\/design-system\/showcases\/([A-Za-z0-9]+)Showcase\.tsx$/);
  if (!match?.[1]) return null;
  return match[1];
}

function selectRoutes(files: string[]): Set<string> {
  const paths = new Set<string>();
  for (const file of files) {
    const match = file.match(/apps\/web\/src\/pages\/([^/]+)\//);
    if (!match?.[1]) continue;
    const route = findRoute(match[1]);
    if (route) paths.add(route.path);
  }
  return paths;
}

function select(files: string[]): Selection {
  const components = new Set<string>();
  const risky: string[] = [];
  for (const file of files) {
    if (RISKY.some((entry) => file === entry || file.startsWith('packages/theme/scale.ts'))) risky.push(file);
    const name = componentName(file);
    if (name) components.add(name);
  }
  const unit = files.some((file) => /\.(?:tsx?|css)$/.test(file) && !/^tests\//.test(file));
  const batch = files.some((file) =>
    file.startsWith('apps/web/src/pages/batch/') || /^apps\/web\/src\/data\/batch-/.test(file)
    || file === 'tests/unit/batch-catalog.test.ts' || file === 'tests/unit/batch-estimation.test.ts');
  const engine = files.some((file) =>
    file.startsWith('packages/engine/') || /^packages\/provider-[^/]+\//.test(file));
  const tools = files.some((file) => file.startsWith('tools/'));
  return {
    components, routes: selectRoutes(files), docs: files.some((file) => file.endsWith('.md')), risky, unit, batch, engine, tools,
  };
}

function run(label: string, command: string, args: string[]): boolean {
  console.log(`check: ${label}`);
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' });
  return result.status === 0;
}

function routeList(selection: Selection): Route[] {
  const routes = new Map<string, Route>();
  for (const path of selection.routes) {
    const route = findRoute(path);
    if (route) routes.set(route.path, route);
  }
  for (const name of selection.components) {
    const route = routeForComponent(name);
    if (!route) throw new Error(`check: no component route for "${name}"`);
    routes.set(route.path, route);
  }
  return [...routes.values()];
}

function printSelection(files: string[], selection: Selection, routes: Route[]): void {
  console.log(`check: ${files.length} changed file(s)`);
  console.log(`check: components=[${[...selection.components].join(', ') || '-'}] routes=[${routes.map((route) => route.path).join(', ') || '-'}]`);
  console.log(`check: risky=[${selection.risky.join(', ') || '-'}]`);
  console.log(`check: lanes batch=${selection.batch} engine=${selection.engine} tools=${selection.tools}`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const files = changedFiles();
  const selection = select(files);
  const routes = routeList(selection);
  printSelection(files, selection, routes);

  if (selection.risky.length > 0 && !args.includes('--no-full')) {
    console.log(`check: escalate to full gate (${selection.risky.slice(0, 3).join(', ')})`);
    process.exit(run('verify', 'npm', ['run', 'verify']) ? 0 : 1);
  }

  let ok = run('lint', 'npm', ['run', 'lint']);
  if (selection.unit) {
    ok = run('unit', 'node', ['--import', 'tsx', '--test', ...UI_UNIT]) && ok;
  }
  if (selection.docs) ok = run('docs unit', 'node', ['--import', 'tsx', '--test', 'tests/unit/docs.test.ts']) && ok;
  if (selection.batch) ok = run('batch unit', 'node', ['--import', 'tsx', '--test', ...BATCH_UNIT]) && ok;
  if (selection.engine) ok = run('engine unit', 'node', ['--import', 'tsx', '--test', ...ENGINE_UNIT]) && ok;
  if (selection.tools) ok = run('docs verify', 'npm', ['run', 'docs:verify']) && ok;

  if (routes.length > 0) {
    console.log(`check: geometry ${routes.map((route) => route.path).join(', ')}`);
    const failures = await checkRoutes(routes);
    if (failures.length > 0) {
      console.error(failures.join('\n'));
      ok = false;
    }
  }

  if (args.includes('--visual')) {
    ok = run('hero visual', 'npx', [
      'playwright', 'test', 'tests/visual/site.spec.ts',
    ]) && ok;
  }

  if (routes.length === 0 && !selection.docs && !selection.batch && !selection.engine && !selection.tools && selection.risky.length === 0) {
    console.log('check: no mapped target; run npm run verify when this change lands');
  }
  process.exit(ok ? 0 : 1);
}

await main();
