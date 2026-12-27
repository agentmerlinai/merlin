import type { ReactNode } from 'react';
import styles from './Header.module.css';
import { measureAttrs, type MeasureRole } from '../../measure';

/* A page or section opens with one heading and its lead. The level is the
   reader's outline, not a size knob: the stylesheet maps each level to one
   type role, so a theme that retunes the scale moves the outline with it. */
const LEVELS = { 1: styles['level1'], 2: styles['level2'], 3: styles['level3'] } as const;

export type HeaderProps = {
  eyebrow?: ReactNode;
  icon?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  level?: 1 | 2 | 3;
  action?: ReactNode;
  className?: string;
  /* Opt into the reading cap only where the surface owns a measured column. */
  measure?: MeasureRole;
};

export function Header({ eyebrow, icon, title, lead, level = 2, action, className, measure }: HeaderProps) {
  const Tag = `h${level}` as const;
  return (
    <header className={[styles['root'], className].filter(Boolean).join(' ')} data-component="Header">
      {eyebrow ? <p className={styles['eyebrow']} data-type-part="eyebrow">{eyebrow}</p> : null}
      <div className={styles['row']}>
        <Tag
          className={[styles['title'], LEVELS[level], icon ? styles['withIcon'] : null].filter(Boolean).join(' ')}
          data-type-part="title"
        >
          {icon ? <span className={styles['icon']} aria-hidden="true">{icon}</span> : null}
          <span className={styles['text']}>{title}</span>
        </Tag>
        {action ? <div className={styles['action']}>{action}</div> : null}
      </div>
      {lead ? <p className={styles['lead']} data-type-part="lead" {...measureAttrs(measure)}>{lead}</p> : null}
    </header>
  );
}
