# Routing Guide

Design contract for consumer-facing routing policy: catalog, policy nodes,
telemetry snapshot, decision record, agent lifecycle tools. This document is a
design. It authorizes no implementation. Two decisions are deferred with no
default implied: the expression engine, and classifier hosting. The schemas
below must survive either decision unchanged.

Routing is stateless. Routing holds no state past one decision. Merlin owns
telemetry outside routing. A policy reads a bounded snapshot. A policy never
queries a store at decision time. A finished request updates aggregates through
a reducer. Export is asynchronous and off the decision path.

## Current state, verified 2027-01-01

Code anchors, exact:

- `apps/web/src/data/routing-policy.ts:12` — `RoutingPolicy`, version 1:
  `primary`, optional `split`, `fallbacks`, `on`, `timeout_seconds`,
  `max_frozen_wait_seconds`, `task_boundary_only`.
- `apps/web/src/data/routing-policy.ts:163` — `validateRoutingPolicy`.
- `apps/web/src/data/routing-policy.ts:263` — `resolveRoute`. Pure function.
  No clock. No randomness.
- `apps/web/src/data/batch-catalog-shared.ts:1` — `Route` tier enum.
  `:4` `CacheWrite`. `:14` `Tier`. `:36` `ProviderProfile`.
  `apps/web/src/data/batch-catalog.ts:13` — `PROVIDER_PROFILES`.
- `apps/web/src/pages/runtime-routing/policy-model.ts` — scenario and billing
  model for the routing page. It is not a policy schema. Do not conflate the
  two. The naming collision is a known risk.

Defects the design must close. Each defect names the line that proves it:

| Defect | Proof |
|---|---|
| `timeout_seconds` is validated, never consumed by any decision | `routing-policy.ts:18`, `:158`; no use in `resolveRoute:263` |
| Validator casts input. Unknown fields pass silently | `routing-policy.ts:167` |
| Duplicate values pass. Example: duplicate trigger in `on` | `routing-policy.ts:140` `onIssues` |
| YAML serializer exists. No parser exists | `routing-policy.ts:79` `serializePolicy` |
| Reasons are free strings, built by concatenation | `routing-policy.ts:174` `eligibilityReason`, `:229` `resolvePrimary` |
| Ineligible primary throws. Fallbacks are not tried | `routing-policy.ts:229` |
| Trigger not in `on` silently uses declared route, with only a string note | `routing-policy.ts:263` `resolveRoute` |

## Principles

1. Catalog first. A policy references catalog identifiers only. An unknown
   identifier is a load-time rejection. No resolution fallback exists.
2. Snapshot only. The decision path reads one immutable snapshot. No query,
   no store lookup, no clock read inside the resolver.
3. Stale data degrades trust, explicitly. Stale, missing, cold, or overflowed
   telemetry follows the behaviour declared on the condition. It never blocks.
   It never guesses. It never queries.
4. Typed nodes only. No free expressions. No string predicates. Free text is
   permitted in exactly one field: policy `rationale`. The machine never
   evaluates it.
5. Reasons are codes. The decision record carries a closed reason-code enum.
   Free strings in reasons are forbidden.
6. Authoring is not authorization. An agent proposes, validates, simulates,
   and shadows a policy. Promotion is a separate, authorized act. The author
   agent cannot promote its own draft.
7. Cardinality is allowlisted. Telemetry dimensions are `profile`, `tier`,
   and trigger class. Request identifiers, user identifiers, and prompt
   content are never dimensions.

## Catalog schema

The catalog is a versioned, machine-readable projection. It is generated from
the single sources of truth. It restates no value.

- Profile, tier, and cache-write identifiers derive from
  `batch-catalog-shared.ts:36` `ProviderProfile`, `:14` `Tier`, `:4`
  `CacheWrite`, and `:1` `Route`. Prices stay in the batch catalog. The
  catalog carries identifiers and capability facts only.
- Trigger identifiers derive from the closed set at
  `routing-policy.ts:8`: `rate_limit`, `provider_5xx`, `timeout`.
- Feature identifiers are declared by the catalog before any policy may use
  one. An undeclared feature is an unknown identifier. See principle 1.

