import { Icon } from '../../internal/Icon';
import { Surface } from '../Surface/Surface';
import styles from './Pager.module.css';

export type PagerLink = {
  href: string;
  label: string;
};

export type PagerProps = {
  previous?: PagerLink;
  next?: PagerLink;
  /** The navigation landmark's accessible name. */
  label?: string;
  className?: string;
};

type Direction = 'prev' | 'next';

/* One door in the reading order. Surface owns the perimeter; this sheet owns
   the door rhythm and the state wash. The arrow is decorative: the words name
   the link, and `rel` gives the walking order. */
function PagerDoor({ direction, link }: { direction: Direction; link: PagerLink }) {
  const previous = direction === 'prev';
  return (
    <Surface
      asChild
      surface="panel"
      className={styles['door']}
      data-component="Pager"
      data-direction={direction}
    >
      <a href={link.href} rel={previous ? 'prev' : 'next'}>
        <span className={styles['direction']} data-type-part="direction">
          {previous ? <Icon name="arrow-left" className={`icon ${styles['arrow']}`} /> : null}
          <span>{previous ? 'Previous' : 'Next'}</span>
          {previous ? null : <Icon name="arrow-right" className={`icon ${styles['arrow']}`} />}
        </span>
        <strong className={styles['title']} data-type-part="title">{link.label}</strong>
      </a>
    </Surface>
  );
}

export function Pager({ previous, next, label = 'Document pager', className }: PagerProps) {
  if (!previous && !next) return null;
  return (
    <nav
      className={[styles['root'], className].filter(Boolean).join(' ')}
      aria-label={label}
      data-component="Pager"
    >
      <div className={styles['doors']}>
        {previous ? <PagerDoor direction="prev" link={previous} /> : null}
        {next ? <PagerDoor direction="next" link={next} /> : null}
      </div>
    </nav>
  );
}
