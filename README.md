<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/assets/brand/merlin-wordmark-dark.svg">
    <img src="apps/web/public/assets/brand/merlin-wordmark-light.svg" alt="Merlin" width="520">
  </picture>
</p>

# Merlin

![Status: under construction](https://img.shields.io/badge/status-under_construction-orange?style=flat-square)

Merlin is the control plane for non-interactive agent factories, in development. It turns deadline slack into lower cost per completed job: deferrable calls route to Batch pricing, frozen sessions multiplex beyond host RAM, and live credentials stay on the host, outside the agent's microVM — with your existing harnesses and container images unchanged. The route is picked per call by urgency, price, and cache warmth.

## Developing Merlin

Requires Node.js 22.12 or later.

```sh
npm ci
npm run dev          # site preview at http://localhost:5173
npm run generate     # regenerate artifacts after a token or component change
npm run build        # typecheck, generate, build, and test
npm run preview      # serve the built site
```

The dev server serves the site only; generators, typecheck, and tests check the rest. [AGENTS.md](AGENTS.md) maps the layers, the rules, and the full verification ladder.

## Read next

- [Runtime architecture](https://agentmerlin.ai/runtime/) — how freeze/resume, isolation, and routing fit together.
- [Site](https://agentmerlin.ai/)
- [Design system](https://agentmerlin.ai/design-system/)
