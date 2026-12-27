import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { AXIS_SPEC } from '../../packages/theme/axis-spec.ts';
import { DESIGN_RULES } from '../../packages/theme/rules.ts';
import { DEFAULT_SCALE, REQUIRED_ROLES } from '../../packages/theme/scale.ts';

/* The prose docs are a fourth copy of the system unless they are checked.
   Reference tables are generated (the `/design-system/reference/` page reads the
   live registries), so the markdown names tokens and explains intent — it never
   restates a value. These gates fail on the file line that breaks the rule,
   which is the fastest signal an agent can get. */
const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');

/* Every custom property the repo actually declares or reads. A doc may name one
   of these; a name that appears nowhere else is invented, and an agent that
   follows the doc will write a token that resolves to nothing. */
function knownTokens() {
  const sources: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
        walk(file);
      } else if (/\.(css|js|mjs|ts|tsx)$/.test(entry.name)) {
        sources.push(readFileSync(file, 'utf8'));
      }
    }
  };
  for (const dir of ['packages/theme', 'packages/ui/src', 'apps/web/src']) walk(path.join(ROOT, dir));
  const names = new Set();
  for (const source of sources) {
    for (const [, name] of source.matchAll(/(--[a-z0-9][a-z0-9_-]*)\s*[:),]/gi)) names.add(name);
    for (const [, name] of source.matchAll(/var\(\s*(--[a-z0-9][a-z0-9_-]*)/gi)) names.add(name);
  }
  return names;
}

const KNOWN = knownTokens();
const DOCS = ['DESIGN_SYSTEM.md', 'SPATIAL_GUIDE.md', 'COLOR_GUIDE.md'];

/* AGENTS.md points at generated artifacts; a value table there would be a fifth
   copy that no page can see. */
const AGENT_DOC = 'AGENTS.md';

/* DESIGN_SYSTEM.md is this repo's contract, so every token it names must exist.
   The two methodology guides stay generic on purpose: they explain how to build
   a system, not what Merlin ships, so only the retired phantom names are
   checked there. */
const CONTRACT_DOC = 'DESIGN_SYSTEM.md';

const tokensIn = (source: string): string[] =>
  [...source.matchAll(/`(--[a-z0-9][a-z0-9_-]*)`/gi)]
    .map(([, name]) => name)
    .filter((name) => !name.endsWith('-'));

test('docs: every token the contract docs name exists in the repo', () => {
  const missing: string[] = [];
  read(CONTRACT_DOC).split('\n').forEach((line, index) => {
    for (const token of tokensIn(line)) {
      if (!KNOWN.has(token)) missing.push(`${CONTRACT_DOC}:${index + 1} ${token}`);
    }
  });
  assert.deepEqual(missing, [], `invented tokens:\n${missing.join('\n')}`);
});

/* The guides once taught a radius, border and target vocabulary that the engine
   never had. An agent followed them and wrote tokens that resolved to nothing.
   The names are pinned here so a future edit cannot reintroduce them. */
test('docs: the guides name no retired token', () => {
  const retired = /--(?:radius-2xl|target-(?:sm|md|lg|xl)|border-(?:subtle|emphasis|accent))\b/;
  for (const file of ['SPATIAL_GUIDE.md', 'COLOR_GUIDE.md']) {
    const lines = read(file).split('\n');
    lines.forEach((line, index) => {
      const hit = line.match(retired);
      assert.equal(hit, null, `${file}:${index + 1} still names ${hit?.[0]}`);
    });
  }
});

/* Retired product-thesis wording must not creep back into authored source. */
test('docs: retired product-thesis wording stays out of authored source', () => {
  const files: string[] = [
    'AGENTS.md', 'README.md', 'DESIGN_SYSTEM.md', 'COLOR_GUIDE.md', 'SPATIAL_GUIDE.md', 'ILLUSTRATION_GUIDE.md',
    '.agents/skills/merlin-design-system/SKILL.md',
    '.agents/skills/merlin-design-system/references/guards.md',
    '.agents/skills/merlin-design-system/references/workflow.md',
  ];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
        walk(file);
      } else if (/\.(css|ts|tsx)$/.test(entry.name)) files.push(path.relative(ROOT, file));
    }
  };
  for (const dir of ['apps/web/src', 'packages/theme', 'packages/ui/src', 'packages/provider-merlin', 'packages/surface/src', 'packages/site/src']) {
    walk(path.join(ROOT, dir));
  }
  const retired = [
    /\bbrand pack\b/i,
    /\bpack preset\b/i,
    /\btheme lab\b/i,
    /\blive lab\b/i,
    /\bthe studio\b/i,
    /\bbrand writer\b/i,
    /\bsix (?:sizes|viewports?)\b/i,
    /\bRead the thesis\b/i,
    /\bsurface compiler — the thesis\b/i,
    /\bMilestone 1\b/i,
    /\bA page is a typed program\b/i,
    /\bthe deck that presents the chain\b/i,
    /\bdeck clears gaps\b/i,
    /human · deck/i,
  ];
  const hits: string[] = [];
  for (const file of files) {
    read(file).split('\n').forEach((line, index) => {
      for (const pattern of retired) {
        if (pattern.test(line)) hits.push(`${file}:${index + 1} ${pattern}`);
      }
    });
  }
  assert.deepEqual(hits, [], `retired wording:\n${hits.join('\n')}`);
});

