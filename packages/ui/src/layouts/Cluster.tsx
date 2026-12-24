import type { ReactNode } from 'react';

/* An inline group for badges and short actions. It keeps the page edge and
   owns only the wrap and the gap; the children keep their own recipes. */
export function Cluster({ gap = 'tight', className, children }: { gap?: 'tight' | 'normal'; className?: string; children: ReactNode }) {
  return (
    <div className={['layout-cluster', `layout-cluster--${gap}`, className].filter(Boolean).join(' ')} data-layout="Cluster" data-spacing="gap">
      {children}
    </div>
  );
}
