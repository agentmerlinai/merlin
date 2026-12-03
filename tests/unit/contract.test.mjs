/* The design-system contract. These gates fail when a component reaches under
   the semantic layer, when an override source loses its fixed rank, or when a
   literal value bypasses the token system. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { THEME_LAYERS, clampDensity, DENSITY_RANGE } from '../../packages/theme/axes.js';
import { CSS_HEADER, generateCSS, computeTheme, DEFAULT_THEME } from '../../packages/theme/tokens.js';
import { themeSchema } from '../../packages/theme/schema.js';
import { mergeLayers } from '../../packages/theme/merge.js';
import { iconKitGateCss, registerIconKit } from '../../packages/theme/kits.js';
import { layoutCss } from '../../packages/theme/layout.js';
import { DESIGN_RULES } from '../../packages/theme/rules.js';

const ROOT = resolve(import.meta.dirname, '../..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const semantic = read('packages/theme/semantic.css');

/* Generated sheets are artifacts of the live registries. These gates run
   before any test mutates the registry, so the file and the writer must agree
   exactly. A red gate means `npm run generate` was not run. */
test('generated: icon-kits.css matches the kit registry', () => {
  assert.equal(read('packages/theme/icon-kits.css'), iconKitGateCss());
});

test('generated: semantic.css matches the token engine', () => {
  assert.equal(read('packages/theme/semantic.css'), CSS_HEADER + generateCSS(undefined, false));
});

test('generated: layout.css matches the layout axis', () => {
  assert.equal(read('packages/theme/layout.css'), layoutCss());
});

test('generated: schema.json matches the registries', () => {
  assert.deepEqual(JSON.parse(read('packages/theme/schema.json')), themeSchema());
});

test('layers: generated sheet declares the contract order first', () => {
  const first = semantic.replace(/^\/\*[\s\S]*?\*\/\s*/, '').trim().split('\n')[0];
  assert.equal(first, `@layer ${THEME_LAYERS.join(', ')};`);
  for (const layer of THEME_LAYERS) {
    assert.match(semantic, new RegExp(`@layer ${layer.replace('.', '\\.')} \\{`), layer);
  }
});

test('merge: partial overrides inherit the computed floor', () => {
  const { config } = mergeLayers([
    { source: 'computed', config: { colors: { primaryHue: 280, palette: { primary: { 500: '#111111' } } } } },
    { source: 'user', config: { colors: { palette: { primary: { 500: '#222222' } } } } },
  ]);
  assert.equal(config.colors.primaryHue, 280);
  assert.equal(config.colors.palette.primary[500], '#222222');
});

test('merge: arrays replace, null resets to the computed floor', () => {
  const { config, provenance } = mergeLayers([
    { source: 'computed', config: { size: [1, 2, 3], radius: 'soft' } },
    { source: 'user', config: { size: [4, 5], radius: null } },
  ]);
  assert.deepEqual(config.size, [4, 5]);
  assert.equal(config.radius, 'soft');
  assert.equal(provenance.size.source, 'user');
  assert.equal(provenance.radius.source, 'computed');
});

test('merge: provenance names the winning layer', () => {
  const { provenance } = mergeLayers([
    { source: 'computed', config: { type: { preset: 'monaspace' }, radius: 'soft' } },
    { source: 'pack', config: { type: { preset: 'plex' } } },
    { source: 'user', config: { radius: 'sharp' } },
  ]);
  assert.equal(provenance['type.preset'].source, 'pack');
  assert.equal(provenance.radius.source, 'user');
});

test('density: clamps to the declared range', () => {
  assert.equal(clampDensity(1.5), DENSITY_RANGE[1]);
  assert.equal(clampDensity(0.5), DENSITY_RANGE[0]);
  assert.equal(clampDensity('nope'), 1);
});

function componentSheets() {
  const dir = join(ROOT, 'packages/ui/src/components');
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const base = join(dir, entry.name);
      return readdirSync(base)
        .filter((file) => file.endsWith('.css'))
        .map((file) => [join(base, file), readFileSync(join(base, file), 'utf8')]);
    });
}

