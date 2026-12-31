import type { SurfaceComponentProps } from '@merlin/surface/catalog';
import { defineNestedSurface, type NestedElement } from '@merlin/surface/source';
import { inlineRuns, linkRun, type Runs } from '../../surfaces/inline';
import { callout, paragraph, prose, section, table } from '../runtime-helpers';

/* Galahad is a proposed Rust SDK for unattended agents. The page keeps that
   proposal distinct from Merlin's implemented runtime contracts. */

const code = (value: string) => ({ code: value });
const richParagraph = (runs: Runs) => ({ kind: 'p' as const, runs });
const figure = (id: string, diagram: string): NestedElement => ({
  id,
  type: 'Diagram',
  props: { id: diagram },
  children: [],
});

const RUST_EXAMPLE: SurfaceComponentProps['CodeBlock']['code'] = `// MVP design only: illustrative API shape, not a published crate.
let def = Builder::new()
    .with_provider(provider)
    .with_model(model)
    .with_contract(contract) // caller's Contract<Verdict, ReviewCtx>
    .build();

// Galahad runs the kernel loop. It returns the payload only after the
// caller's validate passes; acceptance decisions stay in calling code.
let verdict: Verdict = run_once(&def, state).await?;`;

const WORKLOAD_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Interactive', 'Human steers and approves; harness owns the loop and UI', 'Prose for a person; approval and steering stay in the harness'],
  ['Non-interactive', 'Galahad runs the kernel loop; calling code owns workflow decisions', 'Typed structured payload; the caller\'s own checks decide acceptance'],
];

const VALUE_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Typed structured output under a caller-supplied contract', 'Interactive UI, steering, or a second harness'],
  ['Post-run decisions in calling code: re-validate, merge, gate, assemble', 'A library session store or durable object store'],
  ['Explicit policy, budget, and idempotency keys', 'Host credential ownership or a guest security boundary'],
  ['Merlin guest durability and broker delegation', 'A local child-agent fork/join runtime'],
];

const OWNERSHIP_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Merlin host', 'Credentials, traffic proxy, VM kernel, snapshots, broker lifecycle', 'Guest loop decisions and caller contract semantics', 'Trusted base; host proxy and VM kernel enforce isolation'],
  ['Galahad (proposed)', 'Rust agent loop, typed proposals, policy and budget gates, tool calls', 'Host secrets, child VM lifecycle, durable session storage', 'Runs inside the guest OCI image'],
  ['Caller', 'Runtime creation, credential source, contract and its verification logic, global telemetry install', 'Merlin host broker arbitration and VM snapshot mechanics', 'Owns composition root, acceptance checks, and every downstream decision'],
  ['External service', 'Tool effects and deduplication by idempotency key', 'Guest memory, transcript, or broker exit records', 'Effects can be UNKNOWN after resume'],
];

const LAYER_ROWS: SurfaceComponentProps['Table']['rows'] = [
  [{ runs: [code('L2 · Compose')] }, 'derive, parse, pipe, fan_out, ensemble, route', 'Serial composition and declarative delegated parallel work', 'L1 Kernel'],
  [{ runs: [code('L1 · Kernel')] }, { runs: [code('AgentDef<P,A,Pol,B>'), ', ', code('Run'), ', ', code('run'), ', ', code('run_once')] }, 'Typestate definition, per-step state, policy, budget, limits, outcomes', 'L0 Ports'],
  [{ runs: [code('L0 · Ports')] }, 'Provider, Tool, types, error taxonomy, Structured blanket trait', 'Native async provider and tool boundaries; genai and rmcp adapters', 'No adapter types in core names'],
];

