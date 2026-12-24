---
name: merlin-docs
description: Keep authored doctrine in sync when workflow code or provider facts change. Use when editing workflow sources, provider bundles, model facts, or process doctrine pages.
---

# Merlin docs coupling

Workflow code and shared workflow specs live in `~/.pi/agent`. Their authored
page copy lives there too, under `workflows/docs/`. Merlin generates the
workflow pages and the reverse impact index from that snapshot.

## Edit loop

1. Run `npm run docs:affected -- --external ~/.pi/agent --changed`.
2. Read the changed facts and the `review` topics it lists.
3. Update the affected topic source under `apps/web/src/doctrine/`. Do not copy
   generated values into prose; bind them with `ctx.fact(...)`.
4. Run `npm run generate`.
5. Run `npm run docs:gate -- --base HEAD` and `npm run docs:verify`.

## Where facts live

- Workflow code, shared specs, and workflow page copy: `~/.pi/agent`.
- Provider snapshot: `packages/provider-workflows/workflows.bundle.json`.
- Doctrine topics: `apps/web/src/doctrine/`.
- Reverse index: `apps/web/public/design-system/doc-impact.json`.

Never edit generated files by hand. Never commit without an explicit request.
