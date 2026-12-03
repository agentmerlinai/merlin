import type { ReactNode } from 'react';
import styles from './NumberedList.module.css';

/* A numbered rule list: one row per statement, a code index in the accent
   colour, and a hairline between rows. The numbers repeat the order, so they
   are hidden from assistive technology. */
export type NumberedListProps = {
  items: ReactNode[];
  label?: string;
  start?: number;
  className?: string;
};

export function NumberedList({ items, label, start = 1, className }: NumberedListProps) {
  return (
    <ol className={[styles.root, className].filter(Boolean).join(' ')} aria-label={label} start={start}>
      {items.map((item, index) => (
        <li className={styles.item} key={index}>
          <span className={styles.index} aria-hidden="true">
            {String(start + index).padStart(2, '0')}
          </span>
          <span className={styles.body}>{item}</span>
        </li>
      ))}
    </ol>
  );
}
