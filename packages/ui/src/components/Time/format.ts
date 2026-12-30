import type {
  GroupTimeFormat,
  TimeInput,
  TimeModel,
  TimeSegment,
  TimeUnit,
  TimeUnitDisplay,
} from './types';

/* Pure ES2022 UTC/time string math only (no Intl.DurationFormat, no Temporal).
   Space between number and unit is U+00A0 (present in all bundled WOFF2s);
   U+202F is absent from bundled fonts and must never be emitted. */

const NBSP = '\u00A0';
const EPSILON = 1e-6;
const UNITS: readonly TimeUnit[] = ['ms', 's', 'min', 'h'];
const TO_UNIT_FACTOR: Record<TimeUnit, number> = { ms: 1000, s: 1, min: 1 / 60, h: 1 / 3600 };
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isTimeUnit(value: unknown): value is TimeUnit {
  return typeof value === 'string' && (UNITS as readonly string[]).includes(value);
}

function validateDigits(digits: number | undefined): void {
  if (digits !== undefined && (!Number.isInteger(digits) || digits < 0 || digits > 2)) {
    throw new Error(`Time digits must be an integer 0, 1, or 2; got ${String(digits)}`);
  }
}

function nearInteger(value: number): boolean {
  return Math.abs(value - Math.round(value)) < EPSILON;
}

/* Integer math on scaled value avoids binary float tails and keeps '.0'. */
function formatFixed(value: number, digits: number): string {
  const factor = 10 ** digits;
  const scaled = Math.round(value * factor + 1e-9);
  const whole = Math.floor(scaled / factor);
  if (digits === 0) return String(whole);
  const fraction = String(scaled % factor).padStart(digits, '0');
  return `${whole}.${fraction}`;
}

function toUnit(seconds: number, unit: TimeUnit): number {
  return seconds * TO_UNIT_FACTOR[unit];
}

function unitWord(unit: TimeUnit, singular: boolean): string {
  const word = unit === 'ms' ? 'millisecond' : unit === 's' ? 'second' : unit === 'min' ? 'minute' : 'hour';
  return singular ? word : `${word}s`;
}

type SpanPart = { number: string; unit: TimeUnit };

function autoSegments(seconds: number): SpanPart[] {
  if (seconds === 0) return [{ number: '0', unit: 's' }];
  if (seconds < 1) {
    const ms = seconds * 1000;
    const digits = nearInteger(ms) ? 0 : 1;
    /* Rounded display must never reach the next unit's ceiling (e.g. 1000.0 ms). */
    if (Number(formatFixed(ms, digits)) >= 1000) return [{ number: '1', unit: 's' }];
    return [{ number: formatFixed(ms, digits), unit: 'ms' }];
  }
  if (seconds < 60) {
    const digits = nearInteger(seconds) ? 0 : 1;
    if (Number(formatFixed(seconds, digits)) >= 60) return [{ number: '1', unit: 'min' }];
    return [{ number: formatFixed(seconds, digits), unit: 's' }];
  }
  if (seconds < 3600) return autoMinutes(seconds);
  return autoHours(seconds);
}

function autoMinutes(seconds: number): SpanPart[] {
  const roundedMinutes = Math.round(seconds / 60);
  if (Math.abs(seconds - roundedMinutes * 60) < EPSILON) {
    if (roundedMinutes >= 60) return [{ number: String(roundedMinutes / 60), unit: 'h' }];
    return [{ number: String(roundedMinutes), unit: 'min' }];
  }
  const m0 = Math.floor(seconds / 60);
  const sRounded = Math.round(seconds - m0 * 60);
  const m = m0 + (sRounded === 60 ? 1 : 0);
  const s = sRounded % 60;
  if (m === 60) return [{ number: '1', unit: 'h' }];
  if (s === 0) return [{ number: String(m), unit: 'min' }];
  return [
    { number: String(m), unit: 'min' },
    { number: String(s), unit: 's' },
  ];
}

