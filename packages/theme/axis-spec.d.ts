/* One spec per theme axis. The schema, the generated agent contract, and the
   reference page read this registry; the runtime validators live in pack.js. */
export type AxisSpecEntry = {
  key: string;
  label: string;
  group: string;
  path: string;
  default: unknown;
  values: string;
  validator: string;
  doc: string;
  example: string;
  jsonSchema: Record<string, unknown>;
};

export const AXIS_SPEC: readonly AxisSpecEntry[];
export const AXIS_KEYS: readonly string[];
export const AXIS_BY_KEY: Readonly<Record<string, AxisSpecEntry>>;
export const AXIS_GROUPS: readonly string[];
export const ENGINE_INPUTS: Readonly<Record<string, Record<string, unknown>>>;

export function axisSpec(key: string): AxisSpecEntry;
