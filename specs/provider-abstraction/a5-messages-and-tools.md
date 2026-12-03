# A5 Chat message and tool model

**Needs:** [A2](a2-runtime.md), [A4](a4-descriptors.md)

## Goal

Define one normalized message and tool shape for every chat adapter. Providers never leak field names into the kernel.

## Contract added

- `src/message.ts`: `TextBlock`, `ThinkingBlock`, `ImageBlock`, `ToolCallBlock`, `ContentBlock`, `Message`, `AssistantMessage`, `ToolCall`, `Tool`, `ToolChoice`, `ResponseFormat`.
- Messages: `system`, `user`, `assistant`, and `tool`. A tool message carries `toolCallId`.
- `ToolCall` fields: `id`, `name`, `arguments` as `JsonValue`.
- `Tool` fields: `name`, `description?`, `inputSchema`, `strict?`.
- `ToolChoice`: `auto`, `none`, `required`, or a tool name.
- `ResponseFormat`: text, or `jsonSchema` with `name`, `schema`, and `strict?`.
- `assertMessage`, `assertTool`, `assertResponseFormat`, `freezeMessage`.

## Rules

- No provider field name appears in these types.
- Assistant content holds text, thinking, and tool-call blocks. An image block is valid only in a user or tool message.
- A tool message must name a `toolCallId` declared by a preceding assistant tool call in the same request.
- Tool arguments are parsed JSON, not a raw string. Raw argument text exists only inside an adapter.
- A `jsonSchema` response format requires a name and a schema. `strict` defaults to false.
- Messages, tools, and response formats are frozen before dispatch.

## Tests

**Proof:** unit

Round-trip of every message and block shape. Frozen input rejects mutation. Tool call and result pairing accepted; an orphan result rejected. Image in an assistant message rejected. Provider-shaped fields rejected. A raw-string argument rejected.

## Out of scope

Schema validation and chat events. D3 and D4 add them.
