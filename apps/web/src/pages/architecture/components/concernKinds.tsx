/* Row icons give every document table a scan axis: eight closed concerns, so
   repeats group the rows and the glyph is a reading aid, never the meaning.
   Keys are row identity — the invariant id, or the leading cell — so a
   document edit fails the build instead of shifting icons silently. */
import type { ReactNode } from 'react';
import { Icon } from '../../../components/Icon';

const CONCERN_KINDS = {
  boundary: 'icon-cube',
  security: 'icon-shield-check',
  identity: 'icon-key',
  state: 'icon-database',
  cost: 'icon-coins',
  contract: 'icon-file-text',
  lifecycle: 'icon-arrow-clockwise',
  adapter: 'icon-plug',
} as const;

type Concern = keyof typeof CONCERN_KINDS;
type KindMap = Record<string, Concern>;

const INVARIANT_KINDS: KindMap = {
  'I-1': 'boundary',
  'I-2': 'security',
  'I-3': 'identity',
  'I-4': 'adapter',
  'I-5': 'state',
  'I-6': 'lifecycle',
  'I-7': 'security',
  'I-8': 'security',
  'I-9': 'lifecycle',
  'I-10': 'cost',
  'I-11': 'cost',
  'I-12': 'cost',
  'I-13': 'state',
  'I-14': 'state',
  'I-15': 'identity',
  'I-16': 'state',
  'I-17': 'contract',
  'I-18': 'contract',
  'I-19': 'contract',
  'I-20': 'lifecycle',
  'I-21': 'lifecycle',
  'I-22': 'contract',
  'I-23': 'contract',
  'I-24': 'identity',
  'I-25': 'boundary',
  'I-27': 'contract',
  'I-28': 'boundary',
};

const CONSTRAINT_KINDS: KindMap = {
  'No host imports': 'boundary',
  'No runtime dependencies': 'boundary',
  'Portable core': 'boundary',
  'JSON-serializable public data': 'contract',
  'No secrets in data': 'security',
  'Bounded caches and in-flight maps': 'state',
  'Lazy adapter loading': 'adapter',
  'Deterministic canonicalization': 'state',
  'Stable error codes': 'contract',
  'Versioned schemas': 'contract',
  'No command execution in core': 'security',
  'No telemetry': 'security',
  'Integer money': 'cost',
  'Immutable identity': 'identity',
  'One portable schema subset': 'contract',
};

/* Rejections are the negative image of the same concerns, so they reuse the
   vocabulary instead of growing a second one. */
const REJECTED_KINDS: KindMap = {
  'Put provider logic in the host': 'boundary',
  'One package per provider': 'contract',
  'A native or WASM core': 'boundary',
  'An async-iterator public API': 'contract',
  'Node-only tooling': 'boundary',
  'A generic kind-to-adapter type map': 'adapter',
  'Provider-local adapter override maps': 'adapter',
  'Two catalog refresh paths': 'state',
  'A remote price source in v1': 'cost',
  'A shipped testing SDK': 'contract',
  'Stateful Responses via previous_response_id': 'state',
  'vLLM realtime WebSocket': 'adapter',
  'One cache for prompt, response, and snapshots': 'state',
  'Cache chat completions by default': 'state',
  'A semantic response cache': 'state',
  'Adapters owning auth, cache, or pricing': 'adapter',
  'A mutable global catalog': 'state',
  'Vendor SDKs in the core': 'boundary',
  'A legacy compatibility layer': 'lifecycle',
  'Model routing in the package': 'boundary',
  'An untyped invoke method': 'contract',
  'Skipping single-flight': 'state',
  'Warming every prompt cache': 'cost',
  'Exposing raw provider payloads': 'boundary',
};

/* The label sits in its own span so a wrapped cell keeps the glyph on the
   first line, and the stacked plate keeps icon plus identity on one line. */
function decorate(rows: ReactNode[][], kinds: KindMap, table: string): ReactNode[][] {
  const used = new Set<string>();
  const decorated = rows.map((cells) => {
    const key = String(cells[0]);
    const kind = kinds[key];
    if (!kind) throw new Error(`${table}: row "${key}" has no kind`);
    used.add(key);
    return [
      <span className="arch-rule" key="rule">
        <Icon name={CONCERN_KINDS[kind]} />
        <span>{cells[0]}</span>
      </span>,
      ...cells.slice(1),
    ];
  });
  const dead = Object.keys(kinds).filter((key) => !used.has(key));
  if (dead.length > 0) throw new Error(`${table}: no row for kind ${dead.join(', ')}`);
  return decorated;
}

export const invariantRows = (rows: ReactNode[][]) => decorate(rows, INVARIANT_KINDS, 'Invariants');
export const constraintRows = (rows: ReactNode[][]) => decorate(rows, CONSTRAINT_KINDS, 'Constraints');
export const rejectedRows = (rows: ReactNode[][]) => decorate(rows, REJECTED_KINDS, 'Rejected alternatives');
