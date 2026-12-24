import { Slot } from '@radix-ui/react-slot';
import type { ComponentProps, ReactNode } from 'react';
import styles from './NestedList.module.css';

/* One indentation geometry for every nested list. Depth comes from the DOM:
   a nested list owns the step, a row owns the inset. A guide is an optional
   border on the nested group; it never changes the row text column. */
export type NestedListProps = {
  /** Accessible name when the list needs one. */
  label?: string;
  ordered?: boolean;
  guide?: boolean;
  className?: string;
  children: ReactNode;
};

export function NestedList({
  label,
  ordered = false,
  guide = false,
  className,
  children,
}: NestedListProps) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List
      className={[styles['root'], className].filter(Boolean).join(' ')}
      aria-label={label}
      role="list"
      data-component="NestedList"
      data-guide={guide ? 'true' : undefined}
    >
      {children}
    </List>
  );
}

export type NestedItemProps = {
  className?: string;
  children: ReactNode;
};

export function NestedItem({ className, children }: NestedItemProps) {
  return <li className={[styles['item'], className].filter(Boolean).join(' ')}>{children}</li>;
}

export type NestedRowProps = ComponentProps<'div'> & {
  asChild?: boolean;
};

export function NestedRow({ asChild, className, ...props }: NestedRowProps) {
  const Comp = asChild ? Slot : 'div';
  return <Comp className={[styles['row'], className].filter(Boolean).join(' ')} {...props} />;
}
