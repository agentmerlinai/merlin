/* Shared drawing primitives. Every figure layer reads one geometry unit,
   one coordinate helper, and one edge tone map; diagram tiles and keys live
   with Diagram, never here. */

import type { CSSProperties } from 'react';
import type { DiagramEdgeTone } from '../../diagram-contract.ts';

export const u = (value: number): string => `calc(${value} * var(--graphics-unit))`;

export const rectStyle = (rect: { x: number; y: number; width: number; height: number }): CSSProperties => ({
  left: u(rect.x),
  top: u(rect.y),
  inlineSize: u(rect.width),
  blockSize: u(rect.height),
});

export const connectorTone = (tone: DiagramEdgeTone): 'line' | 'muted' | 'accent' | 'primary' =>
  (tone === 'neutral' ? 'line' : tone);
