import type { ReactNode } from 'react';

/* A content group inside a slot. The group is fluid inside the slot; it does
   not define a page edge. Three or more columns collapse at the wide rung. */
export function Grid({ id, columns = 3, children }: { id?: string; columns?: 2 | 3 | 4; children: ReactNode }) {
  return (
    <div
      id={id}
      className={`layout-grid layout-grid--${columns} ${columns >= 3 ? 'grid-stack-lg' : 'grid-stack-md'}`}
      data-layout="Grid"
      data-spacing="gap"
    >
      {children}
    </div>
  );
}
