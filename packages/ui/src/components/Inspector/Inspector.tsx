import type { ComponentProps, ReactNode } from 'react';
import type { DiagramChannel, DiagramRole } from '../../../diagram-contract.ts';
import roleStyles from '../../internal/diagram-roles.module.css';
import styles from './Inspector.module.css';

/* The diagram inspector is the explanation side of a drawing. A panel carries
   the same node identity as its tile (icon, role hue, channel) at annotation
   scale so the reader pairs them without a second legend. The panel paints no
   independent surface: the diagram frame owns the perimeter and seam. A note
   band wraps compact copy beside a stacked drawing. Both use the note voice for
   body text. */
export type InspectorProps = Omit<ComponentProps<'div'>, 'title' | 'role'> & {
  variant?: 'panel' | 'note';
  title?: string;
  meta?: string;
  icon?: ReactNode;
  role?: DiagramRole;
  channel?: DiagramChannel;
};

const roleClass = (role: DiagramRole | undefined) => (role === undefined ? null : roleStyles[role]);
const channelClass = (channel: DiagramChannel | undefined) => (
  channel === 'dashed' ? styles['dashed'] : channel === 'dotted' ? styles['dotted'] : null
);

export function Inspector({
  variant = 'panel',
  title,
  meta,
  icon,
  role,
  channel,
  children,
  className,
  ...props
}: InspectorProps) {
  if (variant === 'note') {
    return (
      <div
        className={[styles['note'], className].filter(Boolean).join(' ')}
        data-component="Inspector"
        data-inspector-note=""
        {...props}
      >
        {children}
      </div>
    );
  }
  const chip = icon === undefined
    ? undefined
    : (
      <span className={[styles['chip'], channelClass(channel)].filter(Boolean).join(' ')} data-inspector-role>
        {icon}
      </span>
    );
  const rootClass = [styles['panel'], roleClass(role), className].filter(Boolean).join(' ');
  return (
    <div
      className={rootClass}
      data-component="Inspector"
      data-inspector-panel=""
      data-diagram-role={role}
      data-diagram-channel={channel}
      {...props}
    >
      {title === undefined ? null : (
        <header className={styles['identity']}>
          {chip}
          <span className={styles['heading']}>
            <h3 className={styles['title']} data-type-part="title">{title}</h3>
            {meta === undefined ? null : <span className={styles['meta']} data-type-part="meta">{meta}</span>}
          </span>
        </header>
      )}
      {children}
    </div>
  );
}
