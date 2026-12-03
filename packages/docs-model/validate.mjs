/* Validation runs before any writer. A malformed model fails the build, not a
   page render. The schema covers shape; the checks below cover the invariants
   a schema cannot express: uniqueness and sample membership. */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';

const HERE = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(join(HERE, 'schema.json'), 'utf8'));
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);

const duplicates = (values) => {
  const seen = new Set();
  return values.filter((value) => (seen.has(value) ? true : (seen.add(value), false)));
};

function inventoryProblems(model) {
  const canonical = model.icons?.canonical ?? [];
  const families = new Set((model.fonts?.families ?? []).map((family) => family.id));
  const presetFamilies = (model.fonts?.presets ?? []).flatMap((preset) => Object.values(preset.fonts ?? {}));
  return [
    ...(canonical.length === 0 ? ['icons: the canonical list is empty'] : []),
    ...duplicates(canonical).map((name) => `icon "${name}" repeats`),
    ...(model.iconKits.length === 0 ? ['icon kits: the registry is empty'] : []),
    ...presetFamilies.filter((id) => !families.has(id)).map((id) => `font preset names unknown family "${id}"`),
  ];
}

function sampleProblems(model) {
  const semantic = new Set([
    ...Object.keys(model.theme.semanticLight ?? {}),
    ...Object.keys(model.theme.semanticDark ?? {}),
  ]);
  const missing = [...model.system.samples.tokens, ...model.system.samples.roles]
    .filter((token) => !semantic.has(token));
  const typeRoles = model.system.samples.typeRoles ?? [];
  const missingRoles = typeRoles.filter((role) => !(role in (model.theme.scale?.roles ?? {})));
  return [
    ...missing.map((token) => `sample token "${token}" does not resolve in the theme`),
    ...missingRoles.map((role) => `sample type role "${role}" does not resolve in the scale`),
  ];
}

export function modelProblems(model) {
  const problems = [];
  if (!validate(model)) {
    for (const error of validate.errors ?? []) {
      problems.push(`${error.instancePath || '/'} ${error.message}`);
    }
  }
  const add = (label, values) => {
    for (const value of duplicates(values)) problems.push(`${label} repeats "${value}"`);
  };
  add('component', model.components.map((entry) => entry.name));
  add('pack', model.packs.map((entry) => entry.id));
  add('icon kit', model.iconKits.map((entry) => entry.id));
  add('axis', model.axes.config.map((entry) => entry.key));
  problems.push(...sampleProblems(model));
  problems.push(...inventoryProblems(model));
  return problems;
}

export function assertModel(model) {
  const problems = modelProblems(model);
  if (problems.length > 0) {
    throw new Error(`docs-model: malformed model:\n${problems.join('\n')}`);
  }
}
