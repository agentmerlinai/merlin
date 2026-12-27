/* Measure caps are surface opt-ins: a component fills its slot unless the
   caller names a declared role. The catalog and this map share one role set. */
export type MeasureRole = 'reading';

const MEASURE_ATTRS: Record<MeasureRole, Record<string, string>> = {
  reading: { 'data-measure': 'reading' },
};

export function measureAttrs(measure?: MeasureRole): Record<string, string> {
  return measure === undefined ? {} : MEASURE_ATTRS[measure];
}
