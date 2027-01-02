import { defineNestedSurface } from '@merlin/surface/source';
import {
  apiClassChapter, cacheTtlChapter, claudeCodeFitChapter, modelFitChapter,
} from './routing-fit-chapters';
import {
  calculatorChapter, policyContractChapter, providerFitChapter, queueBudgetChapter,
} from './routing-ops-chapters';

/* One PR review walked from Claude Code factory defaults to a declared Merlin
   policy. Chapter ids and eyebrows read from RUNTIME_ROUTING_SECTIONS via the
   shared chapter helper; every figure derives from the scenario model or the
   pinned catalog (pr-review-levers / scenario modules). */

export const runtimeRouting = defineNestedSurface({
  id: 'runtime-routing', primaryAction: '/runtime/queueing/', frame: 'document',
  root: {
    id: 'page', type: 'PageFrame', props: {}, children: [
      {
        id: 'top', type: 'PageHeader', children: [], props: {
          id: 'top', level: 1, spacing: 'hero', eyebrow: 'Runtime · routing policy',
          title: 'Routing policy on one Claude Code PR review.',
          lead: 'Follow one modelled pull-request review from Claude Code factory defaults to a declared Merlin policy. Fit the model, provider, API class, and cache lifetime to each job while every run keeps the same turns and tokens.',
        },
      },
      claudeCodeFitChapter(),
      modelFitChapter(),
      cacheTtlChapter(),
      apiClassChapter(),
      providerFitChapter(),
      policyContractChapter(),
      queueBudgetChapter(),
      calculatorChapter(),
    ],
  },
});

export default runtimeRouting;
