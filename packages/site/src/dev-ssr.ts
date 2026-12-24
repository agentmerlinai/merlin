/* Dev renders documents through the same blocks as the build: the generated
   route HTML, the SSR entry, and an optional sprite inlay. Only the delivery
   differs — Vite transforms the document and serves it. */

import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import type { Route } from './config.ts';

export type DevSsrConfig = {
  web: string;
  routes: () => readonly Route[];
  ssrEntry: string;
  fill: (template: string, appHtml: string, label: string) => string;
  inlineSprites?: (html: string, out: string) => string;
};

const trim = (path: string): string => (path.length > 1 ? path.replace(/\/+$/, '') : path);

function routeFor(routes: readonly Route[], url: string): Route | undefined {
  const path = trim(url.split('?')[0] ?? '/');
  return routes.find((route) => path === trim(route.path) || path === `/${route.out}`);
}

/* Under a non-root base only prefixed URLs are documents. The bare prefix
   (query or not) is the home route; anything outside the prefix falls
   through so Vite answers 404 instead of leaking the unprefixed route. The
   original URL still drives Vite's asset rewriting. */
const stripBase = (url: string, base: string): string | null => {
  if (!base) return url;
  const path = url.split('?')[0] ?? '';
  if (path === base) return `/${url.slice(path.length)}`;
  if (path.startsWith(`${base}/`)) return url.slice(base.length);
  return null;
};

const normalizeBase = (value: string): string => {
  if (!value || !value.startsWith('/')) return '';
  return value.replace(/\/+$/, '');
};

// Route match is unambiguous, so only the method needs guarding; asset requests
// never reach `routeFor`.
const wantsDocument = (req: IncomingMessage): boolean => req.method === 'GET' || req.method === 'HEAD';

export function devSsr(config: DevSsrConfig): Plugin {
  const { web, routes: routeTable, ssrEntry, fill } = config;
  const inlineSprites = config.inlineSprites ?? ((html: string) => html);

  async function renderDocument(
    server: { transformIndexHtml: (url: string, html: string) => Promise<string>; ssrLoadModule: (id: string) => Promise<unknown> },
    route: Route,
    url: string,
  ): Promise<string> {
    const template = readFileSync(join(web, route.out), 'utf8');
    const document = await server.transformIndexHtml(url, template);
    const loaded = (await server.ssrLoadModule(ssrEntry)) as { renderRoute?: (id: string) => string };
    if (typeof loaded.renderRoute !== 'function') throw new Error(`dev-ssr: ${ssrEntry} does not export renderRoute`);
    return inlineSprites(fill(document, loaded.renderRoute(route.id), route.out), route.out);
  }

  function handle(
    server: {
      config: { base: string; logger: { error: (message: string) => void } };
      ssrFixStacktrace: (error: Error) => void;
      transformIndexHtml: (url: string, html: string) => Promise<string>;
      ssrLoadModule: (id: string) => Promise<unknown>;
    },
    routes: readonly Route[],
  ) {
    const base = normalizeBase(server.config.base);
    return async (
      req: IncomingMessage,
      res: ServerResponse,
      next: () => void,
    ): Promise<void> => {
      if (!wantsDocument(req)) {
        next();
        return;
      }
      const url = stripBase(req.url ?? '/', base);
      if (url === null) {
        next();
        return;
      }
      const route = routeFor(routes, url);
      if (!route || route.ssr === false) {
        next();
        return;
      }
      try {
        const html = await renderDocument(server, route, req.url ?? route.path);
        res.statusCode = 200;
        res.setHeader('content-type', 'text/html; charset=utf-8');
        // Dev documents are rendered per request; a cached copy would hide edits.
        res.setHeader('cache-control', 'no-store');
        res.end(req.method === 'HEAD' ? undefined : html);
      } catch (error) {
        const failure = error instanceof Error ? error : new Error(String(error));
        server.ssrFixStacktrace(failure);
        server.config.logger.error(failure.stack ?? failure.message);
        res.statusCode = 500;
        res.setHeader('content-type', 'text/plain; charset=utf-8');
        res.end(failure.stack ?? failure.message);
      }
    };
  }

  return {
    name: 'merlin-dev-ssr',
    apply: 'serve',
    configureServer(server) {
      /* Read the manifest when the server starts: the docs pipeline may have
         rewritten it during config, after this module was imported. */
      const middleware = handle(server, routeTable());
      server.middlewares.use((req, res, next) => {
        void middleware(req, res, next);
      });
    },
    handleHotUpdate({ modules, server }) {
      // SSR-only modules (page sections) have no client module to patch, so
      // nothing would refresh the document; reload it to show the new render.
      // Linked stylesheets are hot-updated by Vite through their link tag.
      if (modules.length === 0) {
        server.ws.send({ type: 'full-reload' });
      }
    },
  };
}
