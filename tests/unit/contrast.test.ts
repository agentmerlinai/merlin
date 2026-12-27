/* The default theme owes the contrast floors: 4.5:1 for text and 3:1 for the
   non-text parts a reader must see (a focus ring, a control boundary). The
   pairs and their minimums are declared once in CONTRAST_PAIRS. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTheme, contrastReport } from '../../packages/theme/tokens.ts';

test('contrast: the default theme holds the text and non-text contrast floors', () => {
  const violations = contrastReport(computeTheme()).violations;
  /* The declared floor classifies the pair; a token-name allowlist would be
     a second source of truth that drifts when a pair is added. */
  const text = violations.filter((violation) => violation.min >= 4.5);
  assert.deepEqual(text, [], 'text pairs must reach 4.5:1');
  const nonText = violations.filter((violation) => violation.min < 4.5);
  assert.deepEqual(nonText, [], 'ring, border, and edge pairs must reach 3:1');
});
