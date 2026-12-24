import type { CodeRole } from '@merlin/theme/fonts';

export type CodeTokenData = {
  content: string;
  role?: CodeRole;
};

export type CodeDocument = readonly (readonly CodeTokenData[])[];

export type CodePresentation = 'standard' | 'abstract';

export type CodeBlockProps = {
  source: string;
  language: string;
  title?: string;
  tokens?: CodeDocument;
  /** Abstract paints the same tokenized lines as a monochrome miniature with
   * an editor-rule frame. It changes styling only and rejects wrap. */
  presentation?: CodePresentation;
  lineNumbers?: boolean;
  wrap?: boolean;
  /** `well` (default) paints its own surface; `none` shares a host surface such as a Disclosure body. */
  surface?: 'well' | 'none';
  className?: string;
};
