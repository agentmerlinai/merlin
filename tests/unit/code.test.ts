/* The code compiler is a build-time boundary: it returns role data, preserves
   source exactly, and never carries a colour value of its own. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { CODE_ROLES } from '../../packages/theme/fonts.ts';
import { createCodeHighlight } from '../../packages/site/src/code.ts';
import { DOCS_CODE } from '../../apps/web/src/pages/home/islands/use-cases/docs-code.ts';

const source = `// one typed tree
export const pricing = defineSurface({
  id: 'pricing',
});`;

test('code: syntax maps to the theme roles and preserves source text', async () => {
  const highlight = await createCodeHighlight();
  const lines = highlight(source, 'typescript');
  const tokens = lines.flat();
  const roles = new Set(tokens.flatMap((token) => token.role === undefined ? [] : [token.role]));

  assert.equal(lines.map((line) => line.map((token) => token.content).join('')).join('\n'), source);
  for (const role of ['keyword', 'string', 'fn', 'comment']) assert.ok(roles.has(role as typeof CODE_ROLES[number]), `missing ${role}`);
  for (const token of tokens) {
    if (token.role !== undefined) assert.ok((CODE_ROLES as readonly string[]).includes(token.role), `unknown role ${token.role}`);
  }
});

type Token = { content: string; role?: string };
const roleOf = (lines: readonly (readonly Token[])[], needle: string) =>
  lines.flat().find((token) => token.content.includes(needle))?.role;

test('code: docs motifs are compiled from their source by Shiki', async () => {
  const highlight = await createCodeHighlight();
  for (const [name, sample] of Object.entries(DOCS_CODE)) {
    assert.deepEqual(sample.tokens, highlight(sample.source, sample.language), `${name}: static tokens drift from source`);
    assert.match(sample.source, /lorem|ipsum/i, `${name}: code uses placeholder vocabulary`);
    assert.ok(sample.source.split('\n').every((line) => line.length <= 18), `${name}: lines stay within the motif width`);
  }
  const sources = Object.values(DOCS_CODE).map((sample) => sample.source).join('\n');
  for (const word of ['if', 'for', 'switch', 'while']) {
    assert.match(sources, new RegExp(`\\b${word}\\b`), `docs motifs cover generic control keyword ${word}`);
  }
});

test('code: types, literals, calls, and comments carry distinct roles', async () => {
  const highlight = await createCodeHighlight();
  const lines = highlight(`type Ledger = Map<string, LedgerEntry>;
interface LedgerEntry {
  kind: 'finding' | 'oos';
  signature: string;
  attempts: number;
  resolvedRound: number | null;
}
function makeEntry(id: string): LedgerEntry {
  // typed tree
  return { kind: 'finding', signature: id, ok: true } as LedgerEntry;
}`, 'typescript');

  assert.equal(roleOf(lines, 'Map'), 'type');
  assert.equal(roleOf(lines, 'LedgerEntry'), 'type');
  assert.equal(roleOf(lines, 'string'), 'constant');
  assert.equal(roleOf(lines, "'finding'"), 'string');
  assert.equal(roleOf(lines, 'number'), 'constant');
  assert.equal(roleOf(lines, 'null'), 'constant');
  assert.equal(roleOf(lines, 'true'), 'constant');
  assert.equal(roleOf(lines, 'makeEntry'), 'fn');
  assert.equal(roleOf(lines, '// typed tree'), 'comment');
  assert.equal(roleOf(lines, 'kind'), undefined);
  assert.equal(roleOf(lines, 'signature'), undefined);
});

test('code: each supported language maps its lexical constructs to roles', async () => {
  const highlight = await createCodeHighlight();
  const cases: Array<{ lang: string; source: string; expected: Array<[string, string | undefined]> }> = [
    { lang: 'css', source: '.card { color: #fff; display: grid; padding: 8px; }', expected: [['.card', undefined], ['color', undefined]] },
    { lang: 'json', source: '{ "name": "merlin", "count": 3, "ok": true, "none": null }', expected: [['"name"', 'string'], ['"merlin"', 'string'], ['true', 'constant'], ['null', 'constant']] },
    { lang: 'html', source: '<section class="hero" data-id="1">Hello</section>', expected: [['section', 'keyword'], ['class', undefined], ['"hero"', 'string']] },
    { lang: 'yaml', source: 'name: merlin\nenabled: true\ncount: 3\n', expected: [['name', 'keyword'], ['merlin', 'string'], ['true', 'constant']] },
    { lang: 'bash', source: '# note\nif [ -f "$HOME/file" ]; then echo "ok"; fi', expected: [['# note', 'comment'], ['if', 'keyword'], ['echo', 'fn'], ['"ok"', 'string']] },
    { lang: 'markdown', source: '# Heading\n\nBody with `code` and [link](https://x.test).', expected: [['Heading', 'keyword'], ['`code`', 'string'], ['link', 'string']] },
  ];

  for (const { lang, source, expected } of cases) {
    const lines = highlight(source, lang);
    for (const [needle, role] of expected) {
      const token = lines.flat().find((item) => item.content.includes(needle));
      assert.equal(token?.role, role, `${lang}: ${needle}`);
    }
  }
});

test('code: aliases and plain text stay deterministic', async () => {
  const highlight = await createCodeHighlight();
  const ts = highlight('const a = 1', 'ts');
  const js = highlight('const a = 1', 'javascript');
  assert.deepEqual(ts, highlight('const a = 1', 'typescript'));
  assert.ok(js.length === 1);
  assert.deepEqual(highlight('a\n\nb', 'text'), [[{ content: 'a' }], [], [{ content: 'b' }]]);
});

test('code: an unknown language fails at build time', async () => {
  const highlight = await createCodeHighlight();
  assert.throws(() => highlight('x', 'not-a-language'), /unsupported language/);
});
