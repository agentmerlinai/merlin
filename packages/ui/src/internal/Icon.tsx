import { ICON_NAMES, ICON_SPRITE_PREFIX, MARKS, type MarkName } from '@merlin/theme/kits';

const NAMES = new Set<string>(ICON_NAMES);

/* One glyph, one sprite symbol. `name` is a canonical registry name, never a
   sprite id. The Foundations page is this primitive's showcase. */
export function Icon({
  name,
  className = 'icon',
}: {
  name: string;
  className?: string;
}) {
  const mark = name in MARKS ? MARKS[name as MarkName] : undefined;
  if (mark) {
    return (
      <svg className={className} viewBox={mark.viewBox} fill="currentColor" aria-hidden="true" focusable="false">
        <use href={`#${mark.symbol}`} />
      </svg>
    );
  }
  if (!NAMES.has(name)) throw new Error(`Icon: unknown canonical name "${name}"`);
  return (
    <svg className={className} fill="currentColor" aria-hidden="true" focusable="false">
      <use href={`#${ICON_SPRITE_PREFIX}-${name}`} />
    </svg>
  );
}
