/* One gate for every shipped sheet: the kit and the pages obey the same ink
   rule. The rule lives in `tests/support/ink-role.ts`; this file supplies the
   input set and fails when the set grows a member the gate cannot see. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { tokenClass } from '../../packages/theme/roles.ts';
import {
  ENGINE_TOKENS, INK_EXCEPTIONS, INK_PAIR_EXCEPTIONS, auditInkPairs, auditInkRoles,
  unexplainedInkPairViolations, unexplainedInkViolations,
} from '../support/ink-role.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SHEET_ROOTS = ['apps/web/src', 'packages/ui/src'];

function sheets(root: string): Array<[string, string]> {
  const found: Array<[string, string]> = [];
  const walk = (dir: string): void => {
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

/* The pairing is the other half of the ink rule: a container is a fill, so its
   paired `on-` member is the only legal ink. A page-surface ink on a tinted
   container passes the class audit and still lands on the wrong backdrop. */
test('ink: a role fill reads only the ink the engine pairs with it', () => {
  assert.deepEqual(
    unexplainedInkPairViolations(all).map(({ file, selector, fillToken, token }) =>
      `${file}:${selector} paints ${token} on ${fillToken}`),
    [],
  );
});

/* A state fill owns only its state: the pressed fill must not leak onto the
   base icon rule, while the base fill still governs hovered descendants. */
test('ink: a state-scoped fill does not leak to the base state', () => {
  const fixture: Array<[string, string]> = [[
    'fixture.css',
    [
      ".toggle[aria-pressed='true'] { background: var(--color-success-subtle); }",
      ".toggle[aria-pressed='true'] .icon { color: var(--color-success-fg); }",
      ".toggle[aria-pressed='true']:hover { background: var(--color-success-container); }",
      ".toggle[aria-pressed='true']:hover .icon { color: var(--on-success-container); }",
      '.tone:hover { --panel-fill: var(--color-primary-container); }',
      '.tone { color: var(--color-primary-fg); }',
      '.hover-wrong:hover { background: var(--color-primary-container); }',
      '.hover-wrong:hover .bad { color: var(--color-primary-fg); }',
      '.base { background: var(--color-primary-container); }',
      '.base:hover .bad { color: var(--color-primary-fg); }',
    ].join('\n'),
  ]];
  assert.deepEqual(
    auditInkPairs(fixture).map(({ selector }) => selector).sort(),
    ['.base:hover .bad', '.hover-wrong:hover .bad'],
  );
});

/* A gate whose matcher never fires is worse than no gate. The fixture proves
   the pair audit reads the fill in scope, not merely the declaration. */
