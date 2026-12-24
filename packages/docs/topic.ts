/* Authoring model for authored doctrine. Topics are data with one renderer
   and explicit dependencies; they resolve to the closed L3 vocabulary before
   the surface compiler sees them. */

import type { NestedElement } from '@merlin/surface/source';

export type DoctrineDependency =
  | { readonly kind: 'fact'; readonly id: string }
  | { readonly kind: 'contract'; readonly service: string; readonly contract: string; readonly version?: string }
  | { readonly kind: 'source'; readonly path: string }
  | { readonly kind: 'topic'; readonly id: string };

export type DoctrineClaim = {
  readonly id: string;
  readonly text: string;
  /** A fact the claim quotes; absent for judgment claims with a review trigger. */
  readonly fact?: string;
  /** True when a dependency change requires a human or agent to revisit the prose. */
  readonly review?: boolean;
};

export type TopicContext = {
  /** Resolve a fact to display text and record the binding. */
  readonly fact: (id: string, format?: 'text' | 'list') => string;
  readonly hasFact: (id: string) => boolean;
  readonly raw: (id: string) => unknown;
};

export type DoctrineTopic = {
  /** Stable topic URI, e.g. `process/premise`. */
  readonly id: string;
  readonly kind: 'doctrine' | 'procedure' | 'contract' | 'rationale';
  readonly owner: string;
  readonly status: 'draft' | 'review' | 'stable';
  readonly title: string;
  /** Page path the topic appears on, for impact reports. */
  readonly page?: string;
  /** Authoring file that owns this topic, for the review gate. */
  readonly source?: string;
  readonly dependsOn?: readonly DoctrineDependency[];
  readonly claims?: readonly DoctrineClaim[];
  readonly render: (ctx: TopicContext) => NestedElement | readonly NestedElement[];
};

export function defineTopic<const T extends DoctrineTopic>(topic: T): T {
  return topic;
}

export function topicList<const T extends readonly DoctrineTopic[]>(topics: T): T {
  return topics;
}
