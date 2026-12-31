/* The calculator needs traffic labels, never the publication datasets. */
export const WIRE_SLICE_LABELS = {
  'cc-fi16': 'Claude Code (FI16)',
  'codex-fi16': 'Codex (FI16)',
  'pi-fi16': 'Pi (FI16)',
  'pi-local': 'Pi (local installation)',
};
export type WireSliceId = keyof typeof WIRE_SLICE_LABELS;
export const WIRE_SLICE_ORDER = Object.keys(WIRE_SLICE_LABELS) as WireSliceId[];
