/* Reverse impact: source path, symbol, or contract change -> provider fact ->
   doctrine topic. Only recorded edges count; an unmatched change is reported,
   never treated as safe. */

import type { Model, ModelSourceRef, ModelTopicLink } from '@merlin/engine';
import { factValue } from './bind.ts';
import { inspectTopics } from './compose.ts';
import type { DoctrineClaim, DoctrineDependency, DoctrineTopic } from './topic.ts';

export type ChangedFacts = Readonly<Record<string, { previous: unknown; value: unknown }>>;

export type TopicImpact = {
  readonly topic: string;
  readonly title: string;
  readonly kind: DoctrineTopic['kind'];
  readonly page?: string;
  readonly source?: string;
  readonly mode: 'review' | 'bound';
  readonly reasons: string[];
  readonly claims: readonly DoctrineClaim[];
};

export type ImpactIndex = {
  readonly schemaVersion: 1;
  readonly topics: readonly {
    readonly id: string;
    readonly title: string;
    readonly kind: DoctrineTopic['kind'];
    readonly owner: string;
    readonly status: DoctrineTopic['status'];
    readonly page?: string;
    readonly source?: string;
    readonly boundFacts: readonly string[];
    readonly dependencies: readonly DoctrineDependency[];
    readonly claims: readonly DoctrineClaim[];
  }[];
  readonly refs: readonly ModelSourceRef[];
  readonly topicLinks: readonly ModelTopicLink[];
};

export type ImpactChanges = {
  readonly paths?: readonly string[];
  readonly symbols?: readonly string[];
  readonly contracts?: readonly string[];
  readonly facts?: readonly string[];
};

export type ImpactResult = {
  readonly changedFacts: ChangedFacts;
  readonly regenerate: readonly string[];
  readonly topics: readonly TopicImpact[];
  readonly unmapped: readonly string[];
};

export function buildImpactIndex(model: Model, topics: readonly DoctrineTopic[]): ImpactIndex {
  const accessed = inspectTopics(model, topics);
  return {
    schemaVersion: 1,
    topics: topics.map((topic) => ({
      id: topic.id,
      title: topic.title,
      kind: topic.kind,
      owner: topic.owner,
      status: topic.status,
      ...(topic.page === undefined ? {} : { page: topic.page }),
      ...(topic.source === undefined ? {} : { source: topic.source }),
      boundFacts: [...(accessed.get(topic.id) ?? [])].sort(),
      dependencies: [...(topic.dependsOn ?? [])],
      claims: [...(topic.claims ?? [])],
    })),
    refs: [...model.refs],
    topicLinks: [...model.topicLinks],
  };
}

const stable = (value: unknown): string => JSON.stringify(value);

/* Leaf facts are addressed by dot path. Plain objects recurse; arrays and
   primitives are single facts. */
export function modelFactDiff(previous: Model, next: Model): ChangedFacts {
  const changed: Record<string, { previous: unknown; value: unknown }> = {};
  const walk = (owner: string, path: readonly string[], before: unknown, after: unknown) => {
    if (stable(before) === stable(after)) return;
    const plain = (value: unknown): value is Record<string, unknown> =>
      typeof value === 'object' && value !== null && !Array.isArray(value);
    if (plain(before) && plain(after)) {
      const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
      for (const key of keys) walk(owner, [...path, key], before[key], after[key]);
      return;
    }
    changed[[owner, ...path].join('.')] = { previous: before, value: after };
  };
  const prevFacts = previous.facts as Record<string, Record<string, unknown>>;
  const nextFacts = next.facts as Record<string, Record<string, unknown>>;
  for (const owner of new Set([...Object.keys(prevFacts), ...Object.keys(nextFacts)])) {
    if (owner === 'engine') continue;
    walk(owner, [], prevFacts[owner], nextFacts[owner]);
  }
  return changed;
}