```ts
type Catalog = {
  version: string;            // exact pin. A policy names one version.
  profiles: readonly {
    id: string;               // ProviderProfile.id
    provider: string;
    model: string;
    modelId: string;
  }[];
  tiers: readonly Route[];    // per-profile availability is a profile fact
  triggers: readonly { id: string; description: string }[];
  features: readonly TelemetryFeature[];
};

type TelemetryFeature = {
  id: string;                 // catalog-declared. Example ids below only.
  unit: string;               // e.g. "seconds", "usd_per_1k_tokens", "ratio"
  valueType: 'number' | 'string' | 'boolean';  // string restricts to enumValues
  enumValues?: readonly string[];
  bounds: { min: number; max: number };        // number features only
  windowsSeconds: readonly number[];           // declared aggregation windows
  maxAgeSeconds: number;      // freshness ceiling. Guard may only tighten it.
  minSamples: number;         // cold-start floor. Guard may only raise it.
  dimensions: readonly ('profile' | 'tier' | 'trigger')[];  // allowlist
  freshnessTier: 'stream' | 'micro_batch' | 'daily';
};
```

Candidate feature ids, **non-normative**. The catalog content is the
authority. A feature exists only when the catalog declares it:

`provider_error_rate`, `provider_p95_latency_seconds`,
`provider_rate_limit_rate`, `circuit_state`, `queue_wait_seconds`,
`est_cost_per_1k_tokens`.

Catalog invariants, checked at catalog load:

- Identifiers are unique within each collection.
- `bounds.min < bounds.max`. `maxAgeSeconds > 0`. `minSamples >= 1`.
- Every guard-referenced window is a member of `windowsSeconds`.
- `dimensions` is a subset of the allowlist in principle 7.

## Policy node schema

Version 2 replaces version 1. No compatibility layer exists. A version 1
document is rejected with a `version` issue. Field mapping from version 1:
`primary` and `split` move under `selection`. `fallbacks` gains a per-entry
`on`. `max_frozen_wait_seconds` moves under `budgets`. `task_boundary_only`
becomes a guard node. `timeout_seconds` moves under `budgets` and gains the
consumer named below.

```ts
type RoutingPolicyV2 = {
  version: 2;
  catalog: string;            // exact catalog version pin. Mismatch rejects.
  guards: readonly GuardNode[];      // policy-level. Conjunction only.
  selection: {
    mode: 'primary' | 'weighted_split';
    primary: PolicyTarget;
    split?: readonly (PolicyTarget & { weight: number })[];
  };
  fallbacks: readonly {
    on: readonly FallbackTrigger[];
    target: PolicyTarget;
    guards?: readonly GuardNode[];   // extra gates for this fallback only
  }[];
  budgets: {
    timeoutSeconds: number;          // attempt deadline. See below.
    maxFrozenWaitSeconds: number;
    taskBoundaryOnly: boolean;       // shorthand sugar for the guard node
  };
  rationale: string;          // the only free-text field. Never evaluated.
};

type PolicyTarget = {
  profile: string;            // catalog profile id
  tier: string;               // catalog tier id, valid for that profile
  cacheWrite?: string;        // catalog cache-write id, valid for that tier
};
```

`timeoutSeconds` consumption: the resolver returns the deadline in the
decision record. The runtime enforces it. The resolver does not enforce it.
This closes the validated-never-consumed defect by contract, not by adding a
clock to a pure function.

`taskBoundaryOnly` as a budget flag plus the guard-node form: exactly one
form is accepted per document. Both forms present is a `duplicate_meaning`
issue. The guard node is the canonical form. The flag exists only as a
migration spelling for version 1 documents.

### Guard nodes

Guards are hard eligibility conditions. A target that fails a guard is
ineligible. Evaluation then proceeds to the next candidate. Guards never
score. Scoring is the deferred expression-engine decision.

Guards form a conjunction. No `and`, `or`, or `not` combinator exists in
version 2. A disjunction need is expressed as repeated fallbacks, in order.
This is a deliberate limit, not an oversight. The deferred engine decision
may widen it. The node shape does not change when it does.

```ts
type GuardNode =
  | { kind: 'task_boundary' }
  | {
      kind: 'telemetry';
      feature: string;                 // catalog feature id
      windowSeconds: number;           // must be catalog-declared
      comparator: 'lt' | 'lte' | 'gt' | 'gte' | 'eq' | 'neq' | 'in';
      threshold: number | string | boolean | readonly string[];
      maxAgeSeconds: number;           // <= catalog maxAgeSeconds
      minSamples: number;              // >= catalog minSamples
      onStale: 'skip_condition' | 'target_ineligible';
    }
  | {
      kind: 'frozen_wait_budget';
      maxFrozenWaitSeconds: number;    // per-guard tightening of budgets
    };
```

Guard rules:

- `threshold` type must match the feature `valueType`. `in` requires an
  array of the feature type. A `string` threshold must be a declared
  `enumValues` member. A `number` threshold must lie within catalog
  `bounds`. Violation is a load-time issue with a stable code.
