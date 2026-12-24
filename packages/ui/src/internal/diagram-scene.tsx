/* Diagram notation primitives. A tile is a diagram card or contour; a key
   repeats the role recipe in small marks. Illustration shares only the lower
   geometry, tokens, shapes, and arrows, never these notation recipes. */

import type { ReactNode } from 'react';
import type { ShapeKind } from '../components/Shape/Shape';
import type {
  DiagramChannel,
  DiagramEmphasis,
  DiagramLegendEntry,
  DiagramNodeShape,
  DiagramRole,
} from '../../diagram-contract.ts';
import { Card } from '../components/Card/Card';
import { Shape } from '../components/Shape/Shape';
import { WavyArrow } from '../components/WavyArrow/WavyArrow';
import { Icon } from './Icon';
import roleStyles from './diagram-roles.module.css';
import styles from './scene.module.css';

const roleClass = (role: DiagramRole): string => roleStyles[role] ?? '';

const emphasisClass = (emphasis: DiagramEmphasis | undefined): string =>
  emphasis === 'quiet' ? styles['quiet'] ?? '' : styles['strong'] ?? '';

const channelClass = (channel: DiagramChannel | undefined): string | null =>
  channel === 'dashed' ? styles['dashed'] ?? '' : channel === 'dotted' ? styles['dotted'] ?? '' : null;

export type SceneTileModel = {
  title: string;
  meta?: string | undefined;
  items?: readonly string[] | undefined;
  icon?: string | undefined;
  role: DiagramRole;
  emphasis?: DiagramEmphasis | undefined;
  channel?: DiagramChannel | undefined;
  shape?: DiagramNodeShape | undefined;
  dataShape?: string | undefined;
  width: number;
  height: number;
  href?: string | undefined;
  abstract?: boolean | undefined;
  content?: ReactNode;
};

function SceneBody({ model, content }: { model: SceneTileModel; content?: ReactNode }) {
  if (content !== undefined) return <>{content}</>;
  return (
    <>
      <span className={styles['heading']}>
        {model.icon ? <span className={styles['icon']}><Icon name={model.icon} /></span> : null}
        <span className={styles['title']} data-scene-text="title">{model.title}</span>
      </span>
      {model.meta ? <span className={styles['meta']} data-scene-text="meta">{model.meta}</span> : null}
      {model.items?.length ? (
        <span className={styles['items']}>
          {model.items.map((item) => <span className={styles['item']} data-scene-text="item" key={item}>{item}</span>)}
        </span>
      ) : null}
    </>
  );
}

/* One tile is a real card or a notation contour. It owns no semantics: the
   role names meaning, the caller owns placement. */
export function SceneTile({ model }: { model: SceneTileModel }) {
  const abstract = model.abstract === true;
  const shape = model.shape !== undefined && model.shape !== 'card';
  const kind: ShapeKind = model.shape === undefined || model.shape === 'card'
    ? 'rect'
    : (model.shape as ShapeKind);
  const role = roleClass(model.role);
  const emphasis = emphasisClass(model.emphasis);
  const tone = [role, emphasis].join(' ');
  const label = shape && !abstract ? (
    <span className={styles['shapeLabel']} data-has-icon={model.icon === undefined ? undefined : ''}>
      {model.icon ? <span className={styles['shapeIcon']}><Icon name={model.icon} /></span> : null}
      <span className={styles['shapeTitle']}>{model.title}</span>
    </span>
  ) : null;
  const surface = shape ? (
    <svg className={styles['shapeCanvas']} viewBox={`0 0 ${model.width} ${model.height}`} aria-hidden="true" focusable="false">
      <Shape
        kind={kind}
        x={0}
        y={0}
        width={model.width}
        height={model.height}
        className={[styles['shapeSurface'], role, emphasis].filter(Boolean).join(' ')}
        dashed={model.channel === 'dashed'}
        dataSurface={model.href !== undefined}
      />
    </svg>
  ) : null;
  const body = abstract ? null : <SceneBody model={model} content={model.content} />;
  const cardClass = [styles['card'], role, emphasis, channelClass(model.channel)].filter(Boolean).join(' ');
  const card = abstract
    ? <div className={cardClass} data-surface="" />
    : <Card surface="panel" className={cardClass} data-surface="">{body}</Card>;
  const tile = shape ? <>{surface}{label}</> : card;
  const bodyNode = model.href === undefined ? tile : (
    <a
      className={styles['link']}
      href={model.href}
      aria-label={abstract ? model.title : undefined}
      {...(model.href.startsWith('#') ? { 'aria-controls': model.href.slice(1) } : {})}
    >
      {tile}
    </a>
  );
  return (
    <div
      className={[styles['tile'], shape ? styles['shapeNode'] : null, shape ? tone : null].filter(Boolean).join(' ')}
      data-diagram-shape={model.dataShape ?? model.shape}
    >
      {bodyNode}
    </div>
  );
}

/* The derived key repeats the role recipe in small marks. Only Diagram
   passes entries; an illustration never derives a key. */
export function SceneKey({ entries }: { entries: readonly DiagramLegendEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <div className={styles['key']} data-diagram-legend data-scene-key>
      {entries.map((entry) => {
        const id = entry.mark === 'role'
          ? `role-${entry.role}`
          : entry.mark === 'shape'
            ? `shape-${entry.shape}`
            : entry.mark === 'edge'
              ? `edge-${entry.channel}`
              : 'band';
        return (
          <span className={styles['keyItem']} key={id}>
            {entry.mark === 'role' ? (
              <span
                className={[styles['keyChip'], roleClass(entry.role), emphasisClass(entry.emphasis), channelClass(entry.channel)].filter(Boolean).join(' ')}
                aria-hidden="true"
              />
            ) : entry.mark === 'shape' ? (
              <svg className={styles['keyShape']} viewBox="0 0 18 12" aria-hidden="true" focusable="false">
                <Shape kind={entry.shape} x={0.5} y={0.5} width={17} height={11} radius={2} tone="outline" />
              </svg>
            ) : entry.mark === 'edge' ? (
              <svg className={styles['keyShape']} viewBox="0 0 36 24" aria-hidden="true" focusable="false">
                <WavyArrow points={[[1, 12], [33, 12]]} arrow="none" tone="line" />
              </svg>
            ) : (
              <span className={styles['keyBand']} aria-hidden="true" />
            )}
            <span>{entry.label}</span>
          </span>
        );
      })}
    </div>
  );
}
