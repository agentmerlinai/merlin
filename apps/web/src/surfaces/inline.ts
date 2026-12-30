import type { SurfaceComponentProps, TimeSpec } from '@merlin/surface/catalog';
import type { TimeUnit } from '../../../../packages/ui/src/components/Time/types.ts';

/* Pure formatter module only: .surface.ts loaders and static guards forbid
   importing the @merlin/ui barrel (it pulls component CSS modules). */
export { formatTimeModel, formatTimeText } from '../../../../packages/ui/src/components/Time/format.ts';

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

/* One inline-math run: compact TeX as data. The compiler converts it at
   generate time; prose authors never hand-write markup or backtick math. */
export const mathRun = (tex: string) => ({ math: tex });

export type TimeRunOpts = { unit?: TimeUnit; digits?: number };

type SpanTimeSpec = Extract<TimeSpec, { kind: 'duration' | 'delta' }>;

/* Optional keys spread conditionally: exactOptionalPropertyTypes rejects unit: undefined. */
const spanSpec = (kind: 'duration' | 'delta', seconds: number, opts?: TimeRunOpts): SpanTimeSpec => ({
  kind,
  seconds,
  ...(opts?.unit !== undefined ? { unit: opts.unit } : {}),
  ...(opts?.digits !== undefined ? { digits: opts.digits } : {}),
});

export const timeRun = (seconds: number, opts?: TimeRunOpts) => ({ time: spanSpec('duration', seconds, opts) });

export const deltaRun = (seconds: number, opts?: TimeRunOpts) => ({ time: spanSpec('delta', seconds, opts) });

export const dateRun = (iso: string) => ({ time: { kind: 'instant' as const, iso } });

/* Interleaved time runs separated by ', '. Without opts.unit each value picks
   its own magnitude unit (a 15 s -> 30 min threshold list never rounds 15 s
   into 0.3 min); pass opts.unit to pin one shared comparison unit. */
export const timeSeriesRuns = (secondsList: readonly number[], opts?: TimeRunOpts): Runs => {
  if (secondsList.length === 0) throw new Error('timeSeriesRuns requires a non-empty list');
  return secondsList.flatMap((seconds, index) => (index === 0 ? [timeRun(seconds, opts)] : [', ', timeRun(seconds, opts)]));
};