- `onStale: 'skip_condition'` — a stale, missing, cold, or degraded value
  makes the condition inapplicable. The target stays eligible. The decision
  record shows the skip.
- `onStale: 'target_ineligible'` — the same absence excludes the target.
  Evaluation proceeds to the next candidate. The reason code shows why.
- A degraded value is stale-equivalent. Overflow folds totals and marks the
  dimensional values degraded. Folded totals stay usable only where a
  condition declares no dimension. See the snapshot contract.
- Circuit state is a hard rule, not a guard. An open circuit for a target
  profile and tier makes that target ineligible before any guard runs. The
  reason code is `circuit_open`. Smoothed averages do not override a breaker.

## Snapshot contract

The snapshot is the only telemetry a decision may read. It is immutable for
the duration of one decision. The routing resolver does not produce it.
Merlin telemetry, outside routing, produces it from finished-request
aggregates.

```ts
type TelemetrySnapshot = {
  asOf: string;               // ISO event-time watermark
  catalogVersion: string;
  overflow: boolean;          // any stream exceeded its cardinality budget
  circuit: readonly {
    profile: string;
    tier?: string;
    state: 'closed' | 'open' | 'half_open';
    since: string;
  }[];
  values: readonly {
    feature: string;
    windowSeconds: number;
    dimensions: { profile?: string; tier?: string; trigger?: string };
    value: number | string | boolean;
    sampleCount: number;
    updatedAt: string;        // per-value event time
    degraded: boolean;        // true on overflow fold or out-of-bounds value
  }[];
};
```

Snapshot invariants:

- Point-in-time correctness. Every `updatedAt` is `<=` the decision time
  that consumes the snapshot. Replay obeys the same rule. A value from the
  future of the decision is a producer bug, not a routing input.
- Usability, per value: age `decisionTime - updatedAt <=` the effective
  `maxAgeSeconds`, and `sampleCount >=` the effective `minSamples`, and
  `degraded === false` for dimensional values under overflow. Failing values
  take the guard `onStale` path. There is no third path.
- Cold start is explicit. After a restart, `sampleCount` is below the floor.
  Conditions take their declared stale path until samples accumulate. The
  system does not estimate, borrow, or block.
- Two budgets bound the snapshot: retained samples, and distinct dimension
  combinations. Excess folds into overflow totals. Overflow sets `degraded`
  on affected dimensional values and `overflow: true` on the snapshot.
  Overflow degrades trust visibly. It does not silently undercount.
- The producer validates each value against catalog `bounds`. An
  out-of-bounds value is stored with `degraded: true`, never silently
  clipped into a plausible value.
- Dimensions come only from the allowlist in principle 7.

## Decision contract

Resolver input: policy, pinned catalog, request context, one snapshot, one
`slot` for weighted selection, optional `trigger`.

Resolver output: one decision record. The resolver throws only on schema or
catalog mismatch. That is an author error, detected at load. Exhaustion is a
record, not an exception. This replaces the version 1 throw paths at
`routing-policy.ts:229` and `:250`.

```ts
type DecisionRecord = {
  policyVersion: 2;
  catalogVersion: string;
  snapshotAsOf: string;
  outcome: 'resolved' | 'exhausted';
  chosen: PolicyTarget | null;
  deadlineSeconds: number;    // budgets.timeoutSeconds, echoed for runtime
  reasonCode: ReasonCode;     // closed enum. See below.
  evaluated: readonly {
    path: string;             // e.g. "guards[1]", "fallbacks[0].guards[0]"
    result: 'pass' | 'ineligible' | 'skipped_stale' | 'circuit_open';
    featureValue?: number | string | boolean;
    threshold?: number | string | boolean;
    snapshotAgeSeconds?: number;
    sampleCount?: number;
  }[];
};

type ReasonCode =
  | 'primary_selected'
  | 'split_selected'
  | 'fallback_triggered'
  | 'guard_ineligible_fallback'
  | 'circuit_open'
  | 'stale_skip_condition'
  | 'trigger_not_listed'
  | 'fallbacks_exhausted';
```

Decision rules:

- Determinism. Identical policy, catalog, snapshot, context, slot, and
  trigger produce an identical record. No clock. No randomness. The purity
  contract at `routing-policy.ts:1` carries over unchanged.
- Order. Circuit check first. Then policy guards, in declared order. Then
  selection. Then fallbacks, in declared order, on a listed trigger. An
  ineligible candidate advances evaluation. It does not abort it.
