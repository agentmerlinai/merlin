import { Children, type ReactNode } from 'react';
import { Header } from '../components/Header/Header';

/* A page or section opens on one reading flow. The header fills its band;
   text caps only when a pack opts a measure role in. `grid--stack-md` makes
   the placement full width on a phone. */
export function PageHeader({
  id,
  level = 1,
  eyebrow,
  title,
  lead,
  action,
  spacing,
  children,
}: {
  id?: string;
  level?: 1 | 2 | 3;
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  action?: ReactNode;
  spacing?: 'hero' | 'close';
  children?: ReactNode;
}) {
  return (
    <header
      id={id}
      className={`page-header grid--stack-md${spacing ? ` page-header--${spacing}` : ''}`}
      data-layout="PageHeader"
      data-role="flow"
      data-slot="default"
      data-spacing="gap"
      data-clearance={spacing === 'close' ? 'self' : undefined}
    >
      <div className="page-header__content" data-spacing="gap">
        <Header level={level} eyebrow={eyebrow} title={title} lead={lead} action={action} />
        {/* An empty slot array is a page with no actions. Rendering the
            wrapper would spend one measure gap on a zero-height box. */}
        {Children.count(children) > 0 ? <div className="page-header__support" data-spacing="gap">{children}</div> : null}
      </div>
    </header>
  );
}
