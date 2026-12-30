import { Children, type CSSProperties, type ReactNode } from 'react';
import { DIAGRAM } from '@merlin/theme/diagram';
import type {
  DiagramDrawing,
  DiagramGeometry,
  DiagramGroup,
  DiagramNode,
} from '../../../diagram-contract.ts';
import { stackedGroups } from '../../diagram-groups.ts';
import { ArtFrame } from '../../internal/ArtFrame';
import artFrameStyles from '../../internal/ArtFrame.module.css';
import { Connector } from '../Connector/Connector';
import { Shape } from '../Shape/Shape';
import { WavyArrow } from '../WavyArrow/WavyArrow';
import { svgIdPart } from '../../internal/DiagramLine';
import { connectorTone, rectStyle, u } from '../../internal/scene';
import { SceneKey, SceneTile } from '../../internal/diagram-scene';
import styles from './Diagram.module.css';

/* Diagram is the L2 renderer for the compiler's geometry. Nodes are real HTML
   so they keep links, focus, and nested kit components; the SVG layer owns
   only the group frames and the routes. The spec is the only source of the
   topology; a page never hands this component coordinates. */
export type DiagramPresentation = 'standard' | 'abstract';

export type DiagramProps = {
  /** One drawing, one or more compiled readings. The compiler owns them; the page picks none. */
  diagram: DiagramDrawing;
  /** Instance namespace for generated SVG/structure ids. Pass a stable id when
      the same drawing mounts twice on one page, or inside an island. */
  id?: string;
  /** Abstract paints the same compiled topology as a small, flat, text-free
   * motif. It changes styling only; geometry and readings stay compiler-owned. */
  presentation?: DiagramPresentation;
  caption?: string;
  /** Optional rich body per node id. The declared box still owns the size. */
  nodeContent?: Record<string, ReactNode>;
  /** Text that sits under the drawing on the shared reading column. The footer
   * keeps the band's inline inset, so a note lands under the node it explains. */
  footer?: ReactNode;
  /** Contextual content owned by the diagram block: beside the drawing when the
   * block is wide enough, after it in flow otherwise. */
  inspector?: ReactNode;
  /** Mount point for the diagram-focus enhancer island. The drawing itself
      stays server-rendered; the enhancer wires pointer/focus dimming from
      the painted markup, so a page that mounts no enhancer ships no script. */
  focusEnhancer?: ReactNode;
  /** How inspector children pair with the drawing's group bands. `bands` pairs
   * direct children with the top-level groups in order and starts each note at
   * its band's top edge while the painted reading stacks bands vertically;
   * other readings keep flow. Band notes are static annotations tied to rows
   * and never stick; `flow` keeps the selected detail rail sticky. */
  inspectorAlign?: 'flow' | 'bands';
  className?: string;
};

/* Diagram positions a shared scene tile. The tile owns the card or contour,
   role paint, channel, and state layers; Diagram owns only the compiled box. */
function Node({ node, content, abstract }: { node: DiagramNode; content?: ReactNode; abstract: boolean }) {
  if (node.shape === 'fork' || node.shape === 'join') return null;
  return (
    <div
      className={styles['node']}
      style={rectStyle(node)}
      data-diagram-node={node.id}
      data-diagram-parent={node.parent}
      data-diagram-shape={node.shape}
      data-diagram-role={node.role}
      data-diagram-channel={node.channel}
      data-diagram-icon={node.icon}
    >
      <SceneTile model={{
        title: node.title,
        ...(node.meta === undefined ? {} : { meta: node.meta }),
        ...(node.items === undefined ? {} : { items: node.items }),
        ...(node.icon === undefined ? {} : { icon: node.icon }),
        role: node.role,
        emphasis: node.emphasis,
        channel: node.channel,
        shape: node.shape,
        width: node.width,
        height: node.height,
        ...(node.href === undefined ? {} : { href: node.href }),
        abstract,
        ...(content === undefined ? {} : { content }),
      }} />
    </div>
  );
}

/* A band is a container, never a content tile: its fill is the recessed page
   step and its stroke the neutral outline, so it can never outrank the nodes
   it holds. The dash is the only role-free channel a band owns. */
const GROUP_TONE = 'container' as const;

