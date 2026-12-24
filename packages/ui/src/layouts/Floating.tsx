import type { ReactNode } from 'react';

/* A floating action. The shell owns the role and the inset; the page supplies
   the control. `data-role` is the runtime contract: the page law allows this
   box to cross flow, never chrome, and checks the inset. */
export function Floating({ children }: { children: ReactNode }) {
  return (
    <div
      className="page-floating"
      data-layout="Floating"
      data-role="floating"
      data-slot="default"
      data-spacing="gap"
    >
      {children}
    </div>
  );
}
