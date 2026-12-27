import type { ReactNode } from 'react';
import styles from './FeatureGroup.module.css';

/* A feature group is two to six parallel claims. It is a list because the
   claims share one subject and one reading order; one card per claim would
   make one subject per card. */
export type Feature = {
  title: string;
  body: ReactNode;
  icon?: ReactNode;
};

export type FeatureGroupProps = {
  label: string;
  items: Feature[];
  columns?: 2 | 3 | 4;
  /* `plain` keeps a flat list; `ruled` separates cells with a hairline,
     larger air, and an icon plate that leads the title. */
  presentation?: 'plain' | 'ruled';
  className?: string;
};

export function FeatureGroup({ label, items, columns = 3, presentation = 'plain', className }: FeatureGroupProps) {
  const ruled = presentation === 'ruled';
  /* The column class is a CSS-module key: a template literal must be resolved
     through the styles map, or the painted grid keeps its fallback. */
  return (
    <ul
      className={[styles['root'], styles[`feature-columns-${columns}`], ruled ? styles['ruled'] : null, className]
        .filter(Boolean)
        .join(' ')}
      aria-label={label}
      data-component="FeatureGroup"
      data-presentation={presentation}
    >
      {items.map((item) => (
        <li className={styles['item']} key={item.title}>
          <h3 className={styles['title']} data-type-part="title">
            {item.icon
              ? <span className={ruled ? styles['plate'] : styles['icon']} aria-hidden="true" {...(ruled ? { 'data-icon-role': 'art' } : {})}>{item.icon}</span>
              : null}
            {item.title}
          </h3>
          <p className={styles['body']} data-type-part="body">{item.body}</p>
        </li>
      ))}
    </ul>
  );
}
