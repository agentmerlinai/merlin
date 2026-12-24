import type { Model, Provenance } from '@merlin/engine';
import { assertTopics, buildImpactIndex } from '@merlin/docs';
import { DOCTRINE_TOPICS } from './registry.ts';

export type DocArtifacts = {
  readonly files: Map<string, string>;
  readonly outputs: Provenance[];
};

/* The reverse impact artifact is generated from the same model and topic
   registry the pages use. It is the agent-facing view of code -> doctrine. */
export function buildDocArtifacts(model: Model, targets: readonly string[]): DocArtifacts {
  assertTopics(model, DOCTRINE_TOPICS);
  const index = buildImpactIndex(model, DOCTRINE_TOPICS);
  const body = `${JSON.stringify({
    schemaVersion: index.schemaVersion,
    modelSchemaVersion: model.schemaVersion,
    protocol: model.protocol,
    topics: index.topics,
    refs: index.refs,
    topicLinks: index.topicLinks,
  }, null, 2)}\n`;
  const files = new Map(targets.map((path) => [path, body]));
  const outputs = targets.map((path) => ({
    path,
    producer: '@merlin/docs/impact',
    inputs: ['packages/provider-merlin/model.json', 'apps/web/src/doctrine'],
  }));
  return { files, outputs };
}
