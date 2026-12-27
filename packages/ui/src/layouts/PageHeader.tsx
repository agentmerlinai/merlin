import { Children, type ReactNode } from 'react';
import { Header } from '../components/Header/Header';
import type { MeasureRole } from '../measure';

/* A page or section opens on one reading flow. The header fills its band and
   its lead fills the available slot unless the surface opts into a measure
   role. `grid--stack-md` makes the placement full width on a phone. */
export function PageHeader({
  id,
  level = 1,
  eyebrow,
  title,
  lead,
  action,
  measure,
  spacing,
  aside,
  children,
}: {
  id?: string;
  level?: 1 | 2 | 3;
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  action?: ReactNode;
  measure?: MeasureRole;
  spacing?: 'hero' | 'close';
  /* A close statement may pair its copy with one brand anchor. */
  aside?: ReactNode;
  children?: ReactNode;
}) {
  const hasAside = Children.count(aside) > 0;
  const copy = (
    <>
      <Header level={level} eyebrow={eyebrow} title={title} lead={lead} action={action} {...(measure === undefined ? {} : { measure })} />
      {/* An empty slot array is a page with no actions. Rendering the
          wrapper would spend one measure gap on a zero-height box. */}
      {Children.count(children) > 0 ? <div className="page-header__support" data-spacing="gap">{children}</div> : null}
    </>
  );
  return (
    <header
      id={id}
      className={`page-header grid--stack-md${spacing ? ` page-header--${spacing}` : ''}${hasAside ? ' page-header--split' : ''}`}
      data-layout="PageHeader"
      data-role="flow"
      data-slot="default"
      data-spacing="gap"
      data-clearance={spacing === 'close' ? 'self' : undefined}
    >
      {/* The band stays one full-width content slot. A split pose owns an inner
          subgrid so the copy and the aside share the page tracks. */}
      <div className={`page-header__content${hasAside ? ' grid--stack-md' : ''}`} data-spacing="gap">
        {hasAside ? (
          <>
            <div className="page-header__copy" data-spacing="gap">{copy}</div>
            <div className="page-header__aside" data-slot="aside" data-spacing="gap">{aside}</div>
          </>
        ) : copy}
      </div>
    </header>
  );
}
