import { Shape } from '@merlin/ui';

/* One kind per standard notation role, in reading order: process, terminal,
   connector, decision, preparation. */
const shapes = [
  { kind: 'rect' as const, x: 34, tone: 'outline' as const },
  { kind: 'stadium' as const, x: 166, tone: 'fill' as const },
  { kind: 'ellipse' as const, x: 298, tone: 'muted' as const },
  { kind: 'diamond' as const, x: 430, tone: 'accent' as const },
  { kind: 'hexagon' as const, x: 562, tone: 'fill' as const },
];

export const shapeShowcase = {
  id: 'shape',
  title: 'Shape',
  description:
    'The closed primitives a diagram needs. A caller supplies geometry in user units; the tone names a visual family, so the drawing follows the theme. Each kind names a notation role, never a decoration. Diagram meaning lives on the Diagram role.',
  render: () => (
    <svg className="ds-board" viewBox="0 0 720 160" role="img" aria-label="Five shape kinds: process box, terminal, ellipse, decision diamond, and preparation hexagon.">
      {shapes.map((shape) => (
        <Shape
          key={shape.kind}
          kind={shape.kind}
          x={shape.x}
          y={34}
          width={112}
          height={shape.kind === 'stadium' ? 56 : 92}
          radius={12}
          tone={shape.tone}
        />
      ))}
    </svg>
  ),
};
