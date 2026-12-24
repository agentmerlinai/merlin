import type { ReactNode } from 'react';

/* A page frame owns the one container and the one grid. Children are sections
   or a header; each spans the grid and may open a grid of its own. */
export function PageFrame({ children }: { children: ReactNode }) {
  return (
    <div className="wrap grid page-frame" data-layout="PageFrame" data-spacing="gap">
      {children}
    </div>
  );
}
