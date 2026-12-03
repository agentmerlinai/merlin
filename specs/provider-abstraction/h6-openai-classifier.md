# H6 OpenAI classifier adapter

**Needs:** [E1](e1-classifier.md)

## Goal

Map provider token candidates to typed classifier answers.

## Contract added

- `apis/openai-classifier.ts`: `createOpenAiClassifierApi`, `buildPrompt`, `mapLogprobs`, `mapError`.
- `buildPrompt(questions, state)` builds one prompt per question key.

## Rules

- A choice answer maps a candidate label to its probability. A label outside the declared criteria is dropped.
- A score answer maps a declared token to a finite number.
- A bool answer maps a candidate to `true` or `false` by the declared criteria strings.
- A missing candidate returns `undefined` for that answer field. The kernel reports the missing key as `invalid_request`.
- The adapter pins the provider logprob surface it uses. A provider or model without token candidates yields `unsupported`.
- The adapter reads no cache, price, or credential store.

## Tests

**Proof:** protocol

The classifier conformance suite runs against the local server: one fixture per question type, an unknown label, a numeric token, a missing candidate, a two-way bool, and the error matrix. A missing logprob surface yields `unsupported`. No network.

## Out of scope

Presets and prices. H8 adds them.
