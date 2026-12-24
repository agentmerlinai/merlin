/* Component guidance is authored next to the component, in its contract.json.
   This module only reshapes the generated model; there is no second copy. */

import model from '@merlin/provider-merlin/model.json' with { type: 'json' };
import type { MerlinFacts } from '@merlin/provider-merlin';
import { kebab } from '@merlin/ui/contract';

export type DetailTier = 'blocks' | 'structures' | 'compositions' | 'page';

export type Detail = {
  tier: DetailTier;
  order: number;
  when: string;
  instead?: string;
  a11y: string;
  related: string[];
};

const components = (model.facts['merlin'] as unknown as MerlinFacts).components;

const detail = (component: (typeof components)[number]): [string, Detail] => {
  const docs = component.contract.docs;
  if (!docs) throw new Error(`catalog: ${component.name} has no contract docs`);
  return [
    kebab(component.name),
    {
      tier: docs.tier as DetailTier,
      order: docs.order,
      when: docs.when,
      instead: docs.instead,
      a11y: docs.a11y,
      related: docs.related ?? [],
    },
  ];
};

export const DETAILS: Record<string, Detail> = Object.fromEntries(components.map(detail));
