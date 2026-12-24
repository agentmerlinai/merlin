import type { ReactNode } from 'react';

/* A bento is an asymmetric content group inside a section slot. It reads the
   page grid, so a cell size is a column span, never a second track system. */
export function Bento({ id, label, children }: { id?: string; label: string; children: ReactNode }) {
  return (
    <div
      id={id}
      className="layout-bento grid grid--stack-md"
      data-layout="Bento"
      data-spacing="gap"
      role="group"
      aria-label={label}
    >
      {children}
    </div>
  );
}
