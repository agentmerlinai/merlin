# H3 Anthropic Messages chat

**Needs:** [D4](d4-chat-stream.md)

## Goal

Speak the Anthropic Messages protocol behind `ChatApi`, including thinking blocks and cache usage.

## Contract added

- `apis/anthropic-messages.ts`: `createAnthropicMessagesApi`, `encodeRequest`, `decodeEvent`, `mapStopReason`, `mapUsage`, `mapError`.
- `encodeRequest` builds `model`, `system`, `messages`, `max_tokens`, `stream: true`, and retention markers.
- `decodeEvent` assembles content blocks by index.

## Rules

- The endpoint is `{baseUrl}/messages`. The provider preset supplies `anthropic-version` as a header. System messages map to the top-level `system` block.
- Blocks open and close by index for `text`, `thinking`, and `tool_use`. A block start maps to the matching start event, deltas map to deltas, and a block stop maps to the matching end event.
- SSE `ping` events are ignored. `message_stop` maps to done. `error` maps to a terminal error.
- Stop reasons: `end_turn` and `stop_sequence` map to `stop`, `max_tokens` to `length`, and `tool_use` to `toolCall`. `refusal` emits one terminal `content_filter` error, not done.
- Usage maps `input_tokens`, `output_tokens`, and `cache_read_input_tokens` directly. `cache_creation_input_tokens` includes all writes: subtract `cache_creation.ephemeral_1h_input_tokens` when present to get ordinary `cacheWrite`, and map the subtracted count to `cacheWrite1h`.
- Error bodies map `authentication_error` to `auth`, `invalid_request_error` to `invalid_request`, `rate_limit_error` to `rate_limit`, and `overloaded_error` and `api_error` to `server`. `overloaded` is reserved for local limits.
- An unknown shape yields `server`. Parsing never throws out of the adapter.
- The adapter sets no retry, cache, or price.

## Tests

**Proof:** protocol

The chat conformance suite runs against the local Messages server: thinking then text, split blocks, two parallel tool calls in H4, `ping` keep-alive, trailing usage, refusal with one terminal error, upstream overload mapped to `server`, and mixed ordinary and one-hour writes. No network.

## Out of scope

Tools, structured output, and cache markers. H4 and G1 add them.
