/* The shared art frame. A figure and a diagram own the same recipe: one
   surface, one scrollport at narrow slots, one caption. The frame owns only
   the frame; the drawing and its names stay with the component. */

import type { HTMLAttributes, ReactNode } from 'react';
import type { IconRoleName } from '@merlin/theme/kits';
import { ART_SCENE_MARKERS } from '../../contract';
import styles from './ArtFrame.module.css';

export type ArtFrameProps = HTMLAttributes<HTMLElement> & {
  component: string;
  label: string;
  role?: 'img' | 'group' | undefined;
  caption?: string | undefined;
  /** Optional key rendered under the canvas, above the footer and caption. */
  legend?: ReactNode;
  /** Page copy under the canvas, before the caption. Shares the legend and caption width. */
  footer?: ReactNode;
  describedBy?: string | undefined;
  /** Drawing owns its internal clearance; the frame adds no default inset. */
  flush?: boolean | undefined;
  /** Hug the drawing; a narrow slot still scrolls it. */
  fit?: boolean | undefined;
  /** Place the drawing at the start of the slot or centre it; the caption follows. */
  align?: 'start' | 'center' | undefined;
  /** Mark the canvas as an art scene bound by the art.scene law. */
  scene?: boolean | undefined;
  /** Icon role the drawing declares for every glyph inside the canvas. */
  iconRole?: IconRoleName | undefined;
  /** Paint the panel surface and scrollport. False keeps a bare page-art canvas. */
  framed?: boolean | undefined;
  /** Keep the scrollport but let an enclosing shared frame paint the surface. */
  embedded?: boolean | undefined;
  children: ReactNode;
};

export function ArtFrame({
  component,
  label,
  role = 'img',
  caption,
  legend,
  footer,
  describedBy,
  flush = false,
  fit = false,
  align = 'start',
  scene = false,
  iconRole,
  framed = true,
  embedded = false,
  className,
  children,
  ...rest
}: ArtFrameProps) {
  const canvas = [
    styles['canvas'],
    framed && !embedded && !flush ? styles['framed'] : null,
    fit ? styles['fit'] : null,
    embedded ? styles['embedded'] : null,
    framed ? null : styles['bare'],
  ].filter(Boolean).join(' ');
  const root = [styles['root'], align === 'center' ? styles['center'] : null, className]
    .filter(Boolean).join(' ');
  const sceneAttr = scene ? { [ART_SCENE_MARKERS.scene]: '' } : {};
  const roleAttr = iconRole ? { 'data-icon-role': iconRole } : {};
  const hasLegend = Boolean(legend);
  const hasFooter = Boolean(footer);
  const hasCaption = Boolean(caption);
  return (
    <figure className={root} data-component={component} {...rest}>
      <div className={canvas} role={role} aria-label={label} aria-describedby={describedBy} tabIndex={0} {...sceneAttr} {...roleAttr}>
        {children}
      </div>
      {hasLegend || hasFooter || hasCaption ? (
        <div className={styles['copy']} data-art-copy>
          {hasLegend ? <div data-art-slot="legend">{legend}</div> : null}
          {hasFooter ? <div data-art-slot="footer">{footer}</div> : null}
          {hasCaption ? (
            <figcaption className={styles['caption']} data-art-slot="caption" data-type-part="caption">
              {caption}
            </figcaption>
          ) : null}
        </div>
      ) : null}
    </figure>
  );
}
