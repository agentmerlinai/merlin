import type { ReactNode } from 'react';
import styles from './NumberedList.module.css';
import { measureAttrs, type MeasureRole } from '../../measure';

/* A numbered rule list: one row per statement, a code index in the accent
   colour, and a hairline between rows. The numbers repeat the order, so they
   are hidden from assistive technology. `mark` names the one step the product
   itself performs: its ordinal gives way to the brand mark, which reads as the
   signature on the process rather than as a separate picture. */
export type NumberedListProps = {
  items: ReactNode[];
  label?: string;
  start?: number;
  mark?: number;
  className?: string;
  /* Opt into the reading cap only where the surface owns a measured column. */
  measure?: MeasureRole;
};

export function NumberedList({ items, label, start = 1, mark, className, measure }: NumberedListProps) {
  return (
    <ol className={[styles['root'], className].filter(Boolean).join(' ')} aria-label={label} start={start} data-component="NumberedList" {...measureAttrs(measure)}>
      {items.map((item, index) => (
        <li className={styles['item']} key={index}>
          <span className={styles['index']} aria-hidden="true" data-type-part="index">
            {start + index === mark ? (
              <svg className={styles['mark']} viewBox="0 0 64 64">
                <use href="#merlin-mark" />
              </svg>
            ) : (
              String(start + index).padStart(2, '0')
            )}
          </span>
          <span className={styles['body']} data-type-part="body">{item}</span>
        </li>
      ))}
    </ol>
  );
}
