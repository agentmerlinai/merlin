/* The brand mark has one source: the sprite symbol at the shell's mark canvas.
   The header, footer, and home scenes draw it at their own size. */
export function BrandMark({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <use href="#merlin-mark" />
    </svg>
  );
}
