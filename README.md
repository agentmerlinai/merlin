<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/assets/brand/merlin-wordmark-dark.svg">
    <img src="apps/web/public/assets/brand/merlin-wordmark-light.svg" alt="Merlin" width="520">
  </picture>
</p>

## What is Merlin?

Merlin is an agent-first page builder. Designers and front-end teams own the
tokens, the component kit, and the layout. Agents write pages as typed intent.
The compiler proves each page against the design system, then emits static HTML
and a typed React surface from one tree.

Merlin replaces a docs-site builder such as Docusaurus or Astro with one system
that owns the page, the components, and the guards. Three layers stay separate:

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