const AGENT_FIELDS: SurfaceComponentProps['DefinitionList']['items'] = [
  {
    term: [code('AgentDef<P,A,Pol,B>')],
    detail: inlineRuns('Immutable after build: `id: AgentId`, private built-once `provider: P`, `model: ModelId`, static `instructions: Arc<str>`, `tools: Arc<ToolRegistry>`, per-step `assembler: A`, `policy: Pol`, `budget: Arc<B>`, and `limits: Limits` with `max_steps` and `step_timeout`. The assembler reads state and may compact or rewrite transcript inside a step. Defaults are `PassThrough`, `AllowAll`, and `FromLimits`.'),
  },
  {
    term: [code("Run<'d,...>")],
    detail: inlineRuns('Borrows `&def` and holds `state`, `transcript: Vec<Message>`, `step: u32`, `seq: u64`, and `usage: Usage`. Dropping `Run` drops all agent state; Merlin snapshot mechanics, not a Galahad session store, preserve guest RAM at an inference boundary.'),
  },
];

const OUTCOME_ROWS: SurfaceComponentProps['Table']['rows'] = [
  [{ runs: [code('Completed { text }')] }, 'Model finished with text', 'Caller consumes unverified text; no contract ran'],
  [{ runs: [code('Structured<T>')] }, 'Typed success after caller validate passes', 'Caller receives T that passed its own validate; use remains the caller\'s decision'],
  [{ runs: [code('Refused')] }, 'Model refused the request', 'Terminal outcome; no repair retry'],
  [{ runs: [code('Incomplete { reason }')] }, 'Model response was incomplete', 'Terminal outcome with a reason'],
  [{ runs: [code('BudgetExhausted')] }, 'Atomic budget reserve failed', 'Stop; settle/refund ownership is deferred'],
  [{ runs: [code('MaxSteps')] }, 'The hard max_steps cap was reached', 'Stop; no implicit extra round'],
  [{ runs: [code('Denied')] }, 'Policy denied a call and Abort was configured', 'Terminal policy outcome'],
  [{ runs: [code('PendingApproval { call }')] }, 'Policy returned Ask at a round boundary', 'Caller or Merlin host owns the wait; next round uses a fresh Run'],
];

const ERROR_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Provider', { runs: inlineRuns('`Retryable`: 429, 5xx, timeout') }, { runs: inlineRuns('`Fatal`: authentication or bad request; aborts the run') }],
  ['MCP tool', { runs: inlineRuns('`Rejected`: returned to the model as a tool result') }, { runs: inlineRuns('`Fatal`: transport error; aborts the run') }],
  ['Policy', { runs: inlineRuns('`Deny`: error tool result by default; `Ask`: PendingApproval') }, { runs: inlineRuns('`Abort` configuration ends in `Denied`') }],
];

const CONTRACT_ROWS: SurfaceComponentProps['Table']['rows'] = [
  [{ runs: [code('provider_schema(ctx)')] }, 'Default schema_for!(T); overrides can strip host-only keywords and narrow enums to caller ctx ids', 'Schema describes shape; it does not prove exactness'],
  [{ runs: [code('validate(value, ctx)')] }, 'Caller code: shape plus cross-field rules over caller ctx — membership, coverage, anchoring', 'Caller dynamic rules are the acceptance gate; opt-in garde covers literal shape only'],
  [{ runs: [code('repair_prompt(issues, ctx)')] }, 'Restates violations and the still-valid facts from caller ctx', 'The model cannot re-derive host context on its own'],
];

const CONTRACT_LEVEL_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Level 1 · at submission', { runs: [code('OutputTool<T,Ctx>'), ' submit tool; Galahad runs the caller\'s ', code('validate'), ' at submission'] }, 'Rejected tool result carries the caller\'s issues; model resubmits, capped at 2', 'Pass yields T to calling code; caller decides use'],
  ['Level 2 · after the run', { runs: [code('run_once'), ' or parallel batch; caller ', code('map'), ' re-validates, merges, and gates'] }, 'Same caller validate; repair is a fresh run with repair_prompt, capped at 2 passes', 'Caller owns re-validation, merge/gate, and assembly from payload fields; no in-run repair resume'],
];

