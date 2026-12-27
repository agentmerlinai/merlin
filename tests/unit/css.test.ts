import test from 'node:test';
import assert from 'node:assert/strict';
import { css, chromeCss, pageSheets, parseRules } from '../support/css-source.ts';
import { rules } from '../support/design-contract.ts';

/* One declaration out of an already-located body, for folds two at-rules own. */
const prop = (body: string, name: string): string => body.match(new RegExp(`(?<![\\w-])${name}:\\s*([^;]+);`))![1].trim().replace(/\s+/g, ' ');

/* The top-level html rule that owns the chrome tokens. The folds below only
   override them inside their media, so the base stays one rule. */
const chromeBase = rules.find((r) => r.selector === 'html' && r.at.length === 0 && r.body.includes('--nav-h'));
assert.ok(chromeBase, 'the chrome base rule is locatable');

test('css: no raw hex colours in any page stylesheet', () => {
  for (const [name, source] of [['site', css], ['chrome', chromeCss], ...pageSheets]) {
    const hex = [...source.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(([value]) => value);
    assert.deepEqual(hex, [], `${name}: raw hex colours: ${hex.join(', ')}`);
  }
});

test('css: the UA tap flash is off', () => {
  const base = parseRules(css).find((r) => r.selector === 'html' && r.at.length === 0
    && r.body.includes('color-scheme'));
  assert.ok(base, 'the base html rule is locatable');
  assert.match(base.body, /-webkit-tap-highlight-color:\s*transparent/,
    'the UA paints no tap flash over the system\'s own states');
});

/* Art geometry is one unit: `--page-u` is a quarter of the base step, so it is
   1px at the default density and scales with it. A raw px in a declaration is a
   value the density cannot reach; a token definition is the one place the
   number may live. */
test('css: page sheets name no raw length outside a token definition', () => {
  const declaration = /(?:^|(?<=[;{]))\s*([a-zA-Z][\w-]*)\s*:\s*([^;{}]+);/gm;
  const offenders = [];
  for (const [name, source] of [['site', css], ['chrome', chromeCss], ...pageSheets]) {
    const body = source.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of body.matchAll(declaration)) {
      const [, property, value] = match;
      if (property.startsWith('--')) continue;
      if (/(?<![\w.-])-?\d*\.?\d+px/.test(value)) offenders.push(`${name}: ${property}: ${value.trim()}`);
    }
  }
  assert.deepEqual(offenders, [], `raw lengths:\n${offenders.slice(0, 20).join('\n')}`);
});

/* A page sheet owns layout only. A light is a theme gesture: on a page box it
   ends at the box edge and reads as a stain under every flat, monochrome, or
   editorial theme. Decoration has one owner: the theme layer, not a page. */
test('css: page sheets paint no background gradient', () => {
  const offenders = [];
  for (const [name, source] of pageSheets) {
    for (const { selector, body } of parseRules(source)) {
      if (/\[data-art\]/.test(selector)) continue;
      for (const part of body.split(';')) {
        const i = part.indexOf(':');
        if (i === -1) continue;
        const property = part.slice(0, i).trim();
        const value = part.slice(i + 1);
        if (!/^background(-image)?$/.test(property)) continue;
        if (/gradient\(/i.test(value)) offenders.push(`${name}: ${selector} { ${property} }`);
      }
    }
  }
  assert.deepEqual(offenders, [], `a page sheet paints a gradient:\n${offenders.join('\n')}`);
});

test('css: !important is reserved for stopping motion', () => {
  const allowed = new Set([
    'transition-duration: 0.01ms !important',
    'transition-delay: 0s !important',
    'animation: none !important',
  ]);
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const important = [...plain.matchAll(/[^;{}]*!important/g)].map(([line]) => line.trim());
  const unexpected = important.filter((decl) => !allowed.has(decl));
  assert.deepEqual(unexpected, [], `unexpected !important rules: ${unexpected.join(' | ')}`);
});

test('shell: chrome height has one source', () => {
  assert.ok(chromeBase, 'the chrome tokens are locatable');
  assert.equal(prop(chromeBase.body, '--chrome-h'), 'var(--nav-h)',
    'the panel offset reads the alias, never a second number');
  const nav = rules.find((r) => r.selector === '.nav-inner' && r.at.length === 0);
  assert.ok(nav, 'the nav row is locatable');
  assert.equal(prop(nav.body, 'height'), 'var(--nav-h)', 'the nav draws the one height');
  assert.doesNotMatch(css, /\[data-page[^\]]*\]\s*\{[^}]*--(?:chrome|nav)-h/,
    'no page may add to the chrome height');
});
