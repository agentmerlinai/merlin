import * as React from 'react';
import styles from './Time.module.css';
import { formatTimeModel } from './format';
import type { TimeInput, TimeProps, TimeUnit } from './types';

export type { TimeProps, TimeUnit, TimeKind, TimeVariant, TimeUnitDisplay, TimeInput, TimeModel, GroupTimeFormat } from './types';

/* Discriminated TimeInput narrowed from flat TimeProps (exactOptionalPropertyTypes:
   spread optional fields only when present so explicit undefined never leaks in). */
function timeInputOf(
  kind: NonNullable<TimeProps['kind']>,
  seconds: number | undefined,
  iso: string | undefined,
  unit: TimeUnit | undefined,
  digits: number | undefined,
): TimeInput {
  if (kind === 'instant') {
    if (typeof iso !== 'string') throw new Error('Time: iso is required when kind is "instant"');
    if (unit !== undefined || digits !== undefined) {
      throw new Error('Time: unit and digits are not accepted when kind is "instant"');
    }
    return { kind: 'instant', iso };
  }
  if (typeof seconds !== 'number') throw new Error(`Time: seconds is required when kind is "${kind}"`);
  return {
    kind,
    seconds,
    ...(unit !== undefined ? { unit } : {}),
    ...(digits !== undefined ? { digits } : {}),
  };
}

/* Only value export: provider-ts discover treats extra value exports as parts.
   Visible text equals formatTimeText byte-for-byte; no aria-label or hidden copy
   overrides the natural <time> reading. */
export function Time({
  kind = 'duration',
  variant = 'inline',
  unitDisplay = 'symbol',
  seconds,
  iso,
  unit,
  digits,
  className,
}: TimeProps) {
  const input = timeInputOf(kind, seconds, iso, unit, digits);
  const model = formatTimeModel(input, unitDisplay);
  const rootProps = {
    className: [styles[variant], className].filter(Boolean).join(' '),
    'data-component': 'Time',
    'data-type-part': variant === 'readout' ? 'readout' : 'value',
  };
  const body = input.kind === 'instant' ? model.text : (
    <>
      {model.sign}
      {model.segments.map((seg, index) => (
        <React.Fragment key={index}>
          {index > 0 ? ' ' : null}
          <span className={styles['number']}>{seg.number}</span>
          {seg.unit !== '' ? (
            <>
              {'\u00A0'}
              <span className={styles['unit']}>{seg.unit}</span>
            </>
          ) : null}
        </React.Fragment>
      ))}
    </>
  );

  /* Deltas use <span> without datetime: WHATWG durations are unsigned. */
  if (model.tag === 'time') {
    return (
      <time {...rootProps} {...(model.datetime !== undefined ? { dateTime: model.datetime } : {})}>
        {body}
      </time>
    );
  }
  return <span {...rootProps}>{body}</span>;
}
