/* The project skill is an entry point, so a dead path or a retired command is
   worse than no skill: an agent follows it and writes nothing. These gates
   resolve every path and command the skill names. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = '.agents/skills/merlin-design-system';
const FILES = [
  `${DIR}/SKILL.md`,
  `${DIR}/references/workflow.md`,
  `${DIR}/references/recipes.md`,
  `${DIR}/references/guards.md`,
];
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');
const SKILL = read(FILES[0]);

test('skill: the frontmatter names the skill and says when to use it', () => {
  const front = SKILL.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(front, 'missing frontmatter');
  assert.match(front[1], /^name: merlin-design-system$/m);
  const description = front[1].match(/^description: (.+)$/m)?.[1] ?? '';
  assert.ok(description.length > 20, 'the description must name a use case');
});

test('skill: every referenced file exists', () => {
  const missing = [];
  for (const file of FILES) {
    const source = read(file);
    const names = [...source.matchAll(/`([^`\s]+)`/g)].map(([, value]) => value);
    for (const name of names) {
      const target = name.startsWith('references/')
        ? path.join(DIR, name)
        : /^(?:apps|packages|scripts|tests|\.agents)\//.test(name) ? name : null;
      if (!target || name.includes('<')) continue;
      const check = name.includes('*') ? path.dirname(target) : target;
      if (!existsSync(path.join(ROOT, check))) missing.push(`${file}: ${name}`);
    }
  }
  assert.deepEqual(missing, [], `dead paths:\n${missing.join('\n')}`);
});

test('skill: every command exists in package.json', () => {
  const scripts = JSON.parse(read('package.json')).scripts;
  const unknown = [];
  for (const file of FILES) {
    for (const [, script] of read(file).matchAll(/npm run ([\w:-]+)/g)) {
      if (!Object.hasOwn(scripts, script)) unknown.push(`${file}: npm run ${script}`);
    }
  }
  assert.deepEqual(unknown, [], `unknown commands:\n${unknown.join('\n')}`);
});

test('skill: the read order starts at the published contract', () => {
  const llms = SKILL.indexOf('apps/web/public/llms.txt');
  const contract = SKILL.indexOf('apps/web/public/design-system.json');
  const prose = SKILL.indexOf('DESIGN_SYSTEM.md');
  assert.ok(llms > -1 && contract > llms && prose > contract, 'read order drifted');
});
