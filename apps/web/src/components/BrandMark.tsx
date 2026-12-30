import { ART_SCENE_MARKERS } from '@merlin/ui';

/* The brand mark has one source: the sprite symbols at the shell's mark canvas.
   The header, footer, and home scenes draw it at their own size. Parts draws
   the decomposed mark (mirrored hat, M, star/crescent ornaments) for scenes
   that animate the pieces separately; class names stay caller-owned so a
   scene keeps its own animation hooks on the same geometry. */
export function BrandMark({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <use href="#merlin-mark" />
    </svg>
  );
}

const ORNAMENTS = ['star-1', 'crescent-1', 'star-2', 'crescent-2', 'star-3'] as const;

type BrandMarkPartsProps = {
  className: string;
  /* Class on the group wrapping the mirrored hat; omit when the whole mark
     rocks as one group instead (hat animates with the wrapper). */
  hatClassName?: string;
  mClassName: string;
  ornamentClassName: string;
  /* Wraps hat, M, and ornaments in one rigid group (hero rock). */
  wrapperClassName?: string;
  /* Marks the svg as a focal occluder in its art scene (hero core). */
  occluder?: string;
};

export function BrandMarkParts({
  className,
  hatClassName,
  mClassName,
  ornamentClassName,
  wrapperClassName,
  occluder,
}: BrandMarkPartsProps) {
  const hat = (
    <g transform="translate(64,0) scale(-1,1)">
      <use href="#merlin-mark-hat-brim" />
      <use href="#merlin-mark-hat-cone" />
    </g>
  );
  const parts = (
    <>
      {hatClassName ? <g className={hatClassName}>{hat}</g> : hat}
      <g className={mClassName}>
        <use href="#merlin-mark-m" />
      </g>
      {ORNAMENTS.map((name) => (
        <g key={name} className={`${ornamentClassName} ${ornamentClassName}--${name}`}>
          <use href={`#merlin-mark-${name}`} />
        </g>
      ))}
    </>
  );
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      aria-hidden="true"
      {...(occluder ? { [ART_SCENE_MARKERS.occluder]: occluder } : {})}
    >
      {wrapperClassName ? <g className={wrapperClassName}>{parts}</g> : parts}
    </svg>
  );
}