test('components: no raw colour, no colour primitive step', () => {
  for (const [file, source] of componentSheets()) {
    assert.doesNotMatch(source, /#[0-9a-f]{3,8}\b/i, `${file}: raw hex`);
    assert.doesNotMatch(
      source,
      /var\(--color-(primary|accent|error|warning|success|neutral)-\d/,
      `${file}: reached under the semantic colour layer`
    );
  }
});

test('components: dimensions use tokens, not literals', () => {
  for (const [file, source] of componentSheets()) {
    const declarations = source
      .split('\n')
      /* A query breakpoint is the one length a component may spell: media and
         container queries are the same exemption. */
      .filter((line) => !/^@(media|container)\b/.test(line.trim()))
      .join('\n');
    const literal = [...declarations.matchAll(/(?<![\w.-])(\d+(?:\.\d+)?)px/g)]
      .map(([value]) => value);
    assert.deepEqual(literal, [], `${file}: literal dimensions`);
  }
});

/* A rule that names a token family the engine never emits is dead text: an
   agent follows it and writes a property that resolves to nothing. */
test('rules: every spacing role names a live token family', () => {
  const { spacingSemantic } = computeTheme(DEFAULT_THEME);
  const names = Object.keys(spacingSemantic);
  for (const { role, tokens } of DESIGN_RULES['spacing.roles'].roles) {
    const prefix = tokens.replace('*', '');
    const family = prefix.slice('--space-'.length, -1);
    assert.equal(family, role, `${tokens}: the family does not name the role`);
    assert.ok(names.some((name) => name.startsWith(prefix)), `${tokens}: the engine emits no step`);
  }
  assert.ok(DESIGN_RULES['spacing.proximity'].floor > 1,
    'a floor below 2 cannot separate two roles');
});

/* A reveal rule names the motion tokens an agent must read. A name the engine
   never emits would send the agent to a property that resolves to nothing. */
test('rules: every rule bound names live motion tokens', () => {
  const { primitives } = computeTheme(DEFAULT_THEME);
  for (const [id, rule] of Object.entries(DESIGN_RULES)) {
    const named = (rule.bound ?? '').match(/--(?:motion|ease)-[\w-]+/g) ?? [];
    for (const name of named) {
      assert.ok(name in primitives, `${id}: ${name} is not emitted`);
    }
  }
  assert.ok((DESIGN_RULES['motion.reveal'].bound.match(/--(?:motion|ease)-[\w-]+/g) ?? []).length > 0,
    'the reveal rule names the motion axis');
  assert.ok(DESIGN_RULES['disclosure.anchor'].bound.length > 0,
    'the anchor rule must state a measurable bound');
  assert.ok(DESIGN_RULES['motion.delta'].bound.includes('motion.instant'),
    'the delta rule names the list that exempts a property');
});


test('icons: a registered kit generates its own visibility gate', () => {
  registerIconKit({ key: 'fixture', label: 'Fixture', sprite: 'fx', shapeRendering: 'crispEdges' });
  const generated = iconKitGateCss();
  assert.match(generated, /data-icon-kit="fixture"/);
  assert.match(generated, /use\[data-kit="fixture"\]/);
  assert.match(generated, /shape-rendering: crispEdges/);
});

/* The token and component layers are system CSS: a component must win by the
   layer order, never by shouting. Page-level motion gates may still force a
   pose; they are not part of this contract. */
test('css: no system sheet uses !important', () => {
  const dirs = [join(ROOT, 'packages/theme'), join(ROOT, 'packages/ui/src')];
  const files = [];
  const walk = (path) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const next = join(path, entry.name);
      if (entry.isDirectory()) walk(next);
      else if (entry.name.endsWith('.css')) files.push(next);
    }
  };
  dirs.forEach(walk);
  assert.ok(files.length > 0);
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /!important/, file);
  }
});

/* The agent contract is generated from the same registries as the sheet. An
   agent that reads it must never see a value the engine no longer produces, so
   the file and the writer are compared byte for byte. */
test('agents: every generated artifact matches its source', async () => {
  /* Regenerate in a child process: the registry mutations above must not leak
     into this comparison. One pipeline writes every artifact, so this gate
     covers the public contract, the kit manifest, and the page model. */
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, readFileSync: readFile, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'docs-model-'));
  const pairs = [
    ['apps/web/public/design-system.json', 'apps/web/public/design-system.json'],
    ['apps/web/public/llms.txt', 'apps/web/public/llms.txt'],
    ['apps/web/public/design-system/tokens.json', 'apps/web/public/design-system/tokens.json'],
    ['apps/web/public/design-system/components.json', 'apps/web/public/design-system/components.json'],
    ['apps/web/public/design-system/model.json', 'apps/web/public/design-system/model.json'],
    ['apps/web/public/design-system/dtcg.json', 'apps/web/public/design-system/dtcg.json'],
    ['apps/web/public/design-system/dtcg.dark.json', 'apps/web/public/design-system/dtcg.dark.json'],
    ['packages/theme/design-system.json', 'packages/theme/design-system.json'],
    ['packages/theme/llms.txt', 'packages/theme/llms.txt'],
    ['packages/theme/design-system/tokens.json', 'packages/theme/design-system/tokens.json'],
    ['packages/theme/design-system/components.json', 'packages/theme/design-system/components.json'],
    ['packages/docs-model/model.json', 'apps/web/public/design-system/model.json'],
    ['packages/theme/design-system/dtcg.json', 'packages/theme/design-system/dtcg.json'],
    ['packages/theme/design-system/dtcg.dark.json', 'packages/theme/design-system/dtcg.dark.json'],
    ['packages/ui/kit-manifest.json', 'packages/ui/kit-manifest.json'],
    ['packages/docs-model/model.json', 'packages/docs-model/model.json'],
  ];
  try {
    execFileSync(process.execPath, [join(ROOT, 'packages/docs-model/cli.mjs'), 'generate', '--out', dir], { stdio: 'pipe' });
    for (const [generated, committed] of pairs) {
      assert.equal(readFile(join(dir, generated), 'utf8'), read(committed),
        `${committed} is stale: run npm run generate`);
    }
    assert.ok(readFile(join(dir, 'apps/web/public/llms.txt'), 'utf8').length < 4096, 'llms.txt stays under 4 KB');
    assert.ok(readFile(join(dir, 'apps/web/public/design-system.json'), 'utf8').length < 49152,
      'design-system.json stays an index plus pack configs, not a value dump');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
