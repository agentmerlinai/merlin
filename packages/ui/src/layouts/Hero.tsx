import type { ReactNode } from 'react';

/* A landing opening: the claim and the evidence that proves it share one page
   row. The frame owns the slots; the copy keeps the heading outline and the
   visual fills the smaller measure. */
export function Hero({
  id,
  copy,
  visual,
  emphasis = 'copy',
}: {
  id?: string;
  copy: ReactNode;
  visual: ReactNode;
  emphasis?: 'copy' | 'visual';
}) {
  return (
    <header
      id={id}
      className={`page-hero grid--stack-lg${emphasis === 'visual' ? ' page-hero--visual' : ''}`}
      data-layout="Hero"
      data-role="flow"
      data-slot="default"
      data-spacing="gap"
    >
      <div className="page-hero__copy" data-slot="copy" data-spacing="gap">{copy}</div>
      <div className="page-hero__visual" data-slot="visual">{visual}</div>
    </header>
  );
}