function matches(reference: string, candidate: string): boolean {
  if (reference === candidate) return true;
  const clean = candidate.replace(/^\.\//, '');
  return reference.endsWith(`/${clean}`) || clean.endsWith(`/${reference}`);
}

function contractMatches(reference: string, candidate: string): boolean {
  return reference === candidate || reference.startsWith(`${candidate}@`) || candidate.startsWith(`${reference}@`);
}

function sourceMatches(ref: Pick<ModelSourceRef, 'symbol' | 'contract'> & { path?: string }, changes: ImpactChanges): string | undefined {
  for (const path of changes.paths ?? []) {
    if (ref.path !== undefined && matches(ref.path, path)) return `source ${ref.path}`;
  }
  for (const symbol of changes.symbols ?? []) {
    if (ref.symbol === symbol) return `symbol ${symbol}`;
  }
  for (const contract of changes.contracts ?? []) {
    if (ref.contract !== undefined && contractMatches(ref.contract, contract)) return `contract ${ref.contract}`;
  }
  return undefined;
}

const factTouched = (changedFacts: ChangedFacts, id: string): boolean =>
  Object.keys(changedFacts).some((changed) => changed === id || changed.startsWith(`${id}.`) || id.startsWith(`${changed}.`));

function dependencyMatches(
  dependency: DoctrineDependency,
  changes: ImpactChanges,
  changedFacts: ChangedFacts,
  affectedTopics: ReadonlyMap<string, TopicImpact>,
): string | undefined {
  if (dependency.kind === 'fact') {
    return factTouched(changedFacts, dependency.id) ? `fact ${dependency.id}` : undefined;
  }
  if (dependency.kind === 'source') {
    return (changes.paths ?? []).some((path) => matches(dependency.path, path)) ? `source ${dependency.path}` : undefined;
  }
  if (dependency.kind === 'contract') {
    const value = dependency.version === undefined ? dependency.contract : `${dependency.contract}@${dependency.version}`;
    return (changes.contracts ?? []).some((contract) => contractMatches(value, contract)) ? `contract ${value}` : undefined;
  }
  return affectedTopics.has(dependency.id) ? `topic ${dependency.id}` : undefined;
}

export function affectedImpact(
  model: Model,
  previous: Model | undefined,
  topics: readonly DoctrineTopic[],
  changes: ImpactChanges,
): ImpactResult {
  const diff = previous === undefined ? {} : modelFactDiff(previous, model);
  const allChanged: Record<string, { previous: unknown; value: unknown }> = { ...diff };
  for (const id of changes.facts ?? []) {
    allChanged[id] = { previous: undefined, value: factValue(model, id) };
  }
  const matchedFacts = new Set<string>(changes.facts ?? []);
  for (const ref of model.refs) {
    if (sourceMatches(ref, changes) === undefined) continue;
    if (ref.fact !== undefined) matchedFacts.add(ref.fact);
  }
  for (const link of model.topicLinks) {
    if (link.path !== undefined && link.fact !== undefined && sourceMatches(link, changes) !== undefined) {
      matchedFacts.add(link.fact);
    }
  }
  for (const fact of matchedFacts) {
    if (allChanged[fact] !== undefined) continue;
    const value = factValue(model, fact);
    if (value !== undefined) allChanged[fact] = { previous: undefined, value };
  }
  const narrow = (changes.paths?.length ?? 0) + (changes.symbols?.length ?? 0) + (changes.contracts?.length ?? 0) > 0;
  const effectiveFacts = Object.fromEntries(Object.entries(allChanged).filter(([id]) =>
    !narrow || (changes.facts ?? []).includes(id) || [...matchedFacts].some((fact) => factTouched({ [id]: { previous: undefined, value: undefined } }, fact)),
  )) as Record<string, { previous: unknown; value: unknown }>;
  const index = buildImpactIndex(model, topics);
  const byId = new Map(index.topics.map((entry) => [entry.id, entry]));
  const impacts = new Map<string, TopicImpact>();

  const buildFor = (entry: (typeof index.topics)[number]): TopicImpact | undefined => {
    const reasons: string[] = [];
    let review = false;
    for (const fact of entry.boundFacts) {
      if (!factTouched(effectiveFacts, fact)) continue;
      reasons.push(`bound fact ${fact}`);
    }
    for (const dependency of entry.dependencies) {
      const reason = dependencyMatches(dependency, changes, effectiveFacts, impacts);
      if (reason === undefined) continue;
      reasons.push(reason);
      if (dependency.kind !== 'fact') review = true;
      if (dependency.kind === 'fact') review = true;
    }
    for (const claim of entry.claims) {
      if (claim.fact !== undefined && factTouched(effectiveFacts, claim.fact)) {
        reasons.push(`claim ${claim.id}`);
        review = true;
      } else if (claim.review === true && reasons.length > 0) {
        review = true;
      }
    }
    if (reasons.length === 0) return undefined;
    return {
      topic: entry.id,
      title: entry.title,
      kind: entry.kind,
      ...(entry.page === undefined ? {} : { page: entry.page }),
      ...(entry.source === undefined ? {} : { source: entry.source }),
      mode: review ? 'review' : 'bound',
      reasons: [...new Set(reasons)],
      claims: entry.claims.filter((claim) =>
        claim.review === true || (claim.fact !== undefined && factTouched(effectiveFacts, claim.fact))),
    };
  };

  /* Topic dependencies may be transitive; iterate until no new impact appears. */
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of index.topics) {
      if (impacts.has(entry.id)) continue;
      const existing = byId.get(entry.id);
      if (!existing) continue;
      const impact = buildFor(existing);
      if (impact === undefined) continue;
      impacts.set(entry.id, impact);
      changed = true;
    }
  }

  const touchedPaths = new Set<string>();
  for (const path of changes.paths ?? []) {
    const matched = model.refs.some((ref) => matches(ref.path, path))
      || model.topicLinks.some((link) => link.path !== undefined && matches(link.path, path))
      || index.topics.some((topic) => topic.dependencies.some((dep) => dep.kind === 'source' && matches(dep.path, path)));
    if (matched) touchedPaths.add(path);
  }
  const unmapped = (changes.paths ?? []).filter((path) => !touchedPaths.has(path));

  return {
    changedFacts: effectiveFacts,
    regenerate: Object.keys(effectiveFacts).sort(),
    topics: [...impacts.values()].sort((a, b) => a.topic.localeCompare(b.topic)),
    unmapped,
  };
}

const preview = (value: unknown): string => {
  const text = stable(value) ?? 'undefined';
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
};

export function formatImpact(result: ImpactResult): string {
  const lines: string[] = [];
  lines.push(`changed facts: ${result.regenerate.length}`);
  for (const [id, change] of Object.entries(result.changedFacts)) {
    lines.push(`  ${id}: ${preview(change.previous)} -> ${preview(change.value)}`);
  }
  const review = result.topics.filter((topic) => topic.mode === 'review');
  const bound = result.topics.filter((topic) => topic.mode === 'bound');
  lines.push(`review topics: ${review.length}`);
  for (const topic of review) {
    lines.push(`  ${topic.topic} (${topic.page ?? 'no page'}) — ${topic.reasons.join('; ')}`);
    if (topic.source !== undefined) lines.push(`    source: ${topic.source}`);
    for (const claim of topic.claims) lines.push(`    claim: ${claim.text}`);
  }
  lines.push(`bound topics: ${bound.length}`);
  for (const topic of bound) {
    lines.push(`  ${topic.topic} — ${topic.reasons.join('; ')}`);
  }
  if (result.unmapped.length > 0) {
    lines.push(`unmapped paths: ${result.unmapped.join(', ')}`);
  }
  return lines.join('\n');
}
