import type { ReactNode } from 'react';

/* Two equal content regions. The split is internal to a slot; the slot keeps
   the page edge. */
export function Split({ children }: { children: ReactNode }) {
  return (
    <div className="layout-split grid grid--stack-md" data-layout="Split" data-spacing="gap">
      {children}
    </div>
  );
}
