import type { CSSProperties } from 'react';

/* The ChunkHound partner mark. The PNG is a monochrome mask, painted with the
   current ink token so light and dark themes use one asset. It sits in
   `public/` so dev and build resolve the same URL and the prerendered artifact
   matches the dev render byte for byte. It belongs to this app, not the shared
   kit: one page names the partner product. */
const markMask = '/assets/chunkhound-mark.png';

export function ChunkHoundMark({ className }: { className?: string }) {
  const style = { '--chunkhound-mark': `url("${markMask}")` } as CSSProperties;
  return (
    <span className={['chunkhound-mark', className].filter(Boolean).join(' ')} style={style}>
      <span className="chunkhound-mark-glyph" aria-hidden="true" />
      <span className="chunkhound-mark-name">ChunkHound</span>
    </span>
  );
}