test('docs: DESIGN_SYSTEM.md names no raw colour', () => {
  const hexes = [...read('DESIGN_SYSTEM.md').matchAll(/#[0-9a-f]{3,8}\b/gi)].map(([value]) => value);
  assert.deepEqual(hexes, [], `raw colours: ${hexes.join(', ')}`);
});

/* A value table is the exact shape that drifted: a token in column one and a
   resolved number beside it. Values belong to the generated reference page. */
test('docs: no value table rows carry a raw length', () => {
  const offenders: string[] = [];
  for (const file of DOCS) {
    read(file).split('\n').forEach((line, index) => {
      if (!/^\|\s*`?--/.test(line)) return;
      const cells = line.split('|').slice(2);
      if (cells.some((cell) => /\b\d+(?:\.\d+)?\s?px\b|#[0-9a-f]{3,8}\b/i.test(cell))) {
        offenders.push(`${file}:${index + 1}`);
      }
    });
  }
  assert.deepEqual(offenders, [], `values restated in a table:\n${offenders.join('\n')}`);
});

test('docs: AGENTS.md carries no values', () => {
  const source = read(AGENT_DOC);
  assert.deepEqual([...source.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(([value]) => value), [],
    'a raw colour in the agent entry point');
  for (const line of source.split('\n')) {
    if (!/^\|/.test(line)) continue;
    assert.doesNotMatch(line, /\b\d+(?:\.\d+)?\s?px\b/, `a token value in a table: ${line.trim()}`);
  }
});

/* A rule an agent cannot find is a rule that will be broken. The index names
   every rule id; the statement stays in the generated contract. */
test('docs: every design rule is named in the agent index', () => {
  const source = read('apps/web/public/llms.txt');
  for (const id of Object.keys(DESIGN_RULES)) {
    assert.ok(source.includes(id), `llms.txt: rule "${id}" is not named`);
  }
});

/* The hand-written table names every axis and keeps its guidance non-empty;
   the generated reference owns the accepted values. */
test('docs: the axis table names every registry axis', () => {
  const lines = read(CONTRACT_DOC).split('\n');
  for (const axis of AXIS_SPEC) {
    const line = lines.find((entry) => entry.startsWith(`| \`${axis.key}\` |`));
    assert.ok(line, `DESIGN_SYSTEM.md: missing axis row ${axis.key}`);
    const cells = line.split('|').map((cell) => cell.trim());
    assert.ok(cells[3], `${axis.key}: accepted-values guidance is empty`);
  }
});

/* A retired axis row would teach an axis the schema rejects. */
test('docs: the axis table names no retired axis', () => {
  const section = read(CONTRACT_DOC).split(/^## /m).find((part) => /^The [a-z]+ axes\n/.test(part));
  assert.ok(section, 'DESIGN_SYSTEM.md: axis section is missing');
  const keys = AXIS_SPEC.map((axis) => axis.key);
  const rows = section.split('\n')
    .map((line) => /^\|\s*`([^`]+)`\s*\|/.exec(line)?.[1])
    .filter((key): key is string => key !== undefined);
  const retired = rows.filter((key) => !keys.includes(key));
  assert.deepEqual(retired, [], `DESIGN_SYSTEM.md: retired axis rows: ${retired.join(', ')}`);
});

/* The type-role section introduces every registry role without pinning its
   prose or counts. The registry remains the source for the complete lists. */
test('docs: the type-role section names the scale registry', () => {
  const section = read(CONTRACT_DOC).split(/^## /m).find((part) => part.startsWith('Type roles\n'));
  assert.ok(section, 'DESIGN_SYSTEM.md: type-role section is missing');
  assert.ok(section.trim(), 'DESIGN_SYSTEM.md: type-role section is empty');
  for (const role of new Set([...Object.keys(DEFAULT_SCALE), ...REQUIRED_ROLES])) {
    assert.match(section, new RegExp(`\`${role}\``), `DESIGN_SYSTEM.md: role ${role} is not named`);
  }
});

/* An axis the contract never names is an axis an agent cannot move. The same
   list drives the schema and the generated contract, so this gate cannot rot. */
test('docs: every axis is named in the contract and the agent index', () => {
  const sources = {
    'DESIGN_SYSTEM.md': read('DESIGN_SYSTEM.md'),
    'apps/web/public/llms.txt': read('apps/web/public/llms.txt'),
  };
  for (const [file, source] of Object.entries(sources)) {
    for (const axis of AXIS_SPEC) {
      assert.match(source, new RegExp(`\\b${axis.key}\\b`), `${file}: axis "${axis.key}" is not named`);
    }
  }
});

/* A recipe that names a retired script sends an agent to a dead command. */
test('docs: every documented npm script exists', () => {
  const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;
  const missing: string[] = [];
  for (const file of ['AGENTS.md', 'DESIGN_SYSTEM.md', 'apps/web/public/llms.txt', '.agents/skills/merlin-design-system/SKILL.md', 'apps/web/src/pages/design-system-reference-domain/design-system-reference-domains.surface.ts']) {
    for (const [, name] of read(file).matchAll(/npm run ([\w:-]+)/g)) {
      if (!Object.hasOwn(scripts, name)) missing.push(`${file}: npm run ${name}`);
    }
  }
  assert.deepEqual(missing, [], `unknown commands:\n${missing.join('\n')}`);
});
