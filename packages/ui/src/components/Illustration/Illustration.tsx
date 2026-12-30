import { Fragment } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type {
  IllustrationDrawing,
  IllustrationFigure,
  IllustrationLink,
  IllustrationTimelineMark,
} from '../../../illustration-contract.ts';
import { ArtScene } from '../ArtScene/ArtScene';
import { Connector } from '../Connector/Connector';
import { Shape } from '../Shape/Shape';
import { WavyArrow } from '../WavyArrow/WavyArrow';
import { svgIdPart } from '../../internal/DiagramLine';
import { Icon } from '../../internal/Icon';
import styles from './Illustration.module.css';

/* The illustration layer is non-interactive. It stages one scene from
   illustration-only figures, figure-anchored washes, and gestural links over
   shared lower primitives. It never reads diagram tiles, roles, or a key. */
export type IllustrationProps = {
  drawing: IllustrationDrawing;
  className?: string;
  /** Paint the panel surface and scrollport. False keeps a bare page-art canvas. */
  framed?: boolean;
};

type ColumnStyle = CSSProperties & {
  '--illustration-column'?: number;
  '--timeline-order'?: number;
  '--stack-order'?: number;
};
type StackStyle = CSSProperties & { '--stack-order'?: number };
type ColumnsStyle = CSSProperties & { '--illustration-columns'?: string };
type TimelineStyle = CSSProperties & { '--timeline-order'?: number; gridColumn?: number | string };

function timelineStyle(column: number | string, order: number): TimelineStyle {
  return { gridColumn: column, '--timeline-order': order };
}

function stackStyle(order: number | undefined): StackStyle {
  return order === undefined ? {} : { '--stack-order': order };
}

function linkTone(tone: IllustrationLink['tone']): 'line' | 'primary' | 'accent' {
  return tone === 'ink' ? 'line' : tone;
}

/* Weighted column for focus, orbit, layered, and timeline tracks: the hero
   owns the widest column, the supporting cast the next, and compact figures
   share the base column. Story and flow tracks instead size figures to content
   and give spare width to link lanes. */
const FIGURE_WEIGHT: Record<IllustrationFigure['kind'], number> = {
  hero: 1.6,
  support: 1.15,
  artifact: 1,
  accent: 1,
};

function columnStyle(column: number): ColumnStyle {
  return { '--illustration-column': column };
}

function FigureGlyph({ icon }: { icon: string | undefined }): ReactNode {
  if (icon === undefined) return null;
  return (
    <span className={styles['glyph']} data-art-glyph>
      <Icon name={icon} />
    </span>
  );
}

function FigureText({ children, role }: { children: ReactNode; role: 'title' | 'meta' | 'tagTitle' }): ReactNode {
  return (
    <span className={styles[role]} data-art-text data-art-role={role}>
      {children}
    </span>
  );
}

/* Badge and body are siblings in the figure grid: the badge owns the reserved
   top lane and never overlaps the contour or a neighbour. Templates paint
   content slots only: a draft adds sketch lines, a page adds action and checks. */
function SketchLines(): ReactNode {
  return (
    <span className={styles['sketchLines']} data-art-sketch data-art-detail="placeholder" aria-hidden="true">
      <span /><span /><span />
    </span>
  );
}

function PageChecks({ checks }: { checks: readonly string[] }): ReactNode {
  return (
    <span className={styles['pageChecks']} data-art-checks data-art-detail="proof">
      {checks.map((check) => (
        <span key={check} className={styles['pageCheck']} data-icon-role="chrome">
          <Icon name="check-circle" />
          <span data-art-text>{check}</span>
        </span>
      ))}
    </span>
  );
}

function FigureHead({ figure }: { figure: IllustrationFigure }): ReactNode {
  return (
    <>
      <FigureGlyph icon={figure.icon} />
      <span className={styles['copy']}>
        <FigureText role="title">{figure.title}</FigureText>
        {figure.meta ? <FigureText role="meta">{figure.meta}</FigureText> : null}
      </span>
    </>
  );
}

