import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Card.module.css';

/* A card names one surface role and owns only its layout. Fill, border,
   radius, and shadow stay in `surfaces.css`, so the corner preset and the
   theme paint every card. Spacing is a pair of variables a page can tune
   without forking the recipe. */
const SURFACES = {
  panel: 'surface-panel',
  well: 'surface-well',
  plate: 'surface-plate',
} as const;

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  surface?: keyof typeof SURFACES;
};

function CardRoot({ surface = 'panel', className, children, ...props }: CardProps) {
  const rootClass = [SURFACES[surface], styles.root, className].filter(Boolean).join(' ');
  return (
    <div className={rootClass} {...props}>
      {children}
    </div>
  );
}

const TITLES = {
  sm: styles.titleSm,
  md: styles.titleMd,
  lg: styles.titleLg,
  xl: styles.titleXl,
};

export type CardHeaderProps = {
  title: ReactNode;
  icon?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  titleAs?: 'h2' | 'h3' | 'h4';
  titleSize?: keyof typeof TITLES;
  className?: string;
};

/* The header owns the one title rhythm: an optional eyebrow (a state or a
   group name), the title, and the actions that belong on the same line. */
function Header({
  title,
  icon,
  eyebrow,
  actions,
  titleAs: Title = 'h3',
  titleSize = 'md',
  className,
}: CardHeaderProps) {
  const headerClass = [styles.header, className].filter(Boolean).join(' ');
  return (
    <header className={headerClass}>
      <div className={styles.heading}>
        {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
        <Title className={[styles.title, TITLES[titleSize]].join(' ')}>
          {icon ? <span className={styles.icon}>{icon}</span> : null}
          {title}
        </Title>
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </header>
  );
}

function Index({ children }: { children: ReactNode }) {
  return <span className={styles.index}>{children}</span>;
}

export const Card = Object.assign(CardRoot, { Header, Index });
