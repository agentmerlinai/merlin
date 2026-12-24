/* Static gates for the motion layers. Each gate names the bug it prevents:
   a copy-pasted rule with two owners, a state delta that snaps because no
   timeline covers it, or a clipped track that keeps a block inset and never
   reaches zero. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { css, parseRules } from '../support/css-source.ts';
import {
  blockInsets, collapseBoxes, kitSheets, restingRules, stateRules, transitionProperties, uncoveredDelta,
} from '../support/state-delta.ts';
import { DEFAULT_THEME, computeTheme } from '../../packages/theme/tokens.ts';

const rules = parseRules(css);

/* Two blocks with one selector and one body are two owners of one fact: the
   second can only drift. */
test('motion: one owner per rule block', () => {
  const seen = new Set();
  const duplicates = [];
  for (const rule of rules) {
    const key = [rule.at.join('|'), rule.selector, rule.body.replace(/\s+/g, '')].join('\u0000');
    if (seen.has(key)) duplicates.push(rule.selector);
    seen.add(key);
  }
  assert.deepEqual(duplicates, [], 'duplicate rule blocks');
});

/* A pose is not a motion. The disclosure shipped two green poses and still
   snapped: the seam was painted by a state rule while the panel animated on
   the track. The gate mirrors the rule `motion.delta` over every kit sheet, so
   the next component cannot repeat it. A sheet with no timeline is a native
   control and is left to the platform, as `motion.reveal` allows. */
test('motion: every state delta rides the timeline', () => {
  const instant = computeTheme(DEFAULT_THEME).motion.instant;
  const offenders = [];
  for (const sheet of kitSheets()) {
    const timelines = sheet.rules.filter((rule) => transitionProperties(rule).size > 0);
    for (const rule of timelines) {
      if (transitionProperties(rule).has('all')) {
        offenders.push(`${sheet.file} ${rule.selector}: transition: all hides the delta`);
      }
    }
    if (timelines.length === 0) continue;
    for (const state of stateRules(sheet)) {
      const resting = restingRules(sheet, state.selector);
      if (resting.length === 0) {
        offenders.push(`${sheet.file} ${state.selector}: no resting rule to read the timeline from`);
        continue;
      }
      for (const property of uncoveredDelta(state, resting, instant)) {
        offenders.push(`${sheet.file} ${state.selector}: ${property}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

/* A box that must reach zero cannot carry a block inset: padding sits outside
   the content box, so a clipped zero-height track keeps it as a gap. The Table
   shipped 20 px of dead air this way (8 + 12 of body padding). */
test('motion: the box a track clips owns no block inset', () => {
  const offenders = [];
  for (const sheet of kitSheets()) {
    for (const box of collapseBoxes(sheet)) {
      for (const inset of blockInsets(box)) offenders.push(`${sheet.file} ${box.selector}: ${inset}`);
    }
  }
  assert.deepEqual(offenders, []);
});