function FigureContent({ figure }: { figure: IllustrationFigure }): ReactNode {
  if (figure.figure === 'page') {
    return (
      <>
        <span className={styles['pageHead']}>
          <FigureHead figure={figure} />
        </span>
        {figure.action ? <span className={styles['pageAction']} data-art-text>{figure.action}</span> : null}
        {figure.checks && figure.checks.length > 0 ? <PageChecks checks={figure.checks} /> : null}
      </>
    );
  }
  if (figure.figure === 'draft') {
    return (
      <>
        <span className={styles['draftHead']}>
          <FigureHead figure={figure} />
        </span>
        <SketchLines />
      </>
    );
  }
  return <FigureHead figure={figure} />;
}

function FigureBody({ figure }: { figure: IllustrationFigure }): ReactNode {
  return (
    <>
      {figure.badge ? (
        <span className={styles['badge']} data-art-badge data-art-detail="badge">
          <span className={styles['badgeDot']} data-art-detail="state-dot" aria-hidden="true" />
          {figure.badge}
        </span>
      ) : null}
      <span className={styles['paint']} data-art-paint>
        <span className={styles['silhouette']}>
          <FigureWash figure={figure} />
          <span className={styles['body']} data-art-body data-art-detail="contour">
            <FigureContent figure={figure} />
          </span>
        </span>
      </span>
    </>
  );
}

function FigureTag({ figure }: { figure: IllustrationFigure }): ReactNode {
  return (
    <span className={styles['tag']} data-art-body data-art-detail="contour">
      <FigureGlyph icon={figure.icon} />
      <FigureText role="tagTitle">{figure.title}</FigureText>
    </span>
  );
}

/* Washes are CSS blobs anchored inside the figure paint cell. The wash is the
   emphasis layer; only the hero carries a focus ring, solid when active and
   dashed when provisional. */
function FigureWash({ figure }: { figure: IllustrationFigure }): ReactNode {
  if (figure.kind !== 'hero' && figure.kind !== 'support') return null;
  return (
    <span className={styles['figureWash']} data-art-wash aria-hidden="true">
      <span className={styles['washFill']} data-art-detail="wash" />
      {figure.kind === 'hero' ? <span className={styles['washRing']} data-art-detail="focus-ring" /> : null}
    </span>
  );
}

export function ArtFigure({
  figure,
  part,
  column,
  order,
  stackOrder,
  bypassTone,
}: {
  figure: IllustrationFigure;
  part?: string | undefined;
  column?: number | undefined;
  order?: number | undefined;
  stackOrder?: number | undefined;
  bypassTone?: IllustrationLink['tone'] | undefined;
}): ReactNode {
  const className = [
    styles['figure'],
    styles[`kind-${figure.kind}`],
    styles[`template-${figure.figure}`],
    styles[`tone-${figure.tone}`],
  ].filter(Boolean).join(' ');
  const style: ColumnStyle = {
    ...(column === undefined ? {} : columnStyle(column)),
    ...(order === undefined ? {} : { '--timeline-order': order }),
    ...stackStyle(stackOrder),
  };
  return (
    <div
      className={className}
      data-art-part={part}
      data-art-state={figure.state}
      data-illustration-kind={figure.kind}
      data-illustration-template={figure.figure}
      {...(bypassTone === undefined ? {} : { 'data-art-bypass-anchor': '', 'data-bypass-tone': bypassTone })}
      style={Object.keys(style).length > 0 ? style : undefined}
    >
      {figure.kind === 'accent' ? <FigureTag figure={figure} /> : <FigureBody figure={figure} />}
    </div>
  );
}

/* Two orientations share one mark recipe: each viewBox matches its CSS box in
   graphics units, so the shared stroke and marker keep their declared size. */
