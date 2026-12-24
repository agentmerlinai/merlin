import type { ReactNode } from 'react';

/* One block-flow rhythm for a slot. Adjacent block margins collapse; the
   container is a flow root, so its first and last child margins stay inside
   and never reach the parent gap. */
export function Stack({ children }: { children: ReactNode }) {
  return (
    <div className="layout-stack" data-layout="Stack" data-spacing="collapse">
      {children}
    </div>
  );
}
