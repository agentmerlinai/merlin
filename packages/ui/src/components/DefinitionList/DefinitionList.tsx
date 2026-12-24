import type { CSSProperties, ReactNode } from 'react';
import styles from './DefinitionList.module.css';

/* One term/detail list for every small fact grid. Columns are auto-fit, so a
   narrow screen loses columns without a breakpoint list.

   `field` is the ledger pose: one named constraint per row, the term in a
   fixed column, a hairline between rows. Use it for a record whose rows are
   fields of one artifact; the rows are not comparable columns, so a table
   would invent a header the record does not have.

   A row may carry one decorative glyph. It is a prefix inside the term, so it
   reads the term's row; it never owns a line of its own. */
export type DefinitionItem = { term: ReactNode; detail: ReactNode; icon?: ReactNode };

const VARIANTS = {
  term: styles['termVariant'],
  metric: styles['metricVariant'],
  field: styles['fieldVariant'],
};
const RULES = { none: undefined, top: styles['ruleTop'], both: styles['ruleBoth'] };

export type DefinitionListProps = {
  items: DefinitionItem[];
  label?: string;
  variant?: keyof typeof VARIANTS;
  minColumn?: string;
  rule?: keyof typeof RULES;
  className?: string;
  /* Page-sheet anchor; painted as `data-surface-el` on the root. */
  hook?: string;
};

export function DefinitionList({
  items,
  label,
  variant = 'term',
  minColumn,
  rule = 'none',
  className,
  hook,
}: DefinitionListProps) {
  const rootClass = [styles['root'], VARIANTS[variant], RULES[rule], className]
    .filter(Boolean)
    .join(' ');
  const style = minColumn ? ({ '--definition-min': minColumn } as CSSProperties) : undefined;

  return (
    <dl className={rootClass} aria-label={label} style={style} data-component="DefinitionList" data-surface-el={hook}>
      {items.map((item, index) => (
        <div className={styles['item']} key={index}>
          <dt className={styles['term']} data-type-part="term">
            {item.icon ? <span className={styles['icon']} aria-hidden="true">{item.icon}</span> : null}
            {item.term}
          </dt>
          <dd className={styles['detail']} data-type-part="detail">{item.detail}</dd>
        </div>
      ))}
    </dl>
  );
}
