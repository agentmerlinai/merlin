# A3 Test substrate

**Needs:** [A1](a1-build.md)

## Goal

Give every later PR real local protocol servers and shared fixtures, so tests never stub fetch.

## Contract added

- `test/servers/http.ts`: `startServer(handler)` on `127.0.0.1:0`, a request recorder, `sendSse(response, events, options)`, and `closeMidStream()`.
- `test/servers/openai-responses.ts`, `anthropic-messages.ts`, `openai-embeddings.ts`, `openai-classifier.ts`, `cohere-rerank.ts`: one scenario factory per protocol.
- `test/fixtures/<provider>/<scenario>/`: request, stream, and response data.
- `test/helpers/`: temporary directory, wait, and byte-split helpers.

## Rules

- A server speaks the real protocol: status codes, headers, SSE framing, usage bodies, and provider error bodies.
- The listen port is dynamic. The server returns its URL and recorded requests.
- `sendSse` controls event flush boundaries so a test can split a frame mid-field.
- Browser project requests get `OPTIONS` preflight and `Access-Control-Allow-*` for `authorization`, `content-type`, `x-api-key`, and `anthropic-version`.
- Servers run on Node and Deno through `node:http` compatibility.
- Fixtures are data. No fixture contains a secret, a header value, or a live endpoint.
- No fetch stub, no adapter mock, and no fake response object.

## Tests

**Proof:** protocol

One smoke scenario per provider returns its fixture and records the request. SSE split mid-field and mid-frame. Preflight for the browser project. Recorder captures method, path, headers, and body. Mid-stream close surfaces as a network failure. A missing fixture fails loudly.

## Out of scope

Adapters and the client. H1 to H7 and D1 add them.
