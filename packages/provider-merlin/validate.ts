/* Merlin facts invariants plus the shared model envelope. A malformed model
   fails the build before any page renders. */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import { modelProblems as envelopeProblems } from '@merlin/engine';
import type { Model } from '@merlin/engine';
import type { MerlinFacts } from './model.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(join(HERE, 'schema.json'), 'utf8')) as Record<string, unknown>;
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);

const duplicates = (values: readonly string[]): string[] => {
  const seen = new Set<string>();
  return values.filter((value) => (seen.has(value) ? true : (seen.add(value), false)));
};

export function merlinFactsProblems(facts: Partial<MerlinFacts>): string[] {
  const problems: string[] = [];
  if (!validate(facts)) {
    for (const error of validate.errors ?? []) {
      problems.push(`${error.instancePath || '/'} ${error.message ?? 'is invalid'}`);
    }
  }
  const add = (label: string, values: readonly string[]) => {
    for (const value of duplicates(values)) problems.push(`${label} repeats "${value}"`);
  };
  add('component', (facts.components ?? []).map((entry) => entry.name));
  add('pack', (facts.packs ?? []).map((entry) => entry.id));
  add('icon kit', (facts.iconKits ?? []).map((entry) => entry.id));
  add('axis', (facts.axes?.config ?? []).map((entry) => entry.key));

  const canonical = facts.icons?.canonical ?? [];
  const families = new Set((facts.fonts?.families ?? []).map((family) => family.id));
  const presetFamilies = (facts.fonts?.presets ?? []).flatMap((preset) => Object.values(preset.fonts));
  if (canonical.length === 0) problems.push('icons: the canonical list is empty');
  if ((facts.iconKits ?? []).length === 0) problems.push('icon kits: the registry is empty');
  for (const id of presetFamilies) {
    if (!families.has(id)) problems.push(`font preset names unknown family "${id}"`);
  }

  const theme = facts.theme;
  const system = facts.system;
  if (theme && system) {
    const semantic = new Set([
      ...Object.keys(theme.semanticLight),
      ...Object.keys(theme.semanticDark),
    ]);
    for (const token of [...system.samples.tokens, ...system.samples.roles]) {
      if (!semantic.has(token)) problems.push(`sample token "${token}" does not resolve in the theme`);
    }
    for (const role of system.samples.typeRoles) {
      if (!(role in theme.scale.roles)) {
        problems.push(`sample type role "${role}" does not resolve in the scale`);
      }
    }
  }
  return problems;
}

export function modelProblems(model: Model): string[] {
  const problems = [...envelopeProblems(model)];
  const facts = model.facts['merlin'] as Partial<MerlinFacts> | undefined;
  if (!facts) {
    problems.push('facts.merlin is missing');
    return problems;
  }
  problems.push(...merlinFactsProblems(facts));
  return problems;
}

export function assertModel(model: Model): void {
  const problems = modelProblems(model);
  if (problems.length > 0) throw new Error(`provider-merlin: malformed model:\n${problems.join('\n')}`);
}