const TELEMETRY_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Traces', 'invoke_agent INTERNAL → chat CLIENT → execute_tool INTERNAL', 'Skeleton spans through the tracing API'],
  ['Logs and events', 'Run, step, model, tool, policy, budget, and retry points', 'Metadata always; full bodies only with Capture::Full'],
  ['Metrics', 'Token, duration, and error aggregates', 'Low-cardinality labels only'],
  ['Export', 'OTLP with the default otel feature; stdout JSON also available', 'Batched; caller owns guard init and flush'],
];

const DEPENDENCY_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Core', 'tokio 1; futures 0.3; serde 1; serde_json 1', 'Caller runtime, broker-client I/O, and data model stay async', 'No local child-agent fan-out or JoinSet loop'],
  ['Schema and errors', 'schemars; thiserror 2; tracing 0.1', 'Match rmcp and JSON Schema 2020-12; typed errors and emission', 'Schema remains shape-only'],
  ['Erased boundary', 'async-trait 0.1', 'dyn provider support at runtime-heterogeneous boundaries only', 'Static L1 path stays monomorphized'],
  ['Provider', 'genai 0.7; secrecy 0.10 with zeroize', 'provider-genai is the default adapter feature', 'Merlin uses a keyless host-routed client'],
  ['MCP', 'rmcp 3 with client feature', 'mcp feature; client is non-default', 'Tools are named server__tool'],
  ['Validation', 'garde', 'Opt-in validate feature', 'Literal shape tier only'],
  ['Telemetry', 'tracing-subscriber; tracing-opentelemetry; opentelemetry-appender-tracing; opentelemetry-otlp', 'otel is the default feature', 'stdout JSON remains available'],
];

const EXCLUSION_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ['Durable, session, and object stores', 'Merlin owns inference-boundary snapshots; the Galahad design stores no session state'],
  ['Vendor observability SDKs', 'The tracing API and otel/stdout exporters are the proposed boundary'],
  ['rig or adk-rust', 'Those frameworks would take loop ownership away from code'],
  ['A separate HTTP provider layer', 'Provider ports and adapters own that boundary'],
  ['A token-counter crate', 'Use provider usage; any estimate fallback is flagged estimated: true'],
  ['A JSON-Schema validator crate', 'Same-source parse subsumes that layer; validate owns dynamic rules'],
  ['A config crate or core credential-resolver trait', 'Caller owns configuration and credential source'],
];

