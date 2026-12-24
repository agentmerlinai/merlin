/* Validation runs before any writer. The schema covers the envelope; the
   checks below cover the invariants a schema cannot express. */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Ajv from 'ajv';
import type { Model } from './model.ts';

/* The schema ships with the contracts package; resolve it through the entry so
   the packed engine reads the same bytes as the workspace. */
const require = createRequire(import.meta.url);
const schema = JSON.parse(
  readFileSync(require.resolve('@merlin/contracts/model.schema.json'), 'utf8'),
) as Record<string, unknown>;
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);

export function modelProblems(model: Model): string[] {
  const problems: string[] = [];
  if (!validate(model)) {
    for (const error of validate.errors ?? []) {
      problems.push(`${error.instancePath || '/'} ${error.message ?? 'is invalid'}`);
    }
  }
  const providerIds = new Set<string>();
  for (const provider of model.providers) {
    if (providerIds.has(provider.id)) problems.push(`provider "${provider.id}" repeats`);
    providerIds.add(provider.id);
    for (const owner of provider.owners) {
      if (!(owner in model.facts)) problems.push(`provider "${provider.id}" owns missing fact namespace "${owner}"`);
    }
  }
  const owned = new Set(model.providers.flatMap((provider) => provider.owners));
  for (const owner of Object.keys(model.facts)) {
    if (owner === 'engine') continue;
    if (!owned.has(owner)) problems.push(`fact namespace "${owner}" has no provider`);
  }
  for (const ref of model.refs) {
    if (!providerIds.has(ref.provider)) problems.push(`source ref "${ref.id}" names provider "${ref.provider}" that did not run`);
  }
  for (const link of model.topicLinks) {
    if (!providerIds.has(link.provider)) problems.push(`topic link "${link.id}" names provider "${link.provider}" that did not run`);
  }
  return problems;
}

export function assertModel(model: Model): void {
  const problems = modelProblems(model);
  if (problems.length > 0) throw new Error(`engine: malformed model:\n${problems.join('\n')}`);
}
