/* Code block presentation is one styling token, never layout. Abstract scales
   the same tokenized lines down to a decorative motif, like Diagram. */
export const CODE = Object.freeze({
  presentation: Object.freeze({
    /* 0.45, not 0.5: at 0.5 the widest motif line (18 chars) reads 79.2px on
       the fractional stack the contracts pin (tests/support/browser-launch.ts),
       0.8px from the 80px small-motif bound. 0.45 reads ~71px, a real margin. */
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
