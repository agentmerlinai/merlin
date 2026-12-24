/* Code block presentation is one styling token, never layout. Abstract scales
   the same tokenized lines down to a decorative motif, like Diagram. */
export const CODE = Object.freeze({
  presentation: Object.freeze({
    /* 0.45, not 0.5: at 0.5 the widest permitted motif line (18 chars) paints
       81px under Linux hinting, past the 80px small-motif bound, while macOS
       fractional advances read 79px. 0.45 keeps the worst case inside the
       bound on both text stacks. */
    abstract: Object.freeze({ scale: 0.45 }),
  }),
} satisfies {
  presentation: { abstract: { scale: number } };
});

export function codeVars(): Record<string, string> {
  return {
    '--code-abstract-scale': String(CODE.presentation.abstract.scale),
  };
}
