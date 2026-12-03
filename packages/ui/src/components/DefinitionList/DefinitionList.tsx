import type { CSSProperties, ReactNode } from 'react';
import styles from './DefinitionList.module.css';

/* One term/detail list for every small fact grid. Columns are auto-fit, so a
   narrow screen loses columns without a breakpoint list. */
export type DefinitionItem = { term: ReactNode; detail: ReactNode };

const VARIANTS = { term: styles.termVariant, metric: styles.metricVariant };
const RULES = { none: undefined, top: styles.ruleTop, both: styles.ruleBoth };

export type DefinitionListProps = {
  items: DefinitionItem[];
  label?: string;
  variant?: keyof typeof VARIANTS;
  minColumn?: string;
  rule?: keyof typeof RULES;
  className?: string;
};

export function DefinitionList({
  items,
  label,
  variant = 'term',
  minColumn,
  rule = 'none',
  className,
}: DefinitionListProps) {
  const rootClass = [styles.root, VARIANTS[variant], RULES[rule], className]
    .filter(Boolean)
    .join(' ');
  const style = minColumn ? ({ '--definition-min': minColumn } as CSSProperties) : undefined;

  return (
    <dl className={rootClass} aria-label={label} style={style}>
      {items.map((item, index) => (
        <div className={styles.item} key={index}>
          <dt className={styles.term}>{item.term}</dt>
          <dd className={styles.detail}>{item.detail}</dd>
        </div>
      ))}
    </dl>
  );
}
