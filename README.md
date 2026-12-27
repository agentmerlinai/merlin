<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/assets/brand/merlin-wordmark-dark.svg">
    <img src="apps/web/public/assets/brand/merlin-wordmark-light.svg" alt="Merlin" width="520">
  </picture>
</p>

## What is Merlin?

Merlin is a software factory. It is a batch orchestrator for agent work: it
plans a workload, runs it, and proves the result before the work merges.

The development process documented here is one example workload. It shows how
humans own design and agents run execution, gated by review, when the workload
is building Merlin itself. The factory can run other workloads the same way.

The token engine, the component kit, and this site form the presentation
subsystem: the factory's website and UI. Three layers stay separate there:

- **Tokens** own values and roles.
- **The kit** owns components and layouts.
- **Surfaces** own the page tree and content.

Agents edit inside the declared design space. The build enforces the seams:
TypeScript, a Zod catalog, token and layout laws, contrast, and section review.
A page cannot invent a component, a raw colour, or a new layout.

- [Site](https://agentmerlin.ai)
- [Design system](https://agentmerlin.ai/design-system/)

## Local development

```sh
npm ci
npm run dev          # http://localhost:5173
npm run build        # generate, prerender, typecheck, unit and render tests
npm run preview      # serve the built site
```

`npm run build` writes the static site to `dist/client`. The deploy workflow
uploads that directory to GitHub Pages. At request time the site is static:
React renders in CI, and only the theme and search islands hydrate.
