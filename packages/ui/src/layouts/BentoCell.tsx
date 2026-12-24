import type { ReactNode } from 'react';

/* A cell names its share of the bento. The names are semantic, so a page
   author never writes a raw span or a media query for one card. */
type BentoSize = 'quarter' | 'third' | 'half' | 'two-thirds' | 'full';

export function BentoCell({
  size = 'quarter',
  tall,
  children,
}: {
  size?: BentoSize;
  tall?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={['bento-cell', size === 'full' ? 'bento-cell--full' : '', tall ? 'bento-cell--tall' : ''].filter(Boolean).join(' ')}
      data-layout-span={size === 'full' ? undefined : `bento-${size}`}
      data-layout="BentoCell"
      data-spacing="gap"
    >
      {children}
    </div>
  );
}
