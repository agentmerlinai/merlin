export type MathProps = {
  /** Converter output (KaTeX HTML + hidden MathML), produced at generate time
      by the surface compiler. Never author-supplied HTML: the only path from
      a surface to this prop is the compiled artifact keyed by TeX source. */
  markup: string;
  /** Display equations centre on their own line; inline math flows in prose.
      The converter bakes the choice into the markup; this states it for layout. */
  display?: boolean;
  /** Eyebrow naming the equation block, read from the surface's label. */
  label?: string;
  className?: string;
};