test('ink: the pair matcher reads the fill in scope', () => {
  const fixture: Array<[string, string]> = [[
    'fixture.css',
    [
      '.container { --panel-fill: var(--color-primary-container); }',
      '.container .bad { color: var(--color-primary-fg); }',
      '.container .good { color: var(--on-primary-container); }',
      '.strong { background: var(--color-accent); }',
      '.strong .bad { color: var(--color-accent-fg); }',
      '.strong .good { color: var(--on-accent); }',
      '.subtle { background: var(--color-accent-subtle); }',
      '.subtle .good { color: var(--color-accent-fg); }',
      '.surface { background: var(--surface-3); color: var(--text-primary); }',
    ].join('\n'),
  ]];
  assert.deepEqual(
    auditInkPairs(fixture).map(({ selector }) => selector).sort(),
    ['.container .bad', '.strong .bad'],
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
  const pairFired = new Set(auditInkPairs(all).map(({ id }) => id));
  for (const id of Object.keys(INK_EXCEPTIONS)) {
    assert.ok(fired.has(id), `${id}: exception is stale`);
  }
  for (const id of Object.keys(INK_PAIR_EXCEPTIONS)) {
    assert.ok(pairFired.has(id), `${id}: pair exception is stale`);
  }
});

test('ink: every engine token carries a class', () => {
  const unknown = [...ENGINE_TOKENS].filter((token) => tokenClass(token) === 'unknown');
  assert.deepEqual(unknown, [], 'a token family shipped without a usage class');
});

/* The gate itself: a fixture proves each non-ink class fails and each legal
   form passes, so a broken matcher cannot pass silently. */
test('ink: the matcher reads declarations, not lines', () => {
  const fixture: Array<[string, string]> = [[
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

/* The widened gate reads every foreground paint property, both local and
   art/mark scopes, and every var inside a color-mix, not just the first. */
test('ink: foreground paints and art scopes reject role fills', () => {
  const fixture: Array<[string, string]> = [[
    'fixture.css',
    [
      '.bad-fill { fill: var(--color-primary); }',
      '.bad-stroke { stroke: var(--color-accent); }',
      '.bad-border { border: var(--border-width) solid var(--color-primary); }',
      '.bad-border-color { border-color: var(--color-accent); }',
      '.bad-decor { text-decoration-color: var(--color-primary); }',
      '.bad-caret { caret-color: var(--color-primary); }',
      '.bad-mix { color: color-mix(in oklab, var(--text-primary) 80%, var(--color-primary)); }',
      '[data-art] .bad-art-fill { fill: var(--color-primary); }',
      '[data-art] .bad-art-stroke { stroke: var(--color-accent); }',
      '[data-art] .bad-art-border { border-color: var(--color-primary); }',
      '[data-art] .bad-art-bg { background: var(--color-primary); }',
      '[data-contrast-mark] .bad-mark-bg { background: color-mix(in srgb, var(--text-primary) 60%, var(--color-accent)); }',
      '.home-art-bad { color: var(--color-primary); }',
      '.ok-fill { fill: var(--color-primary-fg); }',
      '.ok-stroke { stroke: var(--border-muted); }',
      '.ok-border { border: var(--border-width) solid var(--border-muted); border-color: var(--border-strong); }',
      '.ok-outline { outline-color: var(--focus-ring); }',
      '.ok-mix { fill: color-mix(in oklab, var(--color-primary-fg) 80%, transparent); }',
      '[data-art] .ok-surface { background: var(--surface-2); }',
      '[data-art] .ok-container { background: var(--color-accent-subtle); border: var(--border-width) solid var(--color-accent-fg); }',
      '[data-contrast-mark] .ok-subtle { background-color: var(--color-accent-subtle); }',
    ].join('\n'),
  ]];
  const flagged = new Set(auditInkRoles(fixture).map(({ selector }) => selector));
  const bad = ['.bad-fill', '.bad-stroke', '.bad-border', '.bad-border-color', '.bad-decor',
    '.bad-caret', '.bad-mix', '[data-art] .bad-art-fill', '[data-art] .bad-art-stroke',
    '[data-art] .bad-art-border', '[data-art] .bad-art-bg', '[data-contrast-mark] .bad-mark-bg',
    '.home-art-bad'];
  const good = ['.ok-fill', '.ok-stroke', '.ok-border', '.ok-outline', '.ok-mix',
    '[data-art] .ok-surface', '[data-art] .ok-container', '[data-contrast-mark] .ok-subtle'];
  for (const selector of bad) assert.ok(flagged.has(selector), `${selector}: not flagged`);
  for (const selector of good) assert.ok(!flagged.has(selector), `${selector}: wrongly flagged`);
});

/* Local aliases are the hidden path: follow them recursively, guard cycles,
   and reject a non-ink target even when no paint property reads it. */
test('ink: local ink aliases resolve recursively and reject non-ink targets', () => {
  const fixture: Array<[string, string]> = [[
    'fixture.css',
    [
      '.bad-local { --art-ink: var(--color-primary); color: var(--art-ink); }',
      '.bad-nested { --art-ink: var(--step); --step: var(--color-primary); color: var(--art-ink); }',
      '.bad-surface { --art-ink: var(--surface-2); }',
      '.bad-multi { --art-ink: var(--color-primary-fg); --art-ink: var(--color-primary); color: var(--art-ink); }',
      '.home-art-local { --art-ink: var(--color-primary); background: var(--art-ink); }',
      '.ok-local { --art-ink: var(--color-primary-fg); color: var(--art-ink); }',
      '.ok-nested { --art-ink: var(--step); --step: var(--text-primary); color: var(--art-ink); }',
      '.home-art-ok { --art-ink: var(--color-accent-fg); color: var(--art-ink); }',
      '.cycle { --art-ink: var(--art-ink); color: var(--art-ink); }',
    ].join('\n'),
  ]];
  const flagged = new Set(auditInkRoles(fixture).map(({ selector }) => selector));
  for (const selector of ['.bad-local', '.bad-nested', '.bad-surface', '.bad-multi', '.home-art-local']) {
    assert.ok(flagged.has(selector), `${selector}: not flagged`);
  }
  for (const selector of ['.ok-local', '.ok-nested', '.home-art-ok', '.cycle']) {
    assert.ok(!flagged.has(selector), `${selector}: wrongly flagged`);
  }
});

/* The pair rule also reads all var tokens in a color-mix and reads ink marks
   that sit on a role fill, not only text color. */
test('ink: the pair matcher reads color-mix and foreground marks', () => {
  const fixture: Array<[string, string]> = [[
    'fixture.css',
    [
      '.strong { background: var(--color-accent); }',
      '.strong .bad-mix { color: color-mix(in oklab, var(--text-primary) 70%, var(--color-accent-fg)); }',
      '.strong .bad-fill { fill: var(--color-accent-fg); }',
      '.strong .good-mix { color: color-mix(in oklab, var(--on-accent) 70%, transparent); }',
      '.strong .good-ink { color: var(--on-accent); }',
    ].join('\n'),
  ]];
  const flagged = new Set(auditInkPairs(fixture).map(({ selector }) => selector));
  assert.deepEqual([...flagged].sort(), ['.strong .bad-fill', '.strong .bad-mix']);
});
