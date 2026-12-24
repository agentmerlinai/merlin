/* The routing figure is one compiled illustration. Copy comes from the
   workflow docs snapshot; the scene is composed with expressive figures and
   gestural links over shared lower primitives. */

import { Illustration, compileIllustration, type IllustrationSpec } from '@merlin/ui';
import { workflowSection } from './workflow-copy.ts';

type RoutingCopy = {
  figureLabel: string;
  caption: string;
  bands: {
    call: { tier: string; model: string; icon: string; detail: string };
    review: {
      tier: string;
      model: string;
      icon: string;
      detail: string;
      rotation: string;
      scope: string;
    };
    handoff: { source: string; gate: string; icon: string; record: string; note: string };
    default: {
      tier: string;
      model: string;
      icon: string;
      detail: string;
      note: string;
    };
    code: { tier: string; model: string; icon: string; detail: string };
  };
};

function routingSpec(copy: RoutingCopy): IllustrationSpec {
  const { call, review, handoff, default: fast, code } = copy.bands;
  return {
    id: 'routing',
    layout: 'focus',
    alt: copy.figureLabel,
    caption: copy.caption,
    figures: [
      {
        id: 'classifier',
        figure: 'artifact',
        title: call.model,
        meta: call.detail,
        icon: call.icon,
        tone: 'contrast',
      },
      {
        id: 'review',
        figure: 'hero',
        title: review.model,
        meta: review.rotation,
        icon: review.icon,
        badge: review.tier,
        tone: 'primary',
      },
      {
        id: 'gate',
        figure: 'accent',
        title: handoff.gate,
        icon: handoff.icon,
        tone: 'contrast',
      },
      {
        id: 'fast',
        figure: 'support',
        title: fast.model,
        meta: fast.detail,
        icon: fast.icon,
        badge: fast.tier,
        tone: 'accent',
      },
      {
        id: 'code',
        figure: 'artifact',
        title: code.model,
        meta: `${code.tier} · ${code.detail}`,
        icon: code.icon,
        tone: 'tertiary',
      },
    ],
    links: [
      { from: 'classifier', to: 'review', kind: 'wave', tone: 'accent' },
      { from: 'review', to: 'gate', label: handoff.source, kind: 'path', tone: 'ink' },
      { from: 'gate', to: 'fast', label: handoff.record, detail: handoff.note, kind: 'wave', tone: 'primary' },
    ],
  };
}

export function RoutingIllustration() {
  return <Illustration drawing={compileIllustration(routingSpec(workflowSection('precommit', 'routing') as RoutingCopy))} />;
}