function LinkMark({ link, scope }: { link: IllustrationLink; scope?: string | undefined }): ReactNode {
  const tone = link.state === 'retired' ? 'muted' : linkTone(link.tone);
  const dashed = link.state !== 'active';
  const mark = (orientation: 'horizontal' | 'vertical'): ReactNode => {
    const markerId = scope === undefined ? undefined : `${svgIdPart(scope)}-${svgIdPart(link.id)}-${orientation}`;
    const curved = link.kind === 'wave' || link.kind === 'curly';
    const points = orientation === 'horizontal'
      ? (curved
        ? [[4, 15], [44, 9]]
        : [[4, 18], [14, 6], [32, 16], [44, 8]])
      : (curved
        ? [[15, 4], [9, 44]]
        : [[18, 4], [6, 14], [16, 32], [8, 44]]);
    if (orientation === 'horizontal') {
      return (
        <svg
          className={[styles['linkMark'], styles['horizontal']].filter(Boolean).join(' ')}
          viewBox="0 0 48 24"
          aria-hidden="true"
          focusable="false"
          data-art-link-mark={orientation}
          data-art-detail={link.kind === 'curly' ? 'curly' : link.kind === 'wave' ? 'wave' : 'path'}
        >
          {curved ? (
            <WavyArrow id={markerId} points={points} smooth={link.kind === 'curly'} arrow="end" tone={tone} />
          ) : (
            <Connector id={markerId} points={points} arrow="end" tone={tone} dashed={dashed} />
          )}
        </svg>
      );
    }
    return (
      <svg
        className={[styles['linkMark'], styles['vertical']].filter(Boolean).join(' ')}
        viewBox="0 0 24 48"
        aria-hidden="true"
        focusable="false"
        data-art-link-mark={orientation}
        data-art-detail={link.kind === 'curly' ? 'curly' : link.kind === 'wave' ? 'wave' : 'path'}
      >
        {curved ? (
          <WavyArrow id={markerId} points={points} smooth={link.kind === 'curly'} arrow="end" tone={tone} />
        ) : (
          <Connector id={markerId} points={points} arrow="end" tone={tone} />
        )}
      </svg>
    );
  };
  return <>{mark('horizontal')}{mark('vertical')}</>;
}

export function ArtLink({
  link,
  scope,
  column,
  stackOrder,
}: {
  link: IllustrationLink;
  /** Drawing namespace for marker ids. Scene passes drawing.id; direct
      callers inside an island should pass a stable scope. */
  scope?: string | undefined;
  column?: number;
  stackOrder?: number | undefined;
}): ReactNode {
  const hasCopy = Boolean(link.label || link.detail);
  const style: ColumnStyle = { ...(column === undefined ? {} : columnStyle(column)), ...stackStyle(stackOrder) };
  return (
    <div
      className={[styles['link'], styles[link.kind], link.state === 'retired' ? styles['retired'] : null].filter(Boolean).join(' ')}
      data-art-link={link.id}
      data-art-state={link.state}
      style={Object.keys(style).length > 0 ? style : undefined}
    >
      <LinkMark link={link} scope={scope} />
      {hasCopy ? (
        <span className={styles['linkCopy']} data-art-link-copy>
          {link.label ? <span className={styles['linkLabel']} data-art-text data-art-role="link-label">{link.label}</span> : null}
          {link.detail ? <span className={styles['linkDetail']} data-art-text data-art-role="link-detail">{link.detail}</span> : null}
        </span>
      ) : null}
    </div>
  );
}

/* A bypass link spans from its source column to its target column in the roof
   lane, painting a switchback over retired figures. Its copy sits in the lane;
   stacked mode keeps it inline with the active route and footnotes retired figures. */
export function ArtBypass({
  link, startColumn, endColumn, stackOrder,
}: {
  link: IllustrationLink;
  startColumn: number;
  endColumn: number;
  stackOrder?: number | undefined;
}): ReactNode {
  const hasCopy = Boolean(link.label || link.detail);
  const style: CSSProperties = { gridColumn: `${String(startColumn)} / ${String(endColumn + 1)}`, ...stackStyle(stackOrder) };
  return (
    <div
      className={styles['bypass']}
      data-art-link={link.id}
      data-art-link-bypass=""
      data-bypass-tone={link.tone}
      style={style}
    >
      <span className={styles['bypassBridge']} data-art-bridge data-art-detail="bypass" aria-hidden="true">
        <span className={styles['bypass-route']} data-art-bypass-paint="route">
          <span className={styles['bypass-bar']} data-art-drop="bar" />
          <span className={styles['bypass-drop-start']} data-art-drop="start" />
          <span className={styles['bypass-drop-end']} data-art-drop="end">
            <span className={styles['bypass-arrow']} data-art-bypass-arrow="" />
          </span>
        </span>
      </span>
      {hasCopy ? (
        <span className={styles['linkCopy']} data-art-link-copy>
          {link.label ? <span className={styles['linkLabel']} data-art-text data-art-role="link-label">{link.label}</span> : null}
          {link.detail ? <span className={styles['linkDetail']} data-art-text data-art-role="link-detail">{link.detail}</span> : null}
        </span>
      ) : null}
    </div>
  );
}

