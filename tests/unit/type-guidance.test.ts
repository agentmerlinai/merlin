/* Guidance is data, not prose in a doc. Every voice, style, intent, and
   component part must resolve, so the generator can place the rule beside the
   slot an agent fills. A missing correction is a dead end at the choice point;
   a style no part uses is a dead rung. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  TEXT_STYLE_KEYS, TYPE_INTENTS, TYPE_STYLES, TYPE_VOICES,
} from '../../packages/theme/typography.ts';
import type { Contract, TypographyPart } from '../../packages/ui/contract.ts';

const COMPONENTS = path.resolve(import.meta.dirname, '../../packages/ui/src/components');
const STYLES = new Set(TEXT_STYLE_KEYS);
const VOICES = new Set(Object.keys(TYPE_VOICES));

type PartStyle = { component: string; part: string; styles: string[] };

function componentParts(): PartStyle[] {
  const entries: PartStyle[] = [];
  for (const name of fs.readdirSync(COMPONENTS)) {
    const file = path.join(COMPONENTS, name, 'contract.json');
    if (!fs.existsSync(file)) continue;
    const contract = JSON.parse(fs.readFileSync(file, 'utf8')) as Pick<Contract, 'typography'>;
    const parts: Record<string, TypographyPart> = contract.typography?.parts ?? {};
    for (const [part, def] of Object.entries(parts)) {
      const style = Array.isArray(def.style) ? def.style : def.style === undefined ? [] : [def.style];
      entries.push({ component: name, part, styles: style });
    }
  }
  return entries;
}

const PARTS = componentParts();
const USED = new Set(PARTS.flatMap((entry) => entry.styles));

function assertCorrections(where: string, instead: Record<string, string>, vocabulary: Set<string>): void {
  assert.ok(instead && Object.keys(instead).length > 0, `${where}: missing instead`);
  for (const [label, target] of Object.entries(instead)) {
    assert.ok(vocabulary.has(target), `${where}: instead.${label} -> ${target} is not in the vocabulary`);
  }
}

test('type guidance: every voice states its job and its correction', () => {
  for (const [name, voice] of Object.entries(TYPE_VOICES)) {
    for (const field of ['statement', 'specimen'] as const) {
      assert.ok(typeof voice[field] === 'string' && voice[field].trim(), `voice.${name}: missing ${field}`);
    }
    assert.ok(Array.isArray(voice.avoid) && voice.avoid.length > 0, `voice.${name}: missing avoid`);
    /* A voice correction names the voice to use; a style correction names a
       style. Both tables resolve against their own vocabulary. */
    assertCorrections(`voice.${name}`, voice.instead, VOICES);
  }
});

test('type guidance: every style states when to use it and what to use instead', () => {
  for (const [name, style] of Object.entries(TYPE_STYLES)) {
    assert.ok(typeof style.when === 'string' && style.when.trim(), `style.${name}: missing when`);
    assert.ok(Array.isArray(style.avoid) && style.avoid.length > 0, `style.${name}: missing avoid`);
    assertCorrections(`style.${name}`, style.instead, STYLES);
  }
});

test('type guidance: every intent maps to a real style and a real voice', () => {
  for (const [name, intent] of Object.entries(TYPE_INTENTS)) {
    assert.ok(STYLES.has(intent.style), `intent.${name}: unknown style ${intent.style}`);
    for (const voice of intent.appliesTo) {
      assert.ok(VOICES.has(voice), `intent.${name}: unknown voice ${voice}`);
    }
  }
});

test('type guidance: every style is used by a declared component part', () => {
  for (const style of TEXT_STYLE_KEYS) {
    assert.ok(USED.has(style), `style.${style}: no component part declares it`);
  }
});

test('type guidance: every component part names a real style', () => {
  for (const entry of PARTS) {
    for (const style of entry.styles) {
      assert.ok(STYLES.has(style), `${entry.component}.${entry.part}: unknown style ${style}`);
    }
  }
});
