/* Page maps compose authored topics with generated elements. The result is a
   normal nested surface definition; L3 receives no doctrine concepts. */

import type { Model } from '@merlin/engine';
import { defineNestedSurface, type NestedElement, type NestedSurfaceDefinition, type SurfaceDefinition } from '@merlin/surface/source';
import { topicContext } from './bind.ts';
import type { DoctrineTopic, TopicContext } from './topic.ts';

export type PageContext = TopicContext & {
  readonly topic: (id: string) => NestedElement[];
};

type PageSpec = {
  readonly id: string;
  readonly frame?: NestedSurfaceDefinition['frame'];
  readonly primaryAction?: string;
  readonly model: Model;
  readonly topics: readonly DoctrineTopic[];
  readonly root: (ctx: PageContext) => NestedElement;
};

function topicIndex(topics: readonly DoctrineTopic[]): Map<string, DoctrineTopic> {
  const index = new Map<string, DoctrineTopic>();
  for (const topic of topics) {
    if (index.has(topic.id)) throw new Error(`docs: topic id "${topic.id}" repeats`);
    index.set(topic.id, topic);
  }
  return index;
}

export function composePage({ id, frame, primaryAction, model, topics, root }: PageSpec): SurfaceDefinition {
  const index = topicIndex(topics);
  const base = topicContext(model);
  const ctx: PageContext = {
    ...base,
    topic: (topicId) => {
      const topic = index.get(topicId);
      if (!topic) throw new Error(`docs: topic "${topicId}" is not registered`);
      const rendered = topic.render(base);
      return Array.isArray(rendered) ? [...rendered] : [rendered];
    },
  };
  const definition: NestedSurfaceDefinition = {
    id,
    ...(frame === undefined ? {} : { frame }),
    ...(primaryAction === undefined ? {} : { primaryAction }),
    root: root(ctx),
  };
  return defineNestedSurface(definition);
}

/* Inspect a topic set without emitting L3: resolve every binding and report
   what each topic consumes. Used by the impact index and validation. */
export function inspectTopics(model: Model, topics: readonly DoctrineTopic[]): Map<string, Set<string>> {
  const index = topicIndex(topics);
  const result = new Map<string, Set<string>>();
  for (const topic of topics) {
    const accessed = new Set<string>();
    topic.render(topicContext(model, accessed));
    result.set(topic.id, accessed);
  }
  return result;
}