/* Timeline columns follow scene order. A threshold owns its own narrow lane so
   the gate never sits on a figure or milestone; a horizon owns the open end. */
type TimelineLayout = {
  columns: string[];
  figureColumn: Map<string, number>;
  thresholdColumn: Map<string, number>;
  horizonColumn: number | undefined;
  epochSpan: Map<string, { from: number; to: number }>;
  futureStart: number | undefined;
};

function timelineLayoutOf(drawing: IllustrationDrawing): TimelineLayout {
  const thresholds = drawing.marks.filter((mark) => mark.kind === 'threshold');
  const thresholdByBefore = new Map(thresholds.map((mark) => [mark.before, mark]));
  const epochs = drawing.marks.filter((mark) => mark.kind === 'epoch');
  const horizon = drawing.marks.find((mark) => mark.kind === 'horizon');
  const columns: string[] = [];
  const figureColumn = new Map<string, number>();
  const thresholdColumn = new Map<string, number>();
  let column = 1;
  for (const figure of drawing.figures) {
    figureColumn.set(figure.id, column);
    columns.push(`minmax(0, ${String(FIGURE_WEIGHT[figure.kind])}fr)`);
    column += 1;
    const threshold = thresholdByBefore.get(figure.id);
    if (threshold) {
      thresholdColumn.set(threshold.id, column);
      columns.push('minmax(calc(24 * var(--graphics-unit)), auto)');
      column += 1;
    }
  }
  let horizonColumn: number | undefined;
  if (horizon) {
    horizonColumn = column;
    columns.push('minmax(0, 0.9fr)');
    column += 1;
  }
  const epochSpan = new Map<string, { from: number; to: number }>();
  for (const epoch of epochs) {
    const from = figureColumn.get(epoch.from);
    const to = figureColumn.get(epoch.to);
    if (from !== undefined && to !== undefined) epochSpan.set(epoch.id, { from, to });
  }
  const nextIndex = drawing.figures.findIndex((figure) => figure.state === 'next');
  const firstThreshold = thresholds[0];
  const futureStart = firstThreshold
    ? thresholdColumn.get(firstThreshold.id)
    : nextIndex >= 0
      ? figureColumn.get(drawing.figures[nextIndex]?.id ?? '')
      : horizonColumn;
  return { columns, figureColumn, thresholdColumn, horizonColumn, epochSpan, futureStart };
}

function timelineOrderOf(drawing: IllustrationDrawing): Map<string, number> {
  const index = new Map(drawing.figures.map((figure, position) => [figure.id, position]));
  const orders = new Map<string, number>();
  for (const [id, position] of index) orders.set(`figure:${id}`, position * 10);
  for (const mark of drawing.marks) {
    if (mark.kind === 'epoch') orders.set(`mark:${mark.id}`, (index.get(mark.from) ?? 0) * 10 - 2);
    if (mark.kind === 'milestone') orders.set(`mark:${mark.id}`, (index.get(mark.figure) ?? 0) * 10 + 1);
    if (mark.kind === 'threshold') orders.set(`mark:${mark.id}`, (index.get(mark.after) ?? 0) * 10 - 1);
    if (mark.kind === 'horizon') orders.set(`mark:${mark.id}`, (index.get(mark.after) ?? 0) * 10 + 5);
  }
  return orders;
}

function MarkCopy({ mark }: { mark: IllustrationTimelineMark }): ReactNode {
  return (
    <span className={styles['markCopy']} data-art-mark-label>
      <span className={styles['markLabel']} data-art-text>{mark.label}</span>
      {mark.detail ? <span className={styles['markDetail']} data-art-text>{mark.detail}</span> : null}
    </span>
  );
}

