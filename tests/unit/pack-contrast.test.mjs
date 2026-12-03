/* Every registered pack is a complete theme, so every pack owes the same
   contrast floors: 4.5:1 for text and 3:1 for the non-text parts a reader
   must see (a focus ring, a control boundary). The pairs and their minimums
   are declared once in `CONTRAST_PAIRS`; this suite sweeps the packs.

   An exception is a named key `pack:theme:fg:bg` with the WCAG reason. There
   are none today. A stale key fails, so an exemption cannot outlive the
   defect it excused. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { THEME_PACKS } from '../../packages/theme/packs/index.js';
import { resolvePackConfig } from '../../packages/theme/pack.js';
import { computeTheme, contrastReport } from '../../packages/theme/tokens.js';

const EXCEPTIONS = Object.freeze({
  /* Example shape, not an entry:
     'pack:dark:--border-default:--surface-2': 'WCAG 2.2 SC 1.4.11 — reason', */
});

const NON_TEXT = new Set(['--focus-ring', '--border-default']);
const keyOf = (pack, violation) => `${pack}:${violation.theme}:${violation.fg}:${violation.bg}`;

test('packs: every pack holds the text and non-text contrast floors', () => {
  const used = new Set();
  for (const pack of Object.values(THEME_PACKS)) {
    const theme = computeTheme(resolvePackConfig(pack).config);
    const violations = contrastReport(theme).violations;
    for (const violation of violations) used.add(keyOf(pack.id, violation));

    /* Text is every ink that is not a ring or a boundary. A text pair has no
       exemption: a reader either reads it or does not. */
    const text = violations.filter((violation) => !NON_TEXT.has(violation.fg));
    assert.deepEqual(text, [], `${pack.id}: text pairs must reach 4.5:1`);

    const nonText = violations.filter((violation) => NON_TEXT.has(violation.fg)
      && EXCEPTIONS[keyOf(pack.id, violation)] === undefined);
    assert.deepEqual(nonText, [], `${pack.id}: ring and control-border pairs must reach 3:1`);
  }

  const stale = Object.keys(EXCEPTIONS).filter((key) => !used.has(key));
  assert.deepEqual(stale, [], 'an exception must name a real, still-failing pair');
});
