import styles from './Rail.module.css';

export type RailProps = {
  /* One marker per list row. The wrapper derives it from its children. */
  count: number;
  className?: string;
};

/* The rail is the axis: one line, one marker per inherited row. It owns no
   text and no list semantics. The parent grid must define one row per marker;
   RailList supplies that grid. */
export function Rail({ count, className }: RailProps) {
  const rootClass = [styles['rail'], className].filter(Boolean).join(' ');

  return (
    <div className={rootClass} aria-hidden="true">
      <span className={styles['line']} />
      {Array.from({ length: count }, (_, index) => (
        <span className={styles['marker']} key={index} />
      ))}
    </div>
  );
}
