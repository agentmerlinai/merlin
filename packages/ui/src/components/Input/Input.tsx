import { useId } from 'react';
import styles from './Input.module.css';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement> &
  React.RefAttributes<HTMLInputElement> & {
    label?: string;
  };

export function Input({ label, id, ref, className, ...props }: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  if (label) {
    return (
      <div data-component="Input">
        <label htmlFor={inputId} className={styles['label']} data-type-part="label">
          {label}
        </label>
        <input id={inputId} ref={ref} className={[styles['input'], className].filter(Boolean).join(' ')} data-type-part="field" {...props} />
      </div>
    );
  }

  return <input id={inputId} ref={ref} className={[styles['input'], className].filter(Boolean).join(' ')} data-component="Input" data-type-part="field" {...props} />;
}
