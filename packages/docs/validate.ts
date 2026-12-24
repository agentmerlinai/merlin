/* Doctrine validation: every topic declares one id, every dependency points to
   a real target, and every bound fact resolves against the model. */

import type { Model } from '@merlin/engine';
import { factValue, topicContext } from './bind.ts';
import type { DoctrineTopic } from './topic.ts';

const pathMatches = (reference: string, candidate: string): boolean =>
  reference === candidate || reference.endsWith(`/${candidate}`) || candidate.endsWith(`/${reference}`);

export function topicProblems(model: Model, topics: readonly DoctrineTopic[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const topic of topics) {
    if (ids.has(topic.id)) problems.push(`topic "${topic.id}" repeats`);
    ids.add(topic.id);
  }
  for (const topic of topics) {
    const claimIds = new Set<string>();
    for (const claim of topic.claims ?? []) {
      if (claimIds.has(claim.id)) problems.push(`topic "${topic.id}" claim "${claim.id}" repeats`);
      claimIds.add(claim.id);
      if (claim.fact !== undefined && factValue(model, claim.fact) === undefined) {
        problems.push(`topic "${topic.id}" claim "${claim.id}" names unknown fact "${claim.fact}"`);
      }
    }
    for (const dependency of topic.dependsOn ?? []) {
      if (dependency.kind === 'fact' && factValue(model, dependency.id) === undefined) {
        problems.push(`topic "${topic.id}" depends on unknown fact "${dependency.id}"`);
      }
      if (dependency.kind === 'topic' && !ids.has(dependency.id)) {
        problems.push(`topic "${topic.id}" depends on unknown topic "${dependency.id}"`);
      }
      if (dependency.kind === 'source'
        && !model.refs.some((ref) => pathMatches(ref.path, dependency.path))
        && !model.topicLinks.some((link) => link.path !== undefined && pathMatches(link.path, dependency.path))) {
        problems.push(`topic "${topic.id}" depends on unrecorded source "${dependency.path}"`);
      }
      if (dependency.kind === 'contract') {
        const value = dependency.version === undefined ? dependency.contract : `${dependency.contract}@${dependency.version}`;
        const known = [...model.refs, ...model.topicLinks].some((entry) =>
          entry.contract !== undefined
          && (entry.contract === value || entry.contract.startsWith(`${value}@`) || value.startsWith(`${entry.contract}@`)));
        if (!known) problems.push(`topic "${topic.id}" depends on unrecorded contract "${value}"`);
      }
    }
    try {
      topic.render(topicContext(model));
    } catch (error) {
      problems.push(`topic "${topic.id}" failed to render: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return problems;
}

export function assertTopics(model: Model, topics: readonly DoctrineTopic[]): void {
  const problems = topicProblems(model, topics);
  if (problems.length > 0) throw new Error(`docs: invalid doctrine:\n${problems.join('\n')}`);
}
