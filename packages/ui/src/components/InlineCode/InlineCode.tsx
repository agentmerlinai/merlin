import type { HTMLAttributes } from 'react';
import styles from './InlineCode.module.css';

export type InlineCodeProps = HTMLAttributes<HTMLElement>;

export function InlineCode({ className, children, ...props }: InlineCodeProps) {
  return (
    <code className={[styles['root'], className].filter(Boolean).join(' ')} data-component="InlineCode" data-type-part="code" {...props}>
      {children}
    </code>
  );
}