function MilestoneMark({
  mark,
  column,
  order,
  state,
}: {
  mark: IllustrationTimelineMark & { kind: 'milestone' };
  column: number;
  order: number;
  state: IllustrationFigure['state'];
}): ReactNode {
  return (
    <div
      className={[styles['mark'], styles['mark-milestone'], styles[`tone-${mark.tone}`], styles[`mark-state-${state}`]].filter(Boolean).join(' ')}
      data-art-mark={mark.id}
      data-art-mark-kind="milestone"
      data-art-state={state}
      style={timelineStyle(column, order)}
    >
      <span className={styles['markNode']} data-art-mark-node data-art-detail="milestone" aria-hidden="true" />
      <MarkCopy mark={mark} />
    </div>
  );
}

function ThresholdMark({
  mark,
  column,
  order,
}: {
  mark: IllustrationTimelineMark & { kind: 'threshold' };
  column: number;
  order: number;
}): ReactNode {
  return (
    <div
      className={[styles['mark'], styles['mark-threshold'], styles[`tone-${mark.tone}`]].filter(Boolean).join(' ')}
      data-art-mark={mark.id}
      data-art-mark-kind="threshold"
      style={timelineStyle(column, order)}
    >
      <span className={styles['thresholdGate']} data-art-mark-node data-art-detail="threshold" aria-hidden="true" />
      <MarkCopy mark={mark} />
    </div>
  );
}

function HorizonMark({
  mark,
  scope,
  column,
  order,
}: {
  mark: IllustrationTimelineMark & { kind: 'horizon' };
  scope: string;
  column: number;
  order: number;
}): ReactNode {
  const horizontal = (
    <svg
      className={[styles['horizonSvg'], styles['horizonHorizontal']].filter(Boolean).join(' ')}
      viewBox="0 0 80 24"
      aria-hidden="true"
      focusable="false"
      data-art-mark-node
    >
      <Connector id={`${svgIdPart(scope)}-${svgIdPart(mark.id)}-horizontal`} points={[[4, 12], [68, 12]]} arrow="end" tone="accent" />
      <Shape kind="diamond" x={66} y={4} width={16} height={16} tone="accent" />
    </svg>
  );
  const vertical = (
    <svg
      className={[styles['horizonSvg'], styles['horizonVertical']].filter(Boolean).join(' ')}
      viewBox="0 0 24 48"
      aria-hidden="true"
      focusable="false"
      data-art-mark-node
    >
      <Connector id={`${svgIdPart(scope)}-${svgIdPart(mark.id)}-vertical`} points={[[12, 4], [12, 40]]} arrow="end" tone="accent" />
      <Shape kind="diamond" x={4} y={32} width={16} height={16} tone="accent" />
    </svg>
  );
  return (
    <div
      className={[styles['mark'], styles['mark-horizon'], styles[`tone-${mark.tone}`]].filter(Boolean).join(' ')}
      data-art-mark={mark.id}
      data-art-mark-kind="horizon"
      style={timelineStyle(column, order)}
    >
      <span className={styles['horizonMark']} data-art-detail="horizon" aria-hidden="true">{horizontal}{vertical}</span>
      <MarkCopy mark={mark} />
    </div>
  );
}

function EpochMark({
  mark,
  span,
  order,
}: {
  mark: IllustrationTimelineMark & { kind: 'epoch' };
  span: { from: number; to: number };
  order: number;
}): ReactNode {
  return (
    <div
      className={[styles['mark'], styles['mark-epoch'], styles[`tone-${mark.tone}`]].filter(Boolean).join(' ')}
      data-art-mark={mark.id}
      data-art-mark-kind="epoch"
      data-art-detail="epoch"
      style={timelineStyle(`${String(span.from)} / ${String(span.to + 1)}`, order)}
    >
      <MarkCopy mark={mark} />
    </div>
  );
}

