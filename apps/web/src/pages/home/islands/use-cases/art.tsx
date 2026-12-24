/* Decorative use-case motifs. They compose shared Shape and Connector
   primitives inside the home backdrop; no page-owned path recipes. */

import { Connector, Shape } from '@merlin/ui';

export type UseCaseKind = 'docs' | 'deck' | 'prototype';

const ATTRS = { 'aria-hidden': true, focusable: 'false' } as const;

function DocsArt() {
  return (
    <svg viewBox="0 0 320 240" {...ATTRS}>
      <Shape kind="rect" x={92} y={48} width={146} height={104} radius={12} tone="outline" />
      <Shape kind="rect" x={112} y={64} width={136} height={106} radius={12} tone="fill" />
      <Connector points={[[126, 90], [126, 146]]} arrow="none" />
      <Connector points={[[144, 94], [214, 94]]} arrow="none" />
      <Connector points={[[144, 110], [202, 110]]} arrow="none" />
      <Connector points={[[144, 126], [190, 126]]} arrow="none" />
      <Shape kind="rect" x={206} y={42} width={22} height={44} radius={3} tone="accent" />
      <Shape kind="ellipse" x={126} y={98} width={8} height={8} tone="primary" />
    </svg>
  );
}

function DeckArtBackdrop() {
  return (
    <svg viewBox="0 0 320 240" {...ATTRS}>
      <Shape kind="rect" x={112} y={42} width={136} height={90} radius={12} tone="outline" />
      <Shape kind="rect" x={128} y={64} width={144} height={94} radius={12} tone="fill" />
      <Shape kind="diamond" x={164} y={96} width={32} height={32} tone="accent" />
      <Connector points={[[160, 138], [224, 138]]} arrow="none" />
      <Shape kind="rect" x={46} y={84} width={10} height={38} radius={2} tone="accent" />
      <Shape kind="rect" x={62} y={64} width={10} height={58} radius={2} tone="accent" />
      <Shape kind="rect" x={78} y={46} width={10} height={76} radius={2} tone="accent" />
      <Connector points={[[36, 136], [92, 136]]} arrow="none" />
    </svg>
  );
}

function PrototypeArtBackdrop() {
  return (
    <svg viewBox="0 0 320 240" {...ATTRS}>
      <Shape kind="rect" x={96} y={40} width={124} height={88} radius={12} tone="fill" />
      <Connector points={[[118, 68], [198, 68]]} arrow="none" />
      <Connector points={[[118, 88], [174, 88]]} arrow="none" />
      <Connector points={[[118, 106], [150, 106]]} arrow="none" />
      <Shape kind="rect" x={164} y={104} width={116} height={82} radius={12} tone="outline" />
      <Connector id="home-prototype-art-accent" points={[[52, 120], [112, 142]]} arrow="end" tone="accent" />
    </svg>
  );
}

export function UseCaseBackdrop({ kind }: { kind: UseCaseKind }) {
  return (
    <div className={`home-backdrop home-backdrop--${kind}`} data-art-backdrop aria-hidden="true">
      {kind === 'docs' ? <DocsArt /> : null}
      {kind === 'deck' ? <DeckArtBackdrop /> : null}
      {kind === 'prototype' ? <PrototypeArtBackdrop /> : null}
    </div>
  );
}
