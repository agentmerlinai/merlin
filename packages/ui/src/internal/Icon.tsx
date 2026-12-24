import { ICON_KITS, ICON_NAMES, MARKS, type IconKit, type MarkName } from '@merlin/theme/kits';

const KIT_KEYS = Object.keys(ICON_KITS) as IconKit[];
const NAMES = new Set<string>(ICON_NAMES);

/* One glyph, one symbol per kit. The root `data-icon-kit` reveals exactly one,
   so switching kits is a paint change with no client rewrite of the markup.
   `name` is a canonical registry name, never a kit symbol. Pass `kit` only for
   a fixed preview and give it a class other than `icon` (the gate keys off
   `.icon`). The Foundations page is this primitive's showcase. */
export function Icon({
  name,
  className = 'icon',
  kit,
}: {
  name: string;
  className?: string;
  kit?: IconKit;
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
  const kits = kit ? [kit] : KIT_KEYS;
  return (
    <svg className={className} fill="currentColor" aria-hidden="true" focusable="false">
      {kits.map((key) => (
        <use key={key} data-kit={key} href={`#${ICON_KITS[key]?.sprite ?? ''}-${name}`} />
      ))}
    </svg>
  );
}
