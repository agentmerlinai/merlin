import type { Route } from '../apps/web/routes.d.mts';
/* `root` defaults to the repo root. The manifest is read from disk on every
   call, so a dev process that rewrote it never serves a cached route table. */
export function readRoutes(options?: { root?: string }): Route[];
export function generateRouteEntries(options?: { root?: string }): void;
export function fillRouteDocument(template: string, appHtml: string, label: string): string;
