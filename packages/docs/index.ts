/* Docs content layer: authored doctrine, fact bindings, page composition, and
   the reverse impact index. Core packages never import this package. */

export { defineTopic, topicList, type DoctrineClaim, type DoctrineDependency, type DoctrineTopic, type TopicContext } from './topic.ts';
export { boundFact, boundFactsOf, factValue, formatFact, topicContext } from './bind.ts';
export { composePage, inspectTopics, type PageContext } from './compose.ts';
export {
  affectedImpact,
  buildImpactIndex,
  formatImpact,
  modelFactDiff,
  type ChangedFacts,
  type ImpactChanges,
  type ImpactIndex,
  type ImpactResult,
  type TopicImpact,
} from './impact.ts';
export { assertTopics, topicProblems } from './validate.ts';
