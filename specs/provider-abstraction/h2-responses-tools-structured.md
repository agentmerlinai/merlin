# H2 OpenAI Responses tools and structured output

**Needs:** [D3](d3-schema-contract.md), [H1](h1-responses-chat.md)

## Goal

Map tools, tool choice, and schema-bound output to the Responses fields, with strict guarantees preserved.

## Contract added

- `encodeTools`, `encodeToolChoice`, `encodeResponseFormat`, and function-call assembly inside `apis/openai-responses.ts`.
- `isWarmable(ctx, request)`.

## Rules

- Tools map to the flat form `{ type: "function", name, description, parameters, strict }`. `parameters` is the tool `inputSchema`.
- `toolChoice` maps `auto`, `none`, and `required` directly, and a tool name to `{ type: "function", name }`.
- `parallelToolCalls` maps to `parallel_tool_calls`.
- A `jsonSchema` response format maps to `text: { format: { type: "json_schema", name, schema, strict: true } }`. `strict` is required by the provider; send it as true whenever the descriptor capability is `strict`.
- Function call arguments accumulate by output item index. `response.function_call_arguments.done` and `response.output_item.done` reconcile the final text. Parsed arguments emit one `toolcall_end`, or an explicit `argumentsError` when JSON is malformed.
- Parsed arguments are validated by D3 when the tool is strict. A schema violation is `server`.
- A request that needs strict output or strict tools on a descriptor without the capability is `unsupported` before I/O. There is no silent downgrade.
- `isWarmable` is true only when a prompt-cache lifetime exists and the one-token replay cannot change the provider cache identity.

## Tests

**Proof:** protocol

Strict tools and `strict: false`. Parallel calls. Every `tool_choice` form. Structured output with a nested schema. Malformed JSON yields `argumentsError`. A schema violation yields `server`. A capability mismatch yields `unsupported` with zero requests. Warmable and non-warmable requests.

## Out of scope

The Anthropic mapping. H4 adds it.