function autoHours(seconds: number): SpanPart[] {
  const roundedHours = Math.round(seconds / 3600);
  if (Math.abs(seconds - roundedHours * 3600) < EPSILON) {
    return [{ number: String(roundedHours), unit: 'h' }];
  }
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (m === 0) return [{ number: String(h), unit: 'h' }];
  return [
    { number: String(h), unit: 'h' },
    { number: String(m), unit: 'min' },
  ];
}

function durationIso(seconds: number): string {
  const totalMs = Math.round(seconds * 1000) || 0;
  const totalSeconds = Math.floor(totalMs / 1000);
  const ms = totalMs % 1000;
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const fraction = ms === 0 ? '' : `.${String(ms).padStart(3, '0').replace(/0+$/, '')}`;
  const secondsPart = s > 0 || fraction !== '' || (h === 0 && m === 0) ? `${s}${fraction}S` : '';
  return `PT${h > 0 ? `${h}H` : ''}${m > 0 ? `${m}M` : ''}${secondsPart}`;
}

function validateSpan(input: Extract<TimeInput, { kind: 'duration' | 'delta' }>, unitDisplay: TimeUnitDisplay): void {
  if (typeof input.seconds !== 'number' || !Number.isFinite(input.seconds)) {
    throw new Error(`Time seconds must be finite; got ${String(input.seconds)}`);
  }
  if (input.kind === 'duration' && input.seconds < 0) {
    throw new Error(`Duration seconds must be nonnegative; got ${input.seconds}`);
  }
  validateDigits(input.digits);
  if (input.unit !== undefined && !isTimeUnit(input.unit)) {
    throw new Error(`Invalid time unit: ${String(input.unit)}`);
  }
  if (unitDisplay === 'none' && input.unit === undefined) {
    throw new Error("unitDisplay 'none' requires a pinned unit on duration/delta");
  }
}

function spanParts(input: Extract<TimeInput, { kind: 'duration' | 'delta' }>): SpanPart[] {
  const absSeconds = Math.abs(input.seconds);
  if (input.unit === undefined) return autoSegments(absSeconds);
  const digitsDefault = input.unit === 'min' || input.unit === 'h' ? 1 : 0;
  return [{
    number: formatFixed(toUnit(absSeconds, input.unit), input.digits ?? digitsDefault),
    unit: input.unit,
  }];
}

function spanSign(input: Extract<TimeInput, { kind: 'duration' | 'delta' }>): TimeModel['sign'] {
  if (input.kind !== 'delta' || input.seconds === 0) return '';
  return input.seconds < 0 ? '−' : '+';
}

function spanAria(parts: SpanPart[], sign: TimeModel['sign']): string {
  const prefix = sign === '+' ? 'plus ' : sign === '−' ? 'minus ' : '';
  const words = parts.map((s) => {
    const spoken = Number(s.number);
    return `${spoken} ${unitWord(s.unit, spoken === 1)}`;
  });
  return `${prefix}${words.join(' ')}`;
}

function formatSpan(
  input: Extract<TimeInput, { kind: 'duration' | 'delta' }>,
  unitDisplay: TimeUnitDisplay,
): TimeModel {
  validateSpan(input, unitDisplay);
  const absSeconds = Math.abs(input.seconds);
  const parts = spanParts(input);
  const sign = spanSign(input);
  const segments: TimeSegment[] = parts.map((s) =>
    unitDisplay === 'none' ? { number: s.number, unit: '' } : s,
  );
  const text = `${sign}${parts
    .map((s) => (unitDisplay === 'none' ? s.number : `${s.number}${NBSP}${s.unit}`))
    .join(' ')}`;

  return {
    tag: input.kind === 'duration' ? 'time' : 'span',
    ...(input.kind === 'duration' ? { datetime: durationIso(absSeconds) } : {}),
    text,
    aria: spanAria(parts, sign),
    sign,
    segments,
  };
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function validDateParts(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const maxDay = month === 2 && isLeapYear(year) ? 29 : (MONTH_DAYS[month - 1] ?? 0);
  return day <= maxDay;
}

function formatInstant(iso: string): TimeModel {
  if (typeof iso !== 'string') throw new Error('Instant iso must be a string');
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    if (!validDateParts(year, month, day)) {
      throw new Error(`Invalid calendar date: ${iso}`);
    }
    const shortMonth = MONTH_SHORT[month - 1] ?? '';
    const fullMonth = MONTH_FULL[month - 1] ?? '';
    const text = `${day} ${shortMonth} ${year}`;
    return {
      tag: 'time',
      datetime: iso,
      text,
      aria: `${day} ${fullMonth} ${year}`,
      sign: '',
      segments: [],
      dateText: text,
    };
  }
  return formatDateTime(iso);
}

