#!/usr/bin/env node
/* Doctrine impact CLI. `affected` reports changed facts and the topics that
   need review; `gate` fails when a review topic was not touched; `verify`
   validates the topic registry against the current model. */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildModel, assertModel, type Model } from '@merlin/engine';
import { affectedImpact, assertTopics, formatImpact, type ImpactChanges } from '@merlin/docs';
import { kitManifest } from '@merlin/provider-ts';
import type { SiteConfig } from '@merlin/site/config';
import { DOCTRINE_TOPICS } from '../apps/web/src/doctrine/registry.ts';
import { repoBundles } from './bundles.ts';

const [, , mode = 'affected', ...args] = process.argv;
const flag = (name: string): string | undefined => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const has = (name: string): boolean => args.includes(name);
const csv = (value: string | undefined): string[] | undefined =>
  value === undefined || value === '' ? undefined : value.split(',').map((entry) => entry.trim()).filter(Boolean);
const json = has('--json');

const root = resolve(import.meta.dirname, '..');
const loaded = (await import(pathToFileURL(resolve(root, 'apps/web/merlin.config.ts')).href)) as { default?: SiteConfig };
if (!loaded.default) throw new Error('docs: merlin config has no default export');
const config: SiteConfig = loaded.default;
const manifest = kitManifest();
const external = flag('--external');
const bundles = repoBundles(config, manifest, {
  ...(external === undefined ? {} : { workflowRoot: external }),
});
const model = buildModel({ bundles, provenance: [] });
assertModel(model);
const previous = JSON.parse(readFileSync(resolve(root, config.targets.model), 'utf8')) as Model;

function gitChanged(base?: string): string[] {
  try {
    const tracked = execFileSync('git', ['diff', '--name-only', base ?? 'HEAD'], { cwd: root, encoding: 'utf8' });
    const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
    return [...new Set(`${tracked}\n${untracked}`.split('\n').map((line) => line.trim()).filter(Boolean))];
  } catch (error) {
    if (base === undefined) return [];
    throw new Error(`docs: git diff failed for base "${base}": ${error instanceof Error ? error.message : String(error)}`);
  }
}

function externalChangedPaths(before: Model, after: Model): string[] {
  const hashes = (entry: Model): Map<string, string> => {
    const map = new Map<string, string[]>();
    for (const ref of entry.refs) {
      const list = map.get(ref.path) ?? [];
      list.push(`${ref.id}:${ref.hash ?? ''}`);
      map.set(ref.path, list);
    }
    return new Map([...map.entries()].map(([path, list]) => [path, list.sort().join('|')]));
  };
  const a = hashes(before);
  const b = hashes(after);
  return [...new Set([...a.keys(), ...b.keys()])].filter((path) => a.get(path) !== b.get(path));
}

const base = flag('--base');
const explicitPaths = csv(flag('--paths'));
const useChanged = has('--changed') || base !== undefined;
const changedPaths = [
  ...(explicitPaths ?? []),
  ...(useChanged ? gitChanged(base) : []),
  ...externalChangedPaths(previous, model),
];
const changes: ImpactChanges = {
  paths: [...new Set(changedPaths)],
  ...(csv(flag('--symbols')) === undefined ? {} : { symbols: csv(flag('--symbols')) }),
  ...(csv(flag('--contracts')) === undefined ? {} : { contracts: csv(flag('--contracts')) }),
  ...(csv(flag('--facts')) === undefined ? {} : { facts: csv(flag('--facts')) }),
};

if (mode === 'affected') {
  const result = affectedImpact(model, previous, DOCTRINE_TOPICS, changes);
  if (json) {
    console.log(JSON.stringify({ changes, result }, null, 2));
  } else {
    console.log(formatImpact(result));
  }
} else if (mode === 'gate') {
  const result = affectedImpact(model, previous, DOCTRINE_TOPICS, changes);
  const changedFiles = new Set([...(base === undefined && !has('--changed') ? [] : gitChanged(base)), ...(explicitPaths ?? [])]);
  const acked = new Set(args.flatMap((entry, index) => Array.isArray(entry) ? [] : entry === '--ack' ? [args[index + 1] ?? ''] : []));
  const review = result.topics.filter((topic) => topic.mode === 'review');
  const problems = review.flatMap((topic) => {
    if (acked.has(topic.topic)) return [];
    if (topic.source !== undefined && changedFiles.has(topic.source)) return [];
    return [`topic ${topic.topic} (${topic.page ?? 'no page'}) needs review but ${topic.source ?? 'its source'} did not change: ${topic.reasons.join('; ')}`];
  });
  if (json) {
    console.log(JSON.stringify({ result, problems }, null, 2));
  } else {
    console.log(formatImpact(result));
    if (problems.length > 0) {
      console.error('docs gate failed:');
      for (const problem of problems) console.error(`  ${problem}`);
    } else {
      console.log('docs gate: current');
    }
  }
  if (problems.length > 0) process.exitCode = 1;
} else if (mode === 'verify') {
  assertTopics(model, DOCTRINE_TOPICS);
  if (json) console.log(JSON.stringify({ topics: DOCTRINE_TOPICS.length, refs: model.refs.length }));
  else console.log(`doctrine valid: ${DOCTRINE_TOPICS.length} topics, ${model.refs.length} source refs`);
} else {
  console.error(`docs: unknown mode "${mode}". Use affected, gate, or verify.`);
  process.exitCode = 2;
}
