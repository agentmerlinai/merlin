/* One rule for every internal link: root-relative site paths are prefixed with
   the deployment base (BASE_PATH), while external URLs and same-page anchors
   stay as written. The base comes from Vite's configured `base`, so dev,
   build, and SSR agree on the same string. */
/* Vite fills `import.meta.env` at build time; plain Node (unit tests) leaves it
   undefined, so the base falls back to the root. */
const ENV = import.meta.env as ImportMetaEnv | undefined;

const ABSOLUTE = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;

/* Pure prefixing for tests: given a base and a path, return the deploy URL.
   A base may be '/' (no prefix), '/sub/' (a subpath), empty, or absolute. */
export function withBase(base: string, path: string): string {
  if (!path || path.startsWith('#') || ABSOLUTE.test(path)) return path;
  const rooted = path.startsWith('/') ? path : `/${path}`;
  return `${base.replace(/\/+$/, '')}${rooted}`;
}

export function siteHref(path: string): string {
  return withBase(ENV?.BASE_URL ?? '/', path);
}

/* Same-page check for search results: the deployed href (with the base)
   must match the address bar pathname, so a subpath deployment still
   closes the dialog on a section result instead of navigating. */
export function isSamePath(herePathname: string, href: string, base: string): boolean {
  if (!href || href.startsWith('#') || ABSOLUTE.test(href)) return true;
  return new URL(withBase(base, href), 'http://localhost').pathname === herePathname;
}