export const galahadSurface = defineNestedSurface({
  id: 'galahad',
  frame: 'document',
  root: {
    id: 'page',
    type: 'PageFrame',
    props: {},
    children: [
      {
        id: 'top',
        type: 'PageHeader',
        props: {
          id: 'top',
          level: 1,
          spacing: 'hero',
          eyebrow: 'Galahad',
          title: 'Code owns the loop. The model proposes.',
          lead: 'Galahad is an MVP design for a minimal Rust agent SDK, not an implemented crate. Your Docker/OCI image runs inside Merlin’s guest microVM; Galahad is the Rust agent loop compiled into that image. Galahad returns typed structured output to calling code — calling code supplies the contract checks that decide acceptance and owns every downstream decision.',
        },
        children: [
          {
            id: 'top-badges',
            type: 'Cluster',
            props: { gap: 'tight' },
            children: [
              { id: 'badge-design', type: 'Badge', props: { label: 'MVP design only', variant: 'warning', dot: true }, children: [] },
              { id: 'badge-implementation', type: 'Badge', props: { label: 'No implementation yet', variant: 'primary' }, children: [] },
            ],
          },
        ],
      },
      section('thesis', 'Product thesis', 'Unattended work needs a disposable, code-owned loop.', [
        callout('design-status', 'Design status: no shipped Galahad SDK.', [
          paragraph('No Galahad crates, benchmarks, or tested guarantees exist yet. The APIs and boundaries here are proposed design; Merlin runtime behaviors are described separately from that proposal.'),
        ], 'warning'),
        prose('thesis-prose', [
          paragraph('Interactive work lets a human steer and approve while the harness owns the loop and UI. Non-interactive work runs unattended in a cloud: Galahad runs the kernel loop, and calling code consumes typed structured data under contract checks it supplies itself. In the MVP design, Galahad serves only the second workload: no UI, no steering, and no library session store.'),
          paragraph('Galahad is the courier, not the inspector. It returns a typed payload to calling code, enforces submission, shape, and a bounded resubmission cap, and stops there. Calling code injects the verification logic — membership, coverage, anchoring, any rule over its own facts — and decides what an accepted payload means downstream. In the MVP design Galahad runs as the Merlin guest; Merlin owns inference-boundary durability and host credentials and traffic.'),
        ]),
        table('thesis-workloads', 'Two workloads, two owners', ['Workload', 'Loop and context', 'Output and verification'], WORKLOAD_ROWS),
        table('thesis-value', 'Value and deliberate non-goals', ['Galahad proposes', 'Galahad excludes'], VALUE_ROWS),
      ], 'In the MVP design, Galahad targets non-interactive agents; interactive steering remains with a harness.'),
      section('merlin-fit', 'Galahad in Merlin', 'The guest would run Galahad. The host keeps the keys and the broker.', [
        figure('merlin-fit-figure', 'galahad-merlin-fit'),
        prose('merlin-fit-prose', [
          richParagraph(['Merlin starts the OCI image inside the guest microVM. In Merlin mode, Galahad will use a keyless host-routed client; the host holds and swaps credentials. Standalone ', code('GenaiProvider::from_env'), ' is local/non-Merlin development only, not the Merlin security path.' ]),
          richParagraph(['In the MVP design, Galahad declares parallel child work and sends delegation through profile-named MCP orchestrator tools over the in-guest proxy control port. Merlin’s broker owns ', code('spawn'), ', ', code('wait'), ', ', code('message'), ', and ', code('stop'), ', including fork/join, waiting, arbitration, cancellation, and exit-record collection. Galahad would not fork or join child agents locally.' ]),
          { kind: 'p', runs: ['Runtime ownership and the guest boundary: ', linkRun('/runtime/', 'Runtime architecture'), ' and ', linkRun('/runtime/isolation/', 'Isolation'), '.'] },
        ]),
        callout('merlin-fit-security', 'Guest policy is not guest security.', [
          paragraph('In-guest Policy and Budget govern the loop and spend, not security against a steered guest. The host proxy and VM kernel are the trusted base. Nothing enforced inside the guest counts as a control.'),
        ], 'warning'),
        table('merlin-fit-owners', 'Ownership across the boundary', ['Owner', 'Owns', 'Does not own', 'Boundary'], OWNERSHIP_ROWS),
      ], 'Galahad proposes inside the guest; Merlin owns credentials, snapshots, and child lifecycle.'),
      section('layers', 'Layers', 'Compose over kernel over ports.', [
        prose('layers-prose', [
          paragraph('Dependency direction is L2 → L1 → L0. L2 Compose provides derive, parse, pipe, fan_out, ensemble, and route names; its parallel names declare requests delegated to Merlin rather than local task loops. L1 Kernel owns AgentDef, Run, run, run_once, policy, budget, and limits. Internally, each step proposes, policy and budget gate tool execution, and results append — those phases are kernel mechanics, not a caller verification surface. L0 Ports owns the Provider native async fn trait, Tool trait, types, error taxonomy, and the Structured blanket trait.'),
          richParagraph(['Structured auto-implements for ', code('JsonSchema + DeserializeOwned + Send + Sync + \'static'), '. The ', code('genai'), ' adapter is behind the default ', code('provider-genai'), ' feature; ', code('rmcp'), ' is behind ', code('mcp'), '. Provider futures are explicitly ', code('+ Send'), ' through trait_variant or RPITIT.' ]),
          paragraph('Core names contain no adapter types, read no environment, create no runtime, and call no global init. The caller owns runtime creation, credential source, global install, sink, and flush. Adapters export type DefaultAgent; core names stay adapter-free. ErasedProvider uses dyn and async-trait only at a runtime-heterogeneous boundary.'),
        ]),
        table('layers-table', 'Dependency direction and responsibilities', ['Layer', 'Names', 'Owns', 'Depends on'], LAYER_ROWS),
        {
          id: 'layers-fields',
          type: 'DefinitionList',
          props: { label: 'Definition versus run state', items: AGENT_FIELDS, variant: 'field' },
          children: [],
        },
        prose('layers-typestate', [
          richParagraph(['The typestate builder moves ', code('Builder<NoProvider>'), ' through ', code('with_provider'), ' and ', code('with_model'), ' to ', code('Builder<Ready>'), '; ', code('build'), ' exists only on Ready. Definitions are immutable after build, max_steps is a hard cap, and transcript order is execution order.' ]),
        ]),
        {
          id: 'layers-rust',
          type: 'CodeBlock',
          props: { code: RUST_EXAMPLE, language: 'rust', title: 'MVP design · illustrative Rust API shape', lineNumbers: true, surface: 'none' },
          children: [],
        },
      ], 'Static dispatch stays monomorphized; erasure appears only at the heterogeneous boundary.'),
      section('step', 'Run and outcomes', 'One model call per step. Policy gates tools. Your validate gates acceptance.', [
        {
          id: 'step-sequence',
          type: 'NumberedList',
          props: {
            label: 'Per-step execution contract',
            items: [
              inlineRuns('Assemble: the `assembler` reads state and may compact or rewrite transcript inside the step.'),
              inlineRuns('Propose: make one model call. The kernel holds a `Proposal` — `Text | ToolCalls(Vec<ToolCall>) | Structured(Value)` — and executes nothing yet.'),
              inlineRuns('Gate: handle `Refused` and `Incomplete` before parse. `Refused` has no repair retry; `Incomplete` carries its reason.'),
              inlineRuns('Execute: for each tool call, authorize with `Policy` always before execution, reserve `Budget`, run the tool, and append results. Execution is the sole tool path after `Allow`.'),
              inlineRuns('Loop or stop: `run` loops internally. Calling code loops over `run_once` calls — rounds, repairs, batches — when its workflow needs to. `run_once` returns `Result<T>` with type inference and no turbofish.'),
            ],
          },
          children: [],
        },
        prose('step-proposal', [
          richParagraph(['Proposal is deliberately untyped at the model boundary: ', code('Structured(Value)'), ' is a value, not yet a passed T. RunOutcome is the typed result of the loop, including ', code('Structured<T>'), ' only after the caller\'s validate passes. Proposal and tool execution stay separate internal phases: a structured value executes no tools, and tools run only past policy authorization. That split is kernel mechanics, not where acceptance is decided. Acceptance has two caller-owned moments: the injected ', code('validate'), ' at submission, then calling code\'s merge, gate, branch, or discard over the payload fields. ', code('run_once(state) -> Result<T>'), ' infers T without a turbofish; L2 uses ', code('run'), '. Provider schema handling is pass-through only.' ]),
          richParagraph([code('Policy::authorize(call, state)'), ' is pure and executes nothing: ', code('Allow'), ', ', code('Deny { reason }'), ', or ', code('Ask { reason }'), '. Deny defaults to an error tool result returned to the model; Abort configuration ends in Denied. Ask ends the run in ', code('PendingApproval { call }'), ' at a round boundary only. The caller or Merlin host owns the wait; the next round starts a fresh Run, never an in-run resume.' ]),
          richParagraph(['Budget reserve, settle, and remaining are atomic. Settle/refund and retry ownership are deferred. ', code('call(args, ctx { deadline, idempotency_key })'), ' receives the tool arguments and context; the kernel mints the key from ', code('(agent_id, seq, tool_call_id)'), '. The driver assigns monotonic seq and tags per-step events with ', code('(agent_id, seq)'), ' for telemetry as well.' ]),
        ]),
        table('step-outcomes', 'Eight RunOutcome variants', ['Outcome', 'Meaning', 'Next owner'], OUTCOME_ROWS),
        table('step-errors', 'Errors stay at their boundary', ['Source', 'Retry or model result', 'Terminal behavior'], ERROR_ROWS),
        prose('step-mcp', [
          richParagraph(['MCP specs come from ', code('tools/list'), ' and use ', code('server__tool'), ' names. MCP Rejected is a tool result returned to the model; MCP transport Fatal aborts the run. Provider Retryable covers 429, 5xx, and timeout; provider Fatal covers authentication and bad requests. Refused and Incomplete are outcomes, not errors.' ]),
        ]),
        callout('step-refused', 'Refused is terminal, not a repair prompt.', [
          paragraph('The Refused/Incomplete gate runs before parsing. No repair retry is allowed on Refused; contract repair belongs to the explicit bounded contract paths.'),
        ], 'note'),
      ], 'Model proposes. Policy and budget gate tools. Caller validate gates acceptance.'),
      section('contracts', 'Contracts', 'A schema is a shape. Your validate decides acceptance.', [
        prose('contracts-prose', [
          richParagraph([code('with_tools'), ' and ', code('with_mcp(peer)'), ' extend the registry; ', code('with_instructions(s)'), ' appends static instructions; ', code('with_contract::<T,Ctx>(contract)'), ' attaches one caller-implemented ', code('Contract<T,Ctx>'), '. ', code('T'), ' satisfies ', code('Structured'), ', with the caller deriving ', code('Serialize'), ', ', code('Deserialize'), ', and ', code('JsonSchema'), '.' ]),
          paragraph('Contract<T,Ctx> is an L0 port with one contract for both enforcement levels. provider_schema defaults to schema_for!(T), while overrides can remove host-only keywords and narrow values to caller context. For example, a non-blank trim rule stays host-only, and an enum can be narrowed to ctx ids. validate is caller code: it checks shape plus cross-field rules over that context. Galahad runs it at submission and returns its issues — Galahad neither invents nor owns those rules. repair_prompt restates violations plus keep-valid facts the model cannot re-derive.'),
          richParagraph(['This is the submit pattern pi-schematic workflows use: the schema settles shape, a caller-supplied validator settles acceptance, violations feed a bounded repair, and calling code assembles downstream output from payload fields — never from model prose. Galahad supplies the submit channel and the cap. The rules, and every decision after acceptance, stay in calling code.' ]),
        ]),
        table('contracts-methods', 'One contract, three methods', ['Method', 'Purpose', 'Trust rule'], CONTRACT_ROWS),
        table('contracts-levels', 'Two enforcement levels, both bounded', ['Level', 'Mechanism', 'Repair bound', 'Success and ownership'], CONTRACT_LEVEL_ROWS),
        figure('contracts-figure', 'galahad-contract-gate'),
        prose('contracts-example', [
          richParagraph(['For a review verdict, Ctx can carry allowed reviewer ids and required evidence anchors. provider_schema narrows the verdict enum to those ids; validate checks membership, coverage, and anchoring; repair_prompt restates the valid reviewer and evidence facts. Calling code then re-validates, merges, and gates batch results from the payload fields before downstream use — Galahad does not assemble that decision.' ]),
        ]),
        callout('contracts-trust', 'Galahad vouches for one thing: your validate passed.', [
          paragraph('Schema guarantees shape only — never semantic correctness. The caller’s validate is the acceptance gate, and exactness of use belongs to the caller’s compiler and tests. The kernel stays schema pass-through, and Level 2 repair always starts a fresh run rather than resuming the old one.'),
        ], 'warning'),
      ], 'Submit-time validate bounces bad payloads. Post-run caller checks re-validate, merge, gate, and assemble.'),
      section('compose', 'Composition', 'Serial code stays local. Child fan-out crosses to Merlin.', [
        prose('compose-serial', [
          richParagraph(['Serial ', code('pipe(a, b, map)'), ' runs A, parses its output, uses ', code('map(out, input)'), ' to produce B state, and runs B; B sees A only through that map. ', code('route(input, pick)'), ' selects a definition by input predicate and then runs serially.' ]),
          richParagraph(['Runtime route uses erased definitions: ', code('ErasedProvider'), ' plus erased A, Pol, and B. The static path never routes at runtime, and ErasedProvider appears only at the runtime-heterogeneous boundary. Derivations return a new AgentDef and never mutate running definitions; L2 never bypasses the submit-time caller validate.' ]),
        ]),
        prose('compose-delegated', [
          richParagraph([code('fan_out'), ' and ', code('ensemble'), ' are Galahad-facing declarative design names for a delegated request, not local task loops. In the MVP design, Galahad specifies child runs and payloads and consumes typed results; ensemble derives child definitions and a caller merge closure — assembly and gating logic stays in calling code — while execution still delegates. Merlin’s broker owns spawn/fork/join, waiting, arbitration, cancellation and stop, and child VM lifecycle through ', code('spawn'), ', ', code('wait'), ', ', code('message'), ', and ', code('stop'), ' verbs exposed as profile-named MCP orchestrator tools over the in-guest proxy control port.' ]),
          richParagraph(['Galahad will not use ', code('futures::join_all'), ', ', code('FuturesUnordered'), ', or ', code('JoinSet'), ' for child-agent fan-out. All, FirstOk, and Quorum(k) are design names for broker-owned arbitration outcomes or constraints, not Galahad-local join loops; the broker contract decides which policies are available.' ]),
        ]),
        figure('compose-figure', 'galahad-broker-fanout'),
        {
          id: 'compose-broker-steps',
          type: 'NumberedList',
          props: {
            label: 'Delegated fork/join sequence',
            items: [
              'In the MVP design, Galahad declares child runs, payloads, and idempotency keys; the in-guest proxy carries the request to the host broker.',
              'The broker caps depth, live nodes, parallel branches, and deadline. Each child gets its own VM, kernel, slot, and private disk; fresh boot is the default, with profile-approved fork and narrow-only secret inheritance.',
              'A blocking wait freezes the parent and releases its slot. The broker owns waiting and arbitration; stop cancels children without a Galahad-local cancellation loop.',
              'The broker stores each exit record — status inline and large artifacts by reference — before freeing the child slot and resuming the parent.',
              'Reconnect replays unacked calls under the same idempotency key. The parent resumes with joined typed results and Galahad would consume the broker-owned outcome.',
            ],
          },
          children: [],
        },
        prose('compose-links', [
          { kind: 'p', runs: ['Broker verbs, VM-per-child isolation, and wait-freeze mechanics: ', linkRun('/runtime/spawning/', 'Spawning'), '. Profile-named MCP surfaces and the single spawn path: ', linkRun('/runtime/tooling/', 'Tooling'), '.'] },
        ]),
      ], 'In the MVP design, Galahad declares parallel work; Merlin’s broker owns fork, join, wait, arbitration, stop, and exit records.'),
      section('durability', 'Durability', 'Merlin seals the Run. Galahad would store no session.', [
        prose('durability-prose', [
          richParagraph(['Merlin’s inference-boundary snapshot seals guest memory, devices, private home disk, and the recorded pending outbound inference call. In the MVP design that RAM includes Galahad’s live ', code('Run'), '; Galahad would store no session or durable state itself. Resume delivers the recorded reply or replays the pending call verbatim, with no completed tool re-run and no re-decision.' ]),
          richParagraph(['The monotonic clock freezes with the VM on pause and resumes where it stopped; there is no wall-clock continuity. ', code('step_timeout'), ' uses monotonic time only. The host steps wall time on restore, so external leases and tokens may have aged while the guest slept.' ]),
          richParagraph(['External tool effects are UNKNOWN after resume. Galahad would supply the ', code('(agent_id, seq, tool_call_id)'), ' idempotency key and the external service would deduplicate by that key. Broker spawn and delegation requests also use idempotency keys; reconnect replays unacked calls under the same key. Neither the Galahad design nor Merlin claims exactly-once external effects.' ]),
          { kind: 'p', runs: ['Snapshot boundaries and crash resume: ', linkRun('/runtime/durability/', 'Durability'), '. Planned freeze: ', linkRun('/runtime/freeze-and-resume/', 'Freeze, resume'), '. Clock behavior: ', linkRun('/runtime/queueing/', 'Queueing'), '.'] },
        ]),
        callout('durability-unknown', 'Resume preserves agent state, not the outside world.', [
          paragraph('A restored guest cannot undo an external side effect whose outcome was not recorded. Deduplication belongs to the external service; broker replay belongs to the host contract.'),
        ], 'warning'),
      ], 'Snapshot at the inference boundary; monotonic deadlines freeze; external effects remain UNKNOWN.'),
      section('telemetry', 'Telemetry', 'Emit signals. Never store the session.', [
        prose('telemetry-prose', [
          paragraph('In the MVP design Galahad emits through tracing and stores none of it: no queue, retry, or session store. Only stdout and OTLP survive guest-container exit. Auto-emission covers run, step, model, tool, policy, budget, and retry points, with high-value run outcome, stop reason, and total usage alongside lower-level call and decision events.'),
          richParagraph(['Always-on metadata includes model and provider, tokens, latency, finish reason, tool name, error type, ', code('(agent_id, seq)'), ', and step. Logs and events can carry body content, including full chat history when enabled; metrics remain token, duration, and error aggregates with low-cardinality labels.' ]),
          richParagraph([code('Capture::Full { max_bytes }'), ' is off by default. It adds ', code('gen_ai.system_instructions'), ', ', code('gen_ai.input.messages'), ', ', code('gen_ai.output.messages'), ', and tool args/results as structured event content. Those payloads can contain personal data and tool data; the platform owns redaction and retention.' ]),
          richParagraph(['The proposed ', code('telemetry::from_env()'), ' and ', code('stdout_json()'), ' factories return a guard. The caller invokes ', code('.init()'), ' once; the guard flushes on drop; ', code('RUST_LOG'), ' and ', code('OTEL_*'), ' are read by factories only. Emission never alters outcome, export failure never blocks a step, and a crash or kill loses the unflushed tail.' ]),
          richParagraph(['The caller would supply correlation and conversation ids on every record; Galahad would synthesize none. ', code('gen_ai.*'), ' Development names stay pinned in the telemetry module only.' ]),
        ]),
        table('telemetry-signals', 'Signals, metadata, and export', ['Signal', 'Default content', 'Boundary'], TELEMETRY_ROWS),
      ], 'Metadata is always on; full capture is opt-in; export failure cannot change the run.'),
      section('scope', 'Scope', 'A small MVP boundary, with explicit deferrals.', [
        prose('scope-prose', [
          paragraph('These are proposed dependency and feature choices, not published Galahad crates or tested artifacts. The design calls for exact versions in its eventual lockfile. MVP input and output are text and JSON only; images and files are deferred.'),
          richParagraph(['In Merlin mode, ', code('GenaiProvider::new(client)'), ' wraps the keyless host-routed client. Standalone ', code('GenaiProvider::from_env(model)'), ' is local/non-Merlin development only, using ', code('SecretString'), ' and explicitly failing on absent, empty, or non-Unicode credentials; explicit ', code('::new'), ' construction remains available. Vault can use the genai ', code('AuthResolver'), '.' ]),
        ]),
        table('scope-dependencies', 'Proposed MVP dependencies and features', ['Area', 'Packages', 'Role', 'Limit'], DEPENDENCY_ROWS),
        table('scope-exclusions', 'Excluded on purpose', ['Excluded', 'Reason'], EXCLUSION_ROWS),
        prose('scope-deferred', [
          paragraph('Deferred: budget settle/refund and retry ownership; output guardrail; schema preflight lint; telemetry assembly rules; and assembler rewrite restriction. Budget reservation and the existing Policy/Ask boundaries remain in the MVP design even while those ownership rules are deferred.'),
          paragraph('A proposed greenfield composition root would be examples/greenfield.rs. It is a design placeholder, not an existing Galahad example. The static L1 path would remain monomorphized; dyn would appear only at the erased boundary.'),
        ]),
      ], 'Text and JSON only; small ports and adapters; no hidden storage, credential, or child-agent runtime.'),
    ],
  },
});

export default galahadSurface;
