import type { SurfaceComponentProps } from '@merlin/surface/catalog';

type ProseBlock = SurfaceComponentProps['Prose']['blocks'][number];
export type Runs = Extract<ProseBlock, { kind: 'p' }>['runs'];

/* Inline code is the one mark the authored copy uses. The surface keeps the
   text whole and this helper turns backtick spans into the catalog's code run,
   so a constraint has one source. */
export const inlineRuns = (text: string): Runs =>
  text
    .split('`')
    .map((part, index) => (index % 2 === 1 ? { code: part } : part))
    .filter((part) => part !== '');

export const paragraph = (text: string): ProseBlock => ({ kind: 'p', runs: inlineRuns(text) });

export const linkRun = (href: string, text: string) => ({ link: { href, text } });
