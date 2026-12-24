import type { ReactNode } from 'react';
import { Button } from '../Button/Button';
import styles from './CTAGroup.module.css';

/* One action group per surface: the primary action, then one optional
   secondary link. Links are rendered by Button asChild, so a page never opens
   a second button recipe and a navigation action is still a link. */
export type CTA = {
  label: string;
  href: string;
  icon?: ReactNode;
};

export type CTAGroupProps = {
  primary: CTA;
  secondary?: CTA;
  /* Place the action row at the inline start or end of its slot. */
  align?: 'start' | 'end';
  className?: string;
};

export function CTAGroup({ primary, secondary, align = 'start', className }: CTAGroupProps) {
  return (
    <div
      className={[styles['root'], className].filter(Boolean).join(' ')}
      data-component="CTAGroup"
      data-align={align}
    >
      <Button asChild variant="action">
        <a href={primary.href}>
          {primary.icon}
          {primary.label}
        </a>
      </Button>
      {secondary ? (
        <Button asChild variant="outline">
          <a href={secondary.href}>
            {secondary.icon}
            {secondary.label}
          </a>
        </Button>
      ) : null}
    </div>
  );
}
