# H4 Anthropic tools, structured output, and cache markers

**Needs:** [D3](d3-schema-contract.md), [G1](g1-prompt-cache.md), [H3](h3-anthropic-chat.md)

## Goal

Map tools, strict tool use, schema-bound output, and prompt-cache markers to Messages fields.

## Contract added

- `encodeTools`, `encodeToolChoice`, `encodeResponseFormat`, `encodeCacheControl`, and `tool_use` assembly inside `apis/anthropic-messages.ts`.
- `isWarmable(ctx, request)`.

## Rules

- Tools map to `{ name, description, input_schema }`. With `strict: true` on the request, tool inputs are schema-validated.
- `toolChoice` maps `auto` to `{ type: "auto" }`, `required` to `{ type: "any" }`, `none` to `{ type: "none" }`, and a tool name to `{ type: "tool", name }`.
- A `jsonSchema` response format maps to `output_config: { format: { type: "json_schema", schema } }`.
- `input_json_delta` accumulates into `partial_json`. The final `tool_use` block parses it, or reports `argumentsError`. Strict arguments are validated by D3; a violation is `server`.
- `cache_control: { type: "ephemeral" }` goes on the last system block and the last message when retention is `short` or `long`. `none` sends no marker.
- A capability mismatch yields `unsupported` before I/O. There is no silent downgrade.
- `isWarmable` is true only when a prompt-cache lifetime exists and the one-token replay cannot change the cache identity.

## Tests

**Proof:** protocol

Two parallel tool calls. Split JSON deltas and malformed JSON. Strict arguments accepted and rejected. Cache marker per retention tier. Structured output with a nested schema. Capability mismatch with zero requests. Warmable and non-warmable requests.

## Out of scope

Presets and prices. H8 adds them.
