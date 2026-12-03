# H1 OpenAI Responses chat

**Needs:** [D4](d4-chat-stream.md)

## Goal

Speak the OpenAI Responses wire protocol behind `ChatApi`.

## Contract added

- `apis/openai-responses.ts`: `createOpenAiResponsesApi`, `encodeRequest`, `decodeEvent`, `mapUsage`, `mapStatus`, `mapError`.
- `encodeRequest` builds `model`, `input`, `instructions`, `max_output_tokens`, sampling, reasoning effort, and `stream: true`.
- `decodeEvent` maps content and terminal events.

## Rules

- The endpoint is `{baseUrl}/responses`. Headers come from the envelope; the adapter adds only `Accept: text/event-stream`.
- Messages map to `input` items: `input_text` and `input_image` for user content, output items for assistant content. System messages map to `instructions`. No `previous_response_id` and no `conversation`: every call is stateless and carries the full history.
- `response.created` maps to start. `response.content_part.added` maps to text start. `response.output_text.delta` and `.done` map to text delta and end. `response.reasoning_summary_part.added`, `response.reasoning_summary_text.delta`, and `.done` map to thinking events. An absent reasoning summary yields no thinking event.
- `response.completed` maps to done with usage. `response.incomplete` maps to done with stop reason `length`. `response.failed` and `error` map to an error.
- Usage maps `input_tokens` minus `input_tokens_details.cached_tokens` to `input`, the cached count to `cacheRead`, and `output_tokens` to `output`. Reasoning tokens stay a subset of output. A missing total is derived by A6.
- Status 401 and 403 map to `auth`. 400 and 422 map to `invalid_request`. 429 maps to `rate_limit` with `retryAfterMs` from the header. 5xx maps to `server`. A context-length message maps to `context_overflow`.
- An unknown body or event shape yields `server`. Parsing never throws out of the adapter.
- Clean EOF is success only after a valid terminal event. Otherwise it yields one `server` error. A finish reason does not end iteration early; trailing usage still counts.
- The adapter sets no retry, cache, or price.

## Tests

**Proof:** protocol

The chat conformance suite runs against the local Responses server: text, reasoning, mixed content, split SSE chunks, trailing usage, clean EOF, truncated EOF, and the full error matrix. Usage is checked with and without cached and reasoning tokens. Input cost does not count cached tokens twice and reasoning is not added to output. No network.

## Out of scope

Tools and structured output. H2 adds them.
