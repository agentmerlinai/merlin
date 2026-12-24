import { useId } from 'react';
import { Icon } from '../../internal/Icon';
import styles from './Select.module.css';

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> &
  React.RefAttributes<HTMLSelectElement> & {
    label?: string;
  };

export function Select({ label, id, ref, className, children, ...props }: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div className={styles['root']} data-component="Select">
      {label ? (
        <label htmlFor={selectId} className={styles['label']} data-type-part="label">
          {label}
        </label>
      ) : null}
      <div className={styles['field']}>
        <select
          id={selectId}
          ref={ref}
          className={[styles['select'], className].filter(Boolean).join(' ')}
          data-type-part="field"
          {...props}
        >
          {children}
        </select>
        <Icon name="caret-down" className={`icon ${styles['chevron']}`} />
      </div>
    </div>
  );
}
