/* One boundary for every language: validate each bundle against the published
   schema, reject two owners for one fact namespace, and merge the claim index.
   The engine never parses a provider's source language. */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Ajv from 'ajv';
import { CAPABILITIES, PROTOCOL_VERSION, type Capability, type ProviderBundle, type ProviderTopicLink } from '@merlin/contracts';

/* The schema ships with the contracts package; resolve it through the entry so
   the packed engine reads the same bytes as the workspace. */
const require = createRequire(import.meta.url);
const schema = JSON.parse(
  readFileSync(require.resolve('@merlin/contracts/provider.schema.json'), 'utf8'),
) as Record<string, unknown>;
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);

export type ProviderFactOwner = {
  readonly provider: string;
  readonly owner: string;
};

export type ModelSourceRef = {
  readonly id: string;
  readonly provider: string;
  readonly owner: string;
  readonly fact?: string;
  readonly path: string;
  readonly symbol?: string;
  readonly hash?: string;
  readonly contract?: string;
};

export type ModelTopicLink = ProviderTopicLink & { readonly provider: string };

export type MergedBundles = {
  readonly facts: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly refs: readonly ModelSourceRef[];
  readonly topicLinks: readonly ModelTopicLink[];
  readonly providers: readonly {
    readonly id: string;
    readonly language: string;
    readonly version?: string;
    readonly capabilities: readonly Capability[];
    readonly owners: readonly string[];
  }[];
  readonly symbols: ReadonlySet<string>;
  readonly commands: ReadonlySet<string>;
  readonly commandVerbs: ReadonlySet<string>;
  readonly tokens: ReadonlySet<string>;
  readonly owners: readonly ProviderFactOwner[];
};

export function bundleProblems(bundle: unknown): string[] {
  const problems: string[] = [];
  if (!validate(bundle)) {
    for (const error of validate.errors ?? []) {
      problems.push(`${error.instancePath || '/'} ${error.message ?? 'is invalid'}`);
    }
  }
  if (typeof bundle !== 'object' || bundle === null) return problems;
  const candidate = bundle as Partial<ProviderBundle>;
  if (candidate.protocol !== PROTOCOL_VERSION) {
    problems.push(`protocol: expected ${String(PROTOCOL_VERSION)}`);
  }
  for (const capability of candidate.capabilities ?? []) {
    if (!CAPABILITIES.includes(capability)) problems.push(`capability "${capability}" is unknown`);
  }
  return problems;
}

export function assertBundle(bundle: unknown, label = 'bundle'): ProviderBundle {
  const problems = bundleProblems(bundle);
  if (problems.length > 0) throw new Error(`engine: invalid ${label}:\n${problems.join('\n')}`);
  return bundle as ProviderBundle;
}

/* A fact owner has exactly one provider. Two plugins cannot both write
   `merlin`; a collision is a build failure, not a merge policy. */
export function mergeBundles(bundles: readonly ProviderBundle[]): MergedBundles {
  const facts: Record<string, Readonly<Record<string, unknown>>> = {};
  const owners: ProviderFactOwner[] = [];
  const providers: MergedBundles['providers'][number][] = [];
  const symbols = new Set<string>();
  const commands = new Set<string>();
  const commandVerbs = new Set<string>();
  const tokens = new Set<string>();
  const providerIds = new Set<string>();
  const refs: ModelSourceRef[] = [];
  const topicLinks: ModelTopicLink[] = [];
  const refIds = new Set<string>();
  const linkIds = new Set<string>();

  for (const raw of bundles) {
    const bundle = assertBundle(raw, `bundle "${(raw as { provider?: { id?: string } }).provider?.id ?? '?'}"`);
    if (providerIds.has(bundle.provider.id)) {
      throw new Error(`engine: provider id "${bundle.provider.id}" repeats`);
    }
    providerIds.add(bundle.provider.id);
    const owned = Object.keys(bundle.facts);
    for (const owner of owned) {
      if (owner in facts) {
        throw new Error(`engine: fact owner "${owner}" is claimed by more than one provider`);
      }
      facts[owner] = bundle.facts[owner] ?? {};
      owners.push({ provider: bundle.provider.id, owner });
    }
    providers.push({
      id: bundle.provider.id,
      language: bundle.provider.language,
      ...(bundle.provider.version === undefined ? {} : { version: bundle.provider.version }),
      capabilities: bundle.capabilities,
      owners: owned,
    });
    for (const symbol of bundle.claims?.symbols ?? []) symbols.add(symbol);
    for (const command of bundle.claims?.commands ?? []) commands.add(command);
    for (const verb of bundle.claims?.commandVerbs ?? []) commandVerbs.add(verb);
    for (const token of bundle.claims?.tokens ?? []) tokens.add(token);
    for (const ref of bundle.sourceRefs ?? []) {
      if (refIds.has(ref.id)) throw new Error(`engine: source ref id "${ref.id}" repeats`);
      refIds.add(ref.id);
      if (!(ref.owner in bundle.facts)) {
        throw new Error(`engine: source ref "${ref.id}" names unknown owner "${ref.owner}"`);
      }
      if (ref.fact !== undefined && !factPathExists(bundle.facts[ref.owner] ?? {}, ref.fact)) {
        throw new Error(`engine: source ref "${ref.id}" names unknown fact "${ref.owner}.${ref.fact}"`);
      }
      refs.push({ ...ref, provider: bundle.provider.id, ...(ref.fact === undefined ? {} : { fact: `${ref.owner}.${ref.fact}` }) });
    }
    for (const link of bundle.topicLinks ?? []) {
      if (linkIds.has(link.id)) throw new Error(`engine: topic link id "${link.id}" repeats`);
      linkIds.add(link.id);
      if (link.owner !== undefined && !(link.owner in bundle.facts)) {
        throw new Error(`engine: topic link "${link.id}" names unknown owner "${link.owner}"`);
      }
      if (link.owner !== undefined && link.fact !== undefined && !factPathExists(bundle.facts[link.owner] ?? {}, link.fact)) {
        throw new Error(`engine: topic link "${link.id}" names unknown fact "${link.owner}.${link.fact}"`);
      }
      topicLinks.push({
        ...link,
        provider: bundle.provider.id,
        ...(link.owner === undefined || link.fact === undefined ? {} : { fact: `${link.owner}.${link.fact}` }),
      });
    }
  }

  return { facts, providers, symbols, commands, commandVerbs, tokens, owners, refs, topicLinks };
}

function factPathExists(owner: Record<string, unknown>, path: string): boolean {
  let current: unknown = owner;
  for (const key of path.split('.')) {
    if (typeof current !== 'object' || current === null || Array.isArray(current) || !(key in current)) return false;
    current = (current as Record<string, unknown>)[key];
  }
  return true;
}
