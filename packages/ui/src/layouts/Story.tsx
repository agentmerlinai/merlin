import type { ReactNode } from 'react';

/* A story keeps one visual beside the steps that explain it. The visual is
   sticky only above the generated `md` rung; on a phone it becomes a normal
   block, so the reader never has to scroll past a trapped panel. */
export function Story({
  id,
  label,
  visual,
  steps,
}: {
  id?: string;
  label: string;
  visual: ReactNode;
  steps: ReactNode;
}) {
  return (
    <div id={id} className="layout-story grid grid--stack-md" data-layout="Story" data-spacing="gap" role="group" aria-label={label}>
      <div className="layout-story__visual sticky-above-md" data-slot="visual">{visual}</div>
      <div className="layout-story__steps" data-slot="steps">{steps}</div>
    </div>
  );
}
