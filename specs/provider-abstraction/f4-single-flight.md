# F4 Single-flight

**Needs:** [F3](f3-cache-pipeline.md)

## Goal

Deduplicate concurrent identical cacheable calls and let any caller leave.

## Contract added

- `src/cache/singleflight.ts`: `createInFlightMap({ maxInFlight })` with `join(identity, start)` and `size`.
- Kernel wiring: join after a cache miss and before the adapter call.
- `overloaded` mapping when the map is full.

## Rules

- Join only after a cacheable scoped read misses. Chat and `refresh` never join.
- Joiners must match the persistent key, resolved timeout, retry configuration, write eligibility, and effective TTL when writable. These checks do not change the persistent key; incompatible calls start separate flights.
- The first caller starts the shared execution. Each waiter keeps its own request ID and cancellation. A waiter abort detaches only that waiter. The last detach cancels execution, backoff, and any pending commit through the shared signal.
- The shared execution owns validation, cost calculation, and at most one permitted commit. Starter cancellation does not prevent a write while a waiter remains.
- At successful settlement, assign the original cost once to the earliest live waiter. Other successful waiters get `total: 0` with provenance `joined` and no saved amount. Keep the shared usage for audit; store the original cost, not a waiter's zero view.
- Each successful waiter gets an independent frozen result. The starter reports `miss`; later waiters report `joined`.
- A map size above `maxInFlight` yields `overloaded`. The caller may retry.
- The map drops an entry on settle, on total detach, or on dispose.

## Tests

**Proof:** unit

Ten compatible reranks run once, commit once, and allocate the cost once. Abort the starter: its one `request.end` reports `aborted`, no usage, unknown cost; the earliest live joiner gets the original cost and the result is cached. Detach one joiner and leave the rest; detach all before commit and verify cancellation and no record. Differing timeout, retries, write capability, or TTL do not join and do not change the key. Refresh and chat never join. Overflow yields `overloaded`. Request IDs differ. Frozen results are independent.

## Out of scope

Prompt-cache warming. G2 adds it.