- Weighted split weights sum to 100. The version 1 rule at
  `routing-policy.ts:132` carries over. `slot` stays in `[0, 99]`.
- Every `evaluated` entry names the values used. Calibration consumes this
  record. A decision without its feature values is not auditable and does
  not conform.
- The decision and outcome log lives in the Merlin telemetry store, outside
  routing. Routing writes no log. The log holds request features the router
  used, candidates, per-candidate guard results, the choice, and the actual
  cost, latency, and quality observed. Static price sheets go stale. This
  log is the correction mechanism.

## Lifecycle tool contracts

Agents author policies. Agents do not promote policies. Every tool returns
the common error shape on failure. No tool returns a free-text-only error.

```ts
type ToolIssue = {
  path: string;               // e.g. "guards[1].threshold"
  code: string;               // stable code. See catalog below.
  expected: string;
  actual: string;
};
```

| Tool | Input | Output | Authority |
|---|---|---|---|
| `catalog.list` | `version?` | the pinned `Catalog` | read-only |
| `policy.validate` | policy, catalog version | `{ valid, issues: ToolIssue[] }` | propose-only |
| `policy.simulate` | policy, decision-log range, catalog version | delta report, below | propose-only |
| `policy.shadow` | policy, live window | paired-eval report, below | propose-only |
| `promotion.gate` | policy, evidence ids, dispositions | promote or reject, with issues | separate authorized act |
| `decision.query` | filter over the decision and outcome log | records for calibration | read-only |

`policy.validate` is stage one of three. Shape validity is not safety.
Stage two is simulation. Stage three is shadow. A draft passes in order or
it does not pass.

Validation codes, initial set: `unknown_field`, `unknown_catalog_id`,
`type_mismatch`, `weight_sum`, `threshold_out_of_bounds`,
`window_not_declared`, `stale_budget_exceeds_catalog`,
`duplicate_value`, `duplicate_meaning`, `version`. Unknown fields are
rejected. This removes the cast at `routing-policy.ts:167`. Duplicates in
ordered lists are rejected. This removes the `onIssues` gap.

`policy.simulate` replays the decision log offline against the draft.
Output: total decisions, `would_change` count, new denies, new approvals,
and the driving rule for each change, named by path. Point-in-time rule:
each replayed decision reads the snapshot as of its original decision time.
Exit semantics are defined for CI: a non-empty deny delta without a
recorded disposition is a failing verdict.

`policy.shadow` runs the draft live, paired. The candidate decision is
logged. It is never enforced. The review queue is exactly the set where
`would_change === true`. Isolation is the mechanism. A prompt carries no
policy. Enforcement lives outside the model.

`promotion.gate` requires: a clean validate, a simulation report, a shadow
report, and a disposition for every divergence. The promoting principal is
not the authoring agent. Self-promotion is rejected by construction.

## Deferred decisions

Explicit non-decisions. No default is implied. No implementation may claim
one as settled by this document.

1. Expression engine. Scoring functions, weighted telemetry combination,
   combinators beyond conjunction, and any learned ranking are deferred.
   Invariant the engine must preserve: guards stay typed nodes against the
   catalog. No string expression enters a policy document at any version.
2. Classifier hosting. Where classifiers run, how their features are
   declared in the catalog, and how their output enters a guard node are
   deferred. Invariant: classifier output, if used, arrives as a catalog
   feature value in the snapshot. It never arrives as a side channel.
3. Snapshot production technology, storage, and transport. Deferred.
   Invariant: the snapshot shape above is the contract.

## Verification, when implementation is approved

Tests exercise external invariants only. No mocks of the resolver internals.
Minimum invariant set:

- Deterministic replay: one input tuple, one record, every run.
- Unknown catalog identifier, unknown field, and duplicate value each reject
  at load with the named code.
- Stale, cold, and degraded values follow the declared `onStale` path. No
  path blocks, queries, or estimates.
- Open circuit excludes the target before guards. Reason code proves it.
- Exhaustion returns `outcome: 'exhausted'`, `chosen: null`. It does not
  throw.
- Reason codes stay within the closed enum. Free strings fail the test.
- Shadow mode never enforces. A `would_change` decision in the live path is
  a failing invariant.
- `npm run build`, then `npm run test:pages`. Per `AGENTS.md`.

## Open follow-ups, not part of this document

- Doc-map entry in `AGENTS.md`. Requires an explicit user request per the
  constraint in that file. Not edited here.
- Generated artifacts: none are touched by this document. Catalog and
  schema generation, when implemented, must follow the
  `npm run generate` discipline in `AGENTS.md`. No generated file is ever
  hand-edited.
