import { Children, type ReactNode } from 'react';
import styles from './Rail.module.css';
import { Rail } from './Rail';

const SIZES = { sm: styles['sm'], md: styles['md'], lg: styles['lg'] };

export type RailListProps = {
  /* The list's accessible name. The numbers repeat the order, so they are
     hidden from assistive tech. */
  label: string;
  size?: keyof typeof SIZES;
  className?: string;
  children: ReactNode;
};

/* The wrapper owns the single track and row definition. The rail and the list
   are both subgrids of it, so a marker and its row can never drift apart. */
export function RailList({ label, size = 'sm', className, children }: RailListProps) {
  const rows = Children.count(children);
  const rootClass = [styles['root'], SIZES[size], className].filter(Boolean).join(' ');

  return (
    <div className={rootClass} style={{ gridTemplateRows: `repeat(${rows}, auto)` }} data-component="Rail">
      <Rail count={rows} />
      <ol className={styles['items']} role="list" aria-label={label}>
        {children}
      </ol>
    </div>
  );
}

export type RailItemProps = {
  index: number;
  children: ReactNode;
};

export function RailItem({ index, children }: RailItemProps) {
  return (
    <li className={styles['item']}>
      <span className={styles['index']} aria-hidden="true" data-type-part="index">
        {String(index).padStart(2, '0')}
      </span>
      <div className={styles['body']} data-type-part="body">{children}</div>
    </li>
  );
}
