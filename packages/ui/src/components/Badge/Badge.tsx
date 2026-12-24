import type { ReactNode } from 'react';
import styles from './Badge.module.css';

export type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & {
  variant?: 'primary' | 'accent' | 'error' | 'warning' | 'success' | 'plate';
  dot?: boolean;
  /* A leading glyph is a slot, not a second recipe: the badge owns the size,
     the ink, and the gap. */
  icon?: ReactNode;
};

export function Badge({ variant = 'primary', dot, icon, className, children, ...props }: BadgeProps) {
  const variantClass = styles[variant];
  const rootClass = [styles['root'], variantClass, className].filter(Boolean).join(' ');

  return (
    <span className={rootClass} data-component="Badge" data-type-part="label" {...props}>
      {icon ? <span className={styles['icon']} data-slot="icon">{icon}</span> : null}
      {dot && <span className={styles['dot']} aria-hidden />}
      {children}
    </span>
  );
}
