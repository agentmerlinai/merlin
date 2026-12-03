/* One gate for every shipped sheet: the kit and the pages obey the same ink
   rule. The rule lives in `tests/support/ink-role.mjs`; this file supplies the
   input set and fails when the set grows a member the gate cannot see. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { tokenClass } from '../../packages/theme/roles.js';
import {
  ENGINE_TOKENS, INK_EXCEPTIONS, auditInkRoles, unexplainedInkViolations,
} from '../support/ink-role.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SHEET_ROOTS = ['apps/web/src', 'packages/ui/src'];

function sheets(root) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith('.css')) found.push([path.relative(ROOT, file), readFileSync(file, 'utf8')]);
    }
  };
  walk(path.join(ROOT, root));
  return found;
}

const all = SHEET_ROOTS.flatMap(sheets);

test('ink: every sheet paints text with an ink token', () => {
  assert.deepEqual(
    unexplainedInkViolations(all).map(({ file, selector, property, token, cls }) =>
      `${file}:${selector} paints ${property} with a ${cls} token (${token})`),
    [],
  );
});

/* A gate whose input list is hand-kept goes blind on the next sheet. The glob
   must find a sheet under every root, or the walk is broken, not the tree. */
test('ink: every sheet root is actually read', () => {
  for (const root of SHEET_ROOTS) {
    assert.ok(sheets(root).length > 0, `${root}: no stylesheet found`);
  }
});

/* An exception that no longer fires is a stale reason: the rule moved, or the
   declaration was fixed and the exemption stayed behind. */
test('ink: every named exception still fires', () => {
  const fired = new Set(auditInkRoles(all).map(({ id }) => id));
  for (const id of Object.keys(INK_EXCEPTIONS)) {
    assert.ok(fired.has(id), `${id}: exception is stale`);
  }
});

test('ink: every engine token carries a class', () => {
  const unknown = [...ENGINE_TOKENS].filter((token) => tokenClass(token) === 'unknown');
  assert.deepEqual(unknown, [], 'a token family shipped without a usage class');
});

/* The gate itself: a fixture proves each non-ink class fails and each legal
   form passes, so a broken matcher cannot pass silently. */
test('ink: the matcher reads declarations, not lines', () => {
  const fixture = [[
    'fixture.css',
    [
      '.ok { color: var(--text-primary); }',
      '.ok-ink { color: var(--color-primary-fg); }',
      '.ok-keyword { color: currentColor; }',
      '.local { color: var(--id); }',
      '.fill { color: var(--color-primary); }',
      '.surface { color: var(--surface-2); }',
      '.line { color: var(--border-muted); }',
      '.subtle { color: var(--color-primary-subtle); }',
      '.mix { color: color-mix(in oklab, var(--color-primary) 12%, var(--text-primary)); }',
      '.inline { padding: 0; color: var(--color-primary); }',
    ].join('\n'),
  ]];
  assert.deepEqual(
    auditInkRoles(fixture).map(({ selector }) => selector).sort(),
    ['.fill', '.inline', '.line', '.mix', '.subtle', '.surface'],
  );
});
