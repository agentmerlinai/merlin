import type { ReactNode } from 'react';
import { Surface } from '../Surface/Surface';
import styles from './Disclosure.module.css';

/* A native disclosure. The root is the surface, so an open body shares one
   boundary with its summary. The `+` / `−` mark is drawn in CSS, so the
   component needs no icon and the active kit cannot change the affordance.

   `label` is the title. `meta` is the descriptor that follows it: one type
   tier down, so the row reads as a title and a note, not a flat string. */
export type DisclosureProps = {
  label: ReactNode;
  meta?: ReactNode;
  icon?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
};

export function Disclosure({ label, meta, icon, defaultOpen, className, children }: DisclosureProps) {
  return (
    <Surface asChild surface="well" data-component="Disclosure">
      <details className={[styles['root'], className].filter(Boolean).join(' ')} open={defaultOpen || undefined}>
        <summary className={styles['summary']}>
          {icon ? <span className={styles['icon']}>{icon}</span> : null}
          <span className={styles['label']} data-type-part="label">{label}</span>
          {meta ? <span className={styles['meta']} data-type-part="meta">{meta}</span> : null}
          <span className={styles['mark']} aria-hidden="true" />
        </summary>
        <div className={styles['body']}>{children}</div>
      </details>
    </Surface>
  );
}