function formatDateTime(iso: string): TimeModel {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/.exec(iso);
  if (!match) throw new Error(`Invalid instant ISO date-time: ${iso}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');
  const offset = match[8] ?? '';
  const offsetHours = offset === 'Z' ? 0 : Number(offset.slice(1, 3));
  const offsetMinutes = offset === 'Z' ? 0 : Number(offset.slice(4, 6));
  if (!validDateParts(year, month, day) || hour > 23 || minute > 59 || second > 59 || offsetHours > 23 || offsetMinutes > 59) {
    throw new Error(`Invalid calendar or time components: ${iso}`);
  }
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`Unparseable instant ISO: ${iso}`);
  const date = new Date(ms);
  const utcYear = String(date.getUTCFullYear()).padStart(4, '0');
  const utcMonth = date.getUTCMonth();
  const utcDay = date.getUTCDate();
  const hhmm = `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
  const text = `${utcDay} ${MONTH_SHORT[utcMonth] ?? ''} ${utcYear}, ${hhmm} UTC`;
  return {
    tag: 'time',
    datetime: iso,
    text,
    aria: `${utcDay} ${MONTH_FULL[utcMonth] ?? ''} ${utcYear}, ${hhmm} UTC`,
    sign: '',
    segments: [],
    dateText: text,
  };
}

export function formatTimeModel(input: TimeInput, unitDisplay: TimeUnitDisplay = 'symbol'): TimeModel {
  const display: string = unitDisplay;
  if (display !== 'symbol' && display !== 'none') {
    throw new Error(`Invalid unitDisplay: ${display}`);
  }
  const raw: unknown = input;
  if (!raw || typeof raw !== 'object') throw new Error('Time input must be an object');
  switch (input.kind) {
    case 'duration':
    case 'delta':
      return formatSpan(input, unitDisplay);
    case 'instant':
      return formatInstant(input.iso);
    default:
      throw new Error(`Invalid time kind: ${String((input as { kind?: unknown }).kind)}`);
  }
}

export function formatTimeText(input: TimeInput, unitDisplay?: TimeUnitDisplay): string {
  return formatTimeModel(input, unitDisplay).text;
}

/* Shared column unit from max magnitude: <1s -> ms, <60s -> s, <3600s -> min,
   else h. Digits are 0 when every value converts to a whole number in that unit
   (within 1e-6), else 1. Throws on empty list or non-finite/negative values. */
export function resolveGroupTimeFormat(secondsList: readonly number[]): GroupTimeFormat {
  if (secondsList.length === 0) throw new Error('resolveGroupTimeFormat requires a non-empty list');
  for (const value of secondsList) {
    if (!Number.isFinite(value) || value < 0) {
      throw new Error(`resolveGroupTimeFormat requires finite nonnegative values; got ${String(value)}`);
    }
  }
  const max = Math.max(...secondsList);
  const unit: TimeUnit = max < 1 ? 'ms' : max < 60 ? 's' : max < 3600 ? 'min' : 'h';
  const allWhole = secondsList.every((value) => nearInteger(toUnit(value, unit)));
  return { unit, digits: allWhole ? 0 : 1 };
}
