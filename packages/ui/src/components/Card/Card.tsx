import type { HTMLAttributes, ReactNode } from 'react';
import { Surface, type SurfaceRole } from '../Surface/Surface';
import styles from './Card.module.css';

/* A card names one surface role and owns only its layout. Fill, border,
   radius, and shadow stay in `surfaces.css`, so the corner preset and the
   theme paint every card. Spacing is a pair of variables a page can tune
   without forking the recipe. */
export type CardProps = HTMLAttributes<HTMLDivElement> & {
  surface?: SurfaceRole;
};

function CardRoot({ surface = 'panel', className, children, ...props }: CardProps) {
  return (
    <Surface
      surface={surface}
      className={[styles['root'], className].filter(Boolean).join(' ')}
      data-component="Card"
      {...props}
    >
      {children}
    </Surface>
  );
}

const TITLES = {
  sm: styles['titleSm'],
  md: styles['titleMd'],
  lg: styles['titleLg'],
  xl: styles['titleXl'],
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
  const headerClass = [styles['header'], className].filter(Boolean).join(' ');
  return (
    <header className={headerClass}>
      <div className={styles['heading']}>
        {eyebrow ? <p className={styles['eyebrow']} data-type-part="eyebrow">{eyebrow}</p> : null}
        <Title className={[styles['title'], TITLES[titleSize]].join(' ')} data-type-part="title">
          {icon ? <span className={styles['icon']}>{icon}</span> : null}
          {title}
        </Title>
      </div>
      {actions ? <div className={styles['actions']}>{actions}</div> : null}
    </header>
  );
}

function Index({ children }: { children: ReactNode }) {
  return <span className={styles['index']} data-type-part="index">{children}</span>;
}

export const Card = Object.assign(CardRoot, { Header, Index });
