import type { DiagramSpec } from '@merlin/ui/diagram-contract';

const spec: DiagramSpec = {
  id: 'batch-routing',
  kind: 'flow',
  direction: 'DOWN',
  size: 'md',
  alt: 'Your operator routing policy declares the provider, model, API tier, and cache lifetime in YAML kept in git. Merlin validates the policy against the catalog at load time: hard gates reject unoffered tiers, invalid cache TTLs, and budgets that rule out a target. A request follows the declared target unless an operator-listed trigger fires; only then does Merlin fall back to the next listed fallback, in YAML order. The host proxy rewrites the request to the resolved modelId, tier, and cache TTL. Merlin logs the requested profile and the served model from the provider response against usage, so the bill always names the model that ran.',
  caption: 'Declared in YAML, checked by hard gates, applied at the host proxy. Fallback fires only on triggers you list, and every turn logs the served model.',
  nodes: [
    { id: 'policy', title: 'Operator policy', meta: 'YAML · in git', icon: 'wrench', role: 'product' },
    { id: 'validate', title: 'Hard gates', meta: 'tier · TTL · budget', icon: 'shield-check', role: 'control' },
    { id: 'trigger', title: 'Trigger listed?', shape: 'diamond', icon: 'git-fork', role: 'control' },
    { id: 'primary', title: 'Declared target', meta: 'model · tier · TTL', icon: 'lightning', role: 'product' },
    { id: 'fallback', title: 'Next fallback', meta: 'YAML order', icon: 'arrows-horizontal', role: 'product' },
    { id: 'proxy', title: 'Proxy rewrite', meta: 'modelId · tier · TTL', icon: 'wrench', role: 'control' },
    { id: 'served', title: 'Log served model', meta: 'usage + served model', icon: 'database', role: 'control' },
  ],
  edges: [
    { from: 'policy', to: 'validate' },
    { from: 'validate', to: 'trigger', label: 'valid' },
    { from: 'trigger', to: 'primary', label: 'none' },
    { from: 'trigger', to: 'fallback', label: 'listed' },
    { from: 'primary', to: 'proxy' },
    { from: 'fallback', to: 'proxy', label: 'budget fits' },
    { from: 'proxy', to: 'served' },
  ],
};

export default spec;