function GroupLabel({ group }: { group: DiagramGroup }) {
  return (
    <div className={styles['groupText']} style={rectStyle(group)} data-diagram-group={group.id} data-diagram-group-parent={group.parent}>
      {group.title ? <span className={styles['groupTitle']}>{group.title}</span> : null}
      {group.meta ? <span className={styles['groupMeta']}>{group.meta}</span> : null}
    </div>
  );
}

/* One frame paints one reading of the drawing. The generated switch sheet
   paints exactly one reading, so hidden frames are neither in the a11y tree nor
   in the tab order. */
function Frame({ geometry, reading, scope, caption, footer, nodeContent, className, abstract, embedded }: {
  geometry: DiagramGeometry;
  reading: number;
  scope: string;
  caption?: string | undefined;
  footer?: ReactNode;
  nodeContent?: Record<string, ReactNode> | undefined;
  className?: string | undefined;
  abstract: boolean;
  embedded: boolean;
}) {
  const base = `${svgIdPart(scope)}-${String(reading)}`;
  const structureId = `diagram-structure-${base}`;
  const { bounds, groups, nodes, edges, stops, text } = geometry;
  const canvasStyle = {
    '--diagram-w': String(bounds.width),
    '--diagram-h': String(bounds.height),
  } as CSSProperties;
  /* The frame's scrollport clips at its padding edge. A strong tile casts
     below the drawing's bottom bound, so the frame reserves the diagram
     gutter; the drawing's own measure and the band inset stay unchanged.
     Abstract is an embedded motif: no own surface or outline, start-aligned
     so the page grid owns its placement. */
  const frameStyle = {
    '--art-frame-pad-end': abstract ? '0px' : 'var(--diagram-shadow-gutter)',
    '--art-frame-column': 'var(--diagram-column)',
    '--art-frame-inset': 'var(--diagram-copy-inset)',
  } as CSSProperties;
  return (
    <ArtFrame
      style={frameStyle}
      component="Diagram"
      role="group"
      label={text.alt}
      describedBy={structureId}
      caption={caption ?? text.caption}
      legend={!abstract && text.legend?.length ? <SceneKey entries={text.legend} /> : undefined}
      footer={footer}
      className={className}
      align={abstract ? 'start' : 'center'}
      framed={!abstract}
      flush
      embedded={embedded}
      iconRole="chrome"
      data-diagram-reading={String(reading)}
      fit
    >
      <div className={styles['canvas']} style={canvasStyle} data-diagram={geometry.id} data-diagram-canvas>
        <div className={styles['stage']}>
        <svg
          className={styles['layer']}
          viewBox={`0 0 ${bounds.width} ${bounds.height}`}
          aria-hidden="true"
          focusable="false"
        >
          {!abstract ? groups.map((group) => (
            <g key={group.id} data-diagram-group={group.id} data-diagram-group-parent={group.parent}>
              <Shape
                kind="rect"
                x={group.x}
                y={group.y}
                width={group.width}
                height={group.height}
                radius={DIAGRAM.group.radius}
                tone={GROUP_TONE}
                dashed={group.dashed === true}
              />
            </g>
          )) : null}
          {nodes.map((node) => (
            node.spine === undefined ? null : (
              <g key={`${node.id}-spine`} data-diagram-junction={node.id}>
                <Connector points={node.spine} arrow="none" />
              </g>
            )
          ))}
          {edges.map((edge) => (
            <g key={edge.id} data-diagram-edge={edge.id} data-diagram-edge-from={edge.from} data-diagram-edge-to={edge.to}>
              {edge.channel === 'wavy' ? (
                <WavyArrow id={`${base}-edge-${svgIdPart(edge.id)}`} points={edge.points} arrow={edge.arrow} tone={connectorTone(edge.tone)} hit={!abstract} />
              ) : (
                <Connector
                  id={`${base}-edge-${svgIdPart(edge.id)}`}
                  points={edge.points}
                  arrow={edge.arrow}
                  dashed={edge.channel === 'dashed'}
                  tone={connectorTone(edge.tone)}
                  hit={!abstract}
                />
              )}
            </g>
          ))}
          {!abstract ? stops.map((stop) => (
            <g key={stop.id} data-diagram-stop={stop.of}>
              <Connector id={`${base}-stop-${svgIdPart(stop.id)}`} points={stop.points} arrow="end" tone="line" />
            </g>
          )) : null}
        </svg>
        {!abstract ? groups.map((group) => <GroupLabel key={group.id} group={group} />) : null}
        {nodes.map((node) => (
          <Node key={node.id} node={node} content={nodeContent?.[node.id]} abstract={abstract} />
        ))}
        {!abstract ? edges.map((edge) => (
          edge.label === undefined || edge.labelBox === undefined ? null : (
            <span
              key={`${edge.id}-label`}
              className={styles['edgeLabel']}
              style={{
                left: u(edge.labelBox.x),
                top: u(edge.labelBox.y),
                inlineSize: u(edge.labelBox.width),
                blockSize: u(edge.labelBox.height),
              }}
              data-diagram-edge-label={edge.id}
            >
              {edge.label}
            </span>
          )
        )) : null}
        {!abstract ? stops.map((stop) => (
          <div
            key={stop.id}
            className={styles['stop']}
            style={rectStyle(stop)}
            data-diagram-stop={stop.of}
          >
            {stop.text}
          </div>
        )) : null}
        <div className="sr-only" id={structureId} data-diagram-structure>
          <ul>
            {text.structure.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
        </div>
      </div>
    </ArtFrame>
  );
}

export function Diagram({ diagram, id: instanceId, presentation = 'standard', caption, nodeContent, footer, inspector, inspectorAlign = 'flow', focusEnhancer, className }: DiagramProps) {
  const abstract = presentation === 'abstract';
  if (abstract && nodeContent !== undefined) throw new Error('diagram: abstract presentation cannot render node content');
  if (abstract && inspector !== undefined) throw new Error('diagram: abstract presentation cannot render an inspector');
  const { readings } = diagram;
  const narrowest = readings[0];
  const id = narrowest.id;
  const multi = readings.length > 1;
  const bands = inspectorAlign === 'bands';
  const notes = inspector === undefined ? [] : Children.toArray(inspector);
  const groups = narrowest.groups;
  if (bands) {
    if (inspector === undefined) throw new Error(`diagram ${id}: bands alignment requires an inspector`);
    if (notes.length !== groups.length) {
      throw new Error(`diagram ${id}: bands alignment needs ${String(groups.length)} inspector notes; got ${String(notes.length)}`);
    }
    if (!readings.some((geometry) => stackedGroups(geometry) !== null)) {
      throw new Error(`diagram ${id}: bands alignment needs a reading with stacked groups`);
    }
  }
  const alignedInspector = bands
    ? notes.map((note, index) => {
        const group = groups[index];
        if (group === undefined) throw new Error(`diagram ${id}: missing inspector band ${String(index + 1)}`);
        return (
          <div
            key={group.id}
            className={styles['note']}
            data-diagram-inspector-note
            data-diagram-group={group.id}
          >
            {note}
          </div>
        );
      })
    : inspector;
  /* The fallback measure comes from the narrowest reading, which is the whole
     drawing when only one reading exists. The generated switch sheet overrides
     the shared column for each painted landscape reading. */
  const figureStyle = { '--diagram-w': String(narrowest.bounds.width) } as CSSProperties;
  const footerNode = footer === undefined ? undefined : <div data-diagram-band>{footer}</div>;
  const sharedFrame = inspector !== undefined;
  const bodyClass = [styles['body'], sharedFrame ? artFrameStyles['frame'] : null].filter(Boolean).join(' ');
  return (
    <div
      className={styles['figure']}
      style={figureStyle}
      data-diagram-figure={id}
      data-diagram-presentation={abstract ? 'abstract' : 'standard'}
      data-diagram-multi={multi ? 'true' : undefined}
      data-has-inspector={sharedFrame ? 'true' : undefined}
      data-inspector-align={bands ? 'bands' : undefined}
    >
      <div className={bodyClass} data-diagram-body>
        <div className={styles['slot']} data-diagram-slot>
          {readings.map((geometry, index) => (
            <Frame
              key={`${id}-${index}`}
              geometry={geometry}
              reading={index}
              scope={instanceId ?? id}
              caption={caption}
              footer={footerNode}
              nodeContent={nodeContent}
              className={className}
              abstract={abstract}
              embedded={sharedFrame}
            />
          ))}
        </div>
        {inspector === undefined ? null : (
          <div className={styles['rail']} data-diagram-rail>
            <div className={styles['inspector']} data-diagram-inspector>{alignedInspector}</div>
          </div>
        )}
      </div>
      {focusEnhancer}
    </div>
  );
}