function TimelineMarks({
  drawing,
  layout,
  orders,
}: {
  drawing: IllustrationDrawing;
  layout: TimelineLayout;
  orders: Map<string, number>;
}): ReactNode {
  const figureStates = new Map(drawing.figures.map((figure) => [figure.id, figure.state]));
  return (
    <>
      {drawing.marks.map((mark) => {
        const order = orders.get(`mark:${mark.id}`) ?? 0;
        if (mark.kind === 'epoch') {
          const span = layout.epochSpan.get(mark.id);
          return span ? <EpochMark key={mark.id} mark={mark} span={span} order={order} /> : null;
        }
        if (mark.kind === 'milestone') {
          const column = layout.figureColumn.get(mark.figure);
          const state = figureStates.get(mark.figure) ?? 'active';
          return column === undefined ? null : <MilestoneMark key={mark.id} mark={mark} column={column} order={order} state={state} />;
        }
        if (mark.kind === 'threshold') {
          const column = layout.thresholdColumn.get(mark.id);
          return column === undefined ? null : <ThresholdMark key={mark.id} mark={mark} column={column} order={order} />;
        }
        /* Only 'horizon' remains: the guards above consumed epoch, milestone,
           and threshold, so every other kind renders the horizon mark. */
        const column = layout.horizonColumn;
        return column === undefined ? null : <HorizonMark key={mark.id} mark={mark} scope={drawing.id} column={column} order={order} />;
      })}
    </>
  );
}

function TimelineScene({ drawing }: { drawing: IllustrationDrawing }): ReactNode {
  const layout = timelineLayoutOf(drawing);
  const orders = timelineOrderOf(drawing);
  const trackStyle: ColumnsStyle = { '--illustration-columns': layout.columns.join(' ') };
  return (
    <div
      className={[styles['layout'], styles['timeline']].filter(Boolean).join(' ')}
      data-illustration-layout={drawing.layout}
    >
      <div
        className={[styles['track'], styles['timelineTrack']].filter(Boolean).join(' ')}
        style={trackStyle}
        data-illustration-track
      >
        <TimelineMarks drawing={drawing} layout={layout} orders={orders} />
        {drawing.figures.map((figure) => (
          <ArtFigure
            key={figure.id}
            figure={figure}
            part={figure.id}
            column={layout.figureColumn.get(figure.id)}
            {...(orders.has(`figure:${figure.id}`) ? { order: orders.get(`figure:${figure.id}`) } : {})}
          />
        ))}
        <span className={styles['axisRail']} data-art-axis data-art-detail="rail" aria-hidden="true" style={{ gridColumn: '1 / -1' }} />
        {layout.futureStart !== undefined ? (
          <span
            className={styles['axisFuture']}
            data-art-axis-future
            data-art-detail="future-rail"
            aria-hidden="true"
            style={{ gridColumn: `${String(layout.futureStart)} / -1` }}
          />
        ) : null}
      </div>
    </div>
  );
}

/* A trailing artifact with no outgoing link is a base rail: it anchors the
   scene under the flow instead of pretending to be another step. */
function railOf(drawing: IllustrationDrawing): IllustrationFigure | undefined {
  const last = drawing.figures.at(-1);
  if (drawing.figures.length < 2 || last?.kind !== 'artifact') return undefined;
  return drawing.links.some((link) => link.from === last.id) ? undefined : last;
}

/* Stacked bypass scenes keep the active route adjacent and set skipped
   retired figures after it as footnotes. */
function bypassStackOrders(
  figures: readonly IllustrationFigure[],
  bypasses: readonly IllustrationLink[],
  normalByFrom: ReadonlyMap<string, IllustrationLink>,
): Map<string, number> {
  const skipped = new Set<string>();
  for (const bypass of bypasses) {
    const from = figures.findIndex((figure) => figure.id === bypass.from);
    const to = figures.findIndex((figure) => figure.id === bypass.to);
    for (const figure of figures.slice(from + 1, to)) skipped.add(figure.id);
  }
  const orders = new Map<string, number>();
  let next = 0;
  const place = (figure: IllustrationFigure): void => {
    orders.set(`figure:${figure.id}`, next++);
    for (const bypass of bypasses.filter((link) => link.from === figure.id)) orders.set(`bypass:${bypass.id}`, next++);
    const link = normalByFrom.get(figure.id);
    if (link) orders.set(`link:${link.id}`, next++);
  };
  for (const figure of figures.filter((item) => !skipped.has(item.id))) place(figure);
  for (const figure of figures.filter((item) => skipped.has(item.id))) place(figure);
  return orders;
}

