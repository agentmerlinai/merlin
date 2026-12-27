import type { ReactNode } from 'react';

/* A section owns its band and its page grid. Header and body children fill
   the band; text blocks fill their slot unless a surface opts into a measure
   role. */
export function Section({
  id,
  header,
  layout,
  children,
}: {
  id?: string;
  header: ReactNode;
  /** `hero` pairs the header copy with the body as larger evidence. */
  layout?: 'hero';
  children: ReactNode;
}) {
  const stack = layout === 'hero' ? 'page-section--hero grid--stack-lg' : 'grid--stack-md';
  return (
    <section
      id={id}
      className={`page-section ${stack}`}
      data-layout="Section"
      data-role="flow"
      data-slot="default"
      data-spacing="gap"
    >
      <div className="page-section__header" data-slot="header">{header}</div>
      <div className="page-section__body grid--stack-md">{children}</div>
    </section>
  );
}
