export type TimeUnit = 'ms' | 's' | 'min' | 'h';
export type TimeKind = 'duration' | 'delta' | 'instant';
export type TimeVariant = 'inline' | 'readout';
export type TimeUnitDisplay = 'symbol' | 'none';

/* Flat object literal on purpose: provider-ts flattens local aliases and
   intersections, never unions, into manifest props. Destructured defaults in
   Time() must be literals (props.ts defaultsOf). */
export type TimeProps = {
  /** Meaning of the value: a nonnegative span, a signed difference, or a calendar point. */
  kind?: TimeKind;
  /** Seconds for kind 'duration' (>= 0) or 'delta' (signed). */
  seconds?: number;
  /** ISO date (YYYY-MM-DD) or date-time with Z/offset for kind 'instant'. */
  iso?: string;
  /** Pinned unit. Omit for automatic unit selection by magnitude. */
  unit?: TimeUnit;
  /** Fractional digits 0-2 for a pinned unit (default 0 for ms/s, 1 for min/h). */
  digits?: number;
  /** 'inline' inherits surrounding text; 'readout' paints the time style. */
  variant?: TimeVariant;
  /** 'symbol' prints units after numbers; 'none' leaves units to a header. */
  unitDisplay?: TimeUnitDisplay;
  className?: string;
};

/* Discriminated input for the pure formatter. Callers with flat TimeProps must
   narrow by kind and supply only the fields that kind accepts. */
export type TimeInput =
  | { kind: 'duration'; seconds: number; unit?: TimeUnit; digits?: number }
  | { kind: 'delta'; seconds: number; unit?: TimeUnit; digits?: number }
  | { kind: 'instant'; iso: string };

export type TimeSegment = {
  /** Formatted numeric part, no sign and no unit (may contain '.' or ','). */
  number: string;
  /** Unit symbol ('ms' | 's' | 'min' | 'h') or '' when unitDisplay is 'none'. */
  unit: TimeUnit | '';
};

export type TimeModel = {
  /** 'time' for duration/instant, 'span' for signed delta (HTML forbids negative durations). */
  tag: 'time' | 'span';
  /** ISO duration (PT..., max 3 fractional digits, unsigned) for duration; iso for instant; omitted for delta. */
  datetime?: string;
  /** Exact visible string. Must equal the component's textContent byte-for-byte. */
  text: string;
  /** Full-word screen-reader string (units spelled out and pluralized, 'plus' for '+', full month names). */
  aria: string;
  /** '' or '+' or '−' (U+2212, never ASCII hyphen). Non-delta is ''. */
  sign: '' | '+' | '−';
  /** Duration/delta parts in render order; empty for instant. */
  segments: TimeSegment[];
  /** Visible text for instant (same as text), undefined otherwise. */
  dateText?: string;
};

export type GroupTimeFormat = {
  unit: TimeUnit;
  digits: number;
};
