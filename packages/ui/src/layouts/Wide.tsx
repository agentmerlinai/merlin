import type { ReactNode } from 'react';

/* A wide child takes the whole section slot. It still sits inside the page
   grid; it does not escape the container. The slot is the main column, not the
   drawing's measure: a diagram paints its wide reading only when this slot can
   hold it. */
export function Wide({ children }: { children: ReactNode }) {
  return <div className="section-wide">{children}</div>;
}
