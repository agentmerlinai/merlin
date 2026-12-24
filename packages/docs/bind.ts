/* Fact resolution for doctrine. A bound fact resolves to text before L3
   flatten, so the published surface schema stays unchanged and the model stays
   the single owner of the value. */

import type { Model } from '@merlin/engine';
import type { DoctrineTopic, TopicContext } from './topic.ts';

export function factValue(model: Model, id: string): unknown {
  const [owner, ...path] = id.split('.');
  if (owner === undefined) return undefined;
  let current: unknown = (model.facts as Record<string, unknown>)[owner];
  for (const key of path) {
    if (typeof current !== 'object' || current === null || Array.isArray(current)) return undefined;
    if (!(key in current)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export function formatFact(value: unknown, format: 'text' | 'list' = 'text'): string {
  if (value === undefined || value === null) throw new Error('docs: cannot format a missing fact');
  if (Array.isArray(value)) return value.map((item) => formatFact(item)).join(', ');
  if (typeof value === 'object') {
    return format === 'list' ? Object.keys(value).join(', ') : JSON.stringify(value);
  }
  return String(value);
}

export function boundFact(model: Model, id: string, format: 'text' | 'list' = 'text'): string {
  return formatFact(factValue(model, id), format);
}

/* The context records every fact read so impact analysis can connect a source
   change to the topic that consumes it. */
export function topicContext(model: Model, accessed: Set<string> = new Set()): TopicContext {
  return {
    raw: (id) => factValue(model, id),
    hasFact: (id) => factValue(model, id) !== undefined,
    fact: (id, format) => {
      const value = factValue(model, id);
      if (value === undefined) throw new Error(`docs: topic fact "${id}" does not resolve`);
      accessed.add(id);
      return formatFact(value, format);
    },
  };
}

export function boundFactsOf(topic: DoctrineTopic, ctx: TopicContext, accessed = new Set<string>()): Set<string> {
  topic.render(ctx);
  return accessed;
}