function Scene({ drawing }: { drawing: IllustrationDrawing }): ReactNode {
  if (drawing.layout === 'timeline') return <TimelineScene drawing={drawing} />;
  const rail = railOf(drawing);
  const flow = rail ? drawing.figures.slice(0, -1) : drawing.figures;
  const normalByFrom = new Map(
    drawing.links.filter((link) => link.kind !== 'bypass').map((link) => [link.from, link]),
  );
  const bypasses = drawing.links.filter((link) => link.kind === 'bypass');
  const columns: string[] = [];
  const figureColumn = new Map<string, number>();
  const hugsContent = drawing.layout === 'story' || drawing.layout === 'flow';
  let nextColumn = 1;
  for (const figure of flow) {
    figureColumn.set(figure.id, nextColumn);
    /* Story and flow silhouettes hug content; link lanes own spare width, so a
       weighted hero column never becomes blank inner padding. */
    columns.push(hugsContent ? 'minmax(0, max-content)' : `minmax(0, ${String(FIGURE_WEIGHT[figure.kind])}fr)`);
    nextColumn += 1;
    if (normalByFrom.has(figure.id)) {
      columns.push('var(--illustration-link-lane)');
      nextColumn += 1;
    }
  }
  const hasBypass = bypasses.length > 0;
  const stackOrders = hasBypass ? bypassStackOrders(flow, bypasses, normalByFrom) : undefined;
  const bypassAnchors = new Map<string, IllustrationLink['tone']>();
  for (const bypass of bypasses) {
    bypassAnchors.set(bypass.from, bypass.tone);
    bypassAnchors.set(bypass.to, bypass.tone);
  }
  const cells = flow.map((figure) => {
    const column = figureColumn.get(figure.id) ?? 1;
    const link = normalByFrom.get(figure.id);
    return (
      <Fragment key={figure.id}>
        <ArtFigure
          figure={figure}
          part={figure.id}
          column={column}
          stackOrder={stackOrders?.get(`figure:${figure.id}`)}
          bypassTone={bypassAnchors.get(figure.id)}
        />
        {bypasses
          .filter((bypass) => bypass.from === figure.id)
          .map((bypass) => (
            <ArtBypass
              key={bypass.id}
              link={bypass}
              startColumn={column}
              endColumn={figureColumn.get(bypass.to) ?? column}
              stackOrder={stackOrders?.get(`bypass:${bypass.id}`)}
            />
          ))}
        {link ? (
          <ArtLink
            link={link}
            scope={drawing.id}
            column={column + 1}
            stackOrder={stackOrders?.get(`link:${link.id}`)}
          />
        ) : null}
      </Fragment>
    );
  });
  const trackStyle: ColumnsStyle = { '--illustration-columns': columns.join(' ') };
  const trackClass = [styles['track'], hasBypass ? styles['hasBypass'] : null].filter(Boolean).join(' ');
  return (
    <div
      className={[styles['layout'], styles[drawing.layout]].filter(Boolean).join(' ')}
      data-illustration-layout={drawing.layout}
    >
      <div
        className={trackClass}
        style={trackStyle}
        data-illustration-track
        {...(hasBypass ? { 'data-illustration-bypass': '' } : {})}
      >
        {cells}
        {rail ? (
          <div className={styles['rail']} data-illustration-rail>
            <ArtFigure figure={rail} part={rail.id} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Illustration({ drawing, className, framed = true }: IllustrationProps) {
  return (
    <ArtScene
      className={[styles['scene'], className].filter(Boolean).join(' ')}
      label={drawing.alt}
      caption={drawing.caption}
      flush
      framed={framed}
    >
      <div className={styles['stage']} data-illustration-stage>
        <Scene drawing={drawing} />
      </div>
    </ArtScene>
  );
}
