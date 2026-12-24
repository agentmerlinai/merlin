/* Code block presentation is one styling token, never layout. Abstract scales
   the same tokenized lines down to a decorative motif, like Diagram. */
export const CODE = Object.freeze({
  presentation: Object.freeze({
    abstract: Object.freeze({ scale: 0.5 }),
  }),
} satisfies {
  presentation: { abstract: { scale: number } };
});

export function codeVars(): Record<string, string> {
  return {
    '--code-abstract-scale': String(CODE.presentation.abstract.scale),
  };
}
