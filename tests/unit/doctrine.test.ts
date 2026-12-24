/* Docs content layer: authored doctrine resolves facts, the impact graph
   classifies bound vs review topics, and contract edges stay scoped to their
   consumer topics. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildModel, type Model } from '../../packages/engine/model.ts';
import { defineTopic, type DoctrineTopic } from '../../packages/docs/topic.ts';
import { affectedImpact, buildImpactIndex, formatImpact, modelFactDiff } from '../../packages/docs/impact.ts';
import { topicProblems } from '../../packages/docs/validate.ts';
import { DOCTRINE_TOPICS } from '../../apps/web/src/doctrine/registry.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const prose = (value: string) => ({
  id: 'p',
  type: 'Prose' as const,
  props: { blocks: [{ kind: 'p' as const, runs: [value] }] },
  children: [],
});

const serviceBundle = {
  protocol: 1 as const,
  provider: { id: 'orders', language: 'typescript' },
  capabilities: ['facts' as const],
  facts: { orders: { max: 6, contractVersion: 2 } },
  sourceRefs: [
    { id: 'orders-api', owner: 'orders', fact: 'max', path: 'services/orders/api.ts', symbol: 'createOrder', hash: 'a1' },
    { id: 'orders-contract', owner: 'orders', fact: 'contractVersion', path: 'services/orders/openapi.json', contract: 'orders@2', hash: 'c1' },
  ],
};

const consumerBundle = {
  protocol: 1 as const,
  provider: { id: 'billing', language: 'typescript' },
  capabilities: ['facts' as const],
  facts: { billing: { enabled: true } },
  sourceRefs: [{ id: 'billing-api', owner: 'billing', path: 'services/billing/api.ts', hash: 'b1' }],
};

const model: Model = buildModel({ bundles: [serviceBundle, consumerBundle] });

const topics: readonly DoctrineTopic[] = [
  defineTopic({
    id: 'orders/bound',
    kind: 'contract',
    owner: 'orders',
    status: 'stable',
    title: 'Orders limit',
    page: '/orders/',
    source: 'apps/web/src/doctrine/orders.ts',
    render: (ctx) => prose(`The limit is ${ctx.fact('orders.max')}.`),
  }),
  defineTopic({
    id: 'orders/guide',
    kind: 'doctrine',
    owner: 'orders',
    status: 'review',
    title: 'Orders guide',
    page: '/orders/',
    source: 'apps/web/src/doctrine/orders.ts',
    dependsOn: [{ kind: 'fact', id: 'orders.max' }],
    claims: [{ id: 'soft', text: 'A run usually takes a short loop.', review: true }],
    render: () => prose('Why the limit exists.'),
  }),
  defineTopic({
    id: 'billing/consumer',
    kind: 'contract',
    owner: 'billing',
    status: 'stable',
    title: 'Billing integration',
    page: '/billing/',
    source: 'apps/web/src/doctrine/billing.ts',
    dependsOn: [{ kind: 'contract', service: 'orders', contract: 'orders', version: '2' }],
    render: () => prose('Consumes orders.'),
  }),
] as readonly DoctrineTopic[];

test('doctrine: topics resolve against the committed model', () => {
  const committed = JSON.parse(readFileSync(resolve(ROOT, 'packages/provider-merlin/model.json'), 'utf8')) as Model;
  assert.deepEqual(topicProblems(committed, DOCTRINE_TOPICS), []);
});

test('doctrine: index records bound facts and explicit dependencies', () => {
  const index = buildImpactIndex(model, topics);
  const bound = index.topics.find((topic) => topic.id === 'orders/bound');
  assert.deepEqual(bound?.boundFacts, ['orders.max']);
  assert.deepEqual(bound?.dependencies, []);
  const guide = index.topics.find((topic) => topic.id === 'orders/guide');
  assert.deepEqual(guide?.dependencies, [{ kind: 'fact', id: 'orders.max' }]);
});

test('impact: an internal source change makes bound topics bound and explicit topics review', () => {
  const result = affectedImpact(model, undefined, topics, { paths: ['services/orders/api.ts'] });
  assert.deepEqual(result.regenerate, ['orders.max']);
  const byId = new Map(result.topics.map((topic) => [topic.topic, topic]));
  assert.equal(byId.get('orders/bound')?.mode, 'bound');
  assert.equal(byId.get('orders/guide')?.mode, 'review');
  assert.deepEqual(byId.get('billing/consumer'), undefined, 'an internal change must not mark a contract consumer');
  assert.deepEqual(result.unmapped, []);
});

test('impact: a contract change marks only its consumer topic for review', () => {
  const result = affectedImpact(model, undefined, topics, { contracts: ['orders@2'] });
  const byId = new Map(result.topics.map((topic) => [topic.topic, topic]));
  assert.equal(byId.get('billing/consumer')?.mode, 'review');
  assert.equal(byId.get('orders/guide'), undefined, 'a contract-only change must not mark a fact-bound topic');
  assert.match(formatImpact(result), /review topics: 1/);
});

test('impact: an unmatched path is reported, not treated as safe', () => {
  const result = affectedImpact(model, undefined, topics, { paths: ['services/unknown/other.ts'] });
  assert.deepEqual(result.unmapped, ['services/unknown/other.ts']);
});

test('impact: model diff addresses leaf facts', () => {
  const next = buildModel({ bundles: [serviceBundle, consumerBundle] });
  const changed = JSON.parse(JSON.stringify(next)) as Model;
  (changed.facts['orders'] as Record<string, unknown>)['max'] = 8;
  const diff = modelFactDiff(model, changed);
  assert.deepEqual(diff['orders.max'], { previous: 6, value: 8 });
});
