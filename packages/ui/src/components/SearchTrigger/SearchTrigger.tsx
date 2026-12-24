import type { ReactNode } from 'react';
import { Button } from '../Button/Button';
import styles from './SearchTrigger.module.css';

const SEARCH_GLYPH = (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="7" cy="7" r="4.25" />
    <path d="m10.2 10.2 3.3 3.3" strokeLinecap="round" />
  </svg>
);

/* A visible door to search. The ghost Button keeps search in the header's
   utility tier: discoverable, never a primary call to action. The shortcut is
   a hint, never the only path, so the button carries the accessible name. */
export type SearchTriggerProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  React.RefAttributes<HTMLButtonElement> & {
  label?: ReactNode;
  shortcut?: string;
  icon?: ReactNode;
};

/* Button owns the fill, state wash, and focus. These attributes keep the
   trigger's own component identity and parts in the manifest. */
const ROOT_ATTRS = Object.freeze({
  'data-component': 'SearchTrigger',
  'data-type-part': undefined,
});

export function SearchTrigger({ label = 'Search', shortcut, icon, className, type, ref, ...props }: SearchTriggerProps) {
  const glyph = icon === undefined ? SEARCH_GLYPH : icon;
  return (
    <Button
      {...ROOT_ATTRS}
      ref={ref}
      type={type ?? 'button'}
      variant="ghost"
      size="sm"
      className={[styles['root'], className].filter(Boolean).join(' ')}
      {...props}
    >
      <span className={styles['lead']}>
        {glyph ? <span className={styles['icon']} data-slot="icon">{glyph}</span> : null}
        <span className={styles['label']} data-type-part="label">{label}</span>
      </span>
      {/* A real space separates the visible label and shortcut tokens for the
          label-in-name contract; whitespace-only flex children do not render. */}
      {shortcut ? (
        <>
          {' '}
          <kbd className={styles['shortcut']} data-type-part="shortcut" aria-hidden="true">{shortcut}</kbd>
        </>
      ) : null}
    </Button>
  );
}
