import type { ReactNode } from 'react';

/* The reference sub-section contract: an anchor, one heading, and a stack of
   content. Every reference page has an h1; each block is an h2, so the outline
   never skips a level. */
export function DsBlock({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="ds-block" id={id}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
