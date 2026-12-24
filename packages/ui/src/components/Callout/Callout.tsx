import { Prose, type Block } from '../Prose/Prose';
import { Surface } from '../Surface/Surface';
import styles from './Callout.module.css';

/* A callout is an inline aside, not an alert. The visible title gives the
   variant a non-color cue, and the surface role owns fill, border, and radius;
   each variant only tints the well variables and the title ink. */
export type CalloutVariant = 'note' | 'tip' | 'warning' | 'danger';

const LABELS: Record<CalloutVariant, string> = {
  note: 'Note',
  tip: 'Tip',
  warning: 'Warning',
  danger: 'Danger',
};

export type CalloutProps = {
  variant?: CalloutVariant;
  title?: string;
  blocks: Block[];
  className?: string;
};

export function Callout({ variant = 'note', title, blocks, className }: CalloutProps) {
  return (
    <Surface
      surface="well"
      className={[styles['root'], styles[variant], className].filter(Boolean).join(' ')}
      data-component="Callout"
      data-variant={variant}
    >
      <p className={styles['title']} data-type-part="title">{title ?? LABELS[variant]}</p>
      <Prose blocks={blocks} variant="note" />
    </Surface>
  );
}
