import type { ReactNode } from 'react';
import { SiteLayout } from './SiteLayout';
import { Search } from '../islands/search/Search';
import {
  isInPath,
  navChildren,
  navNode,
  neighbours,
  trail,
  type NavItem,
  type RouteId,
} from '../data/nav';
import { siteHref } from '../data/site';

export type PageSection = { id: string; label: string };

/* One shell for every document route: breadcrumb, document tree, content, and
   an optional page rail. The tree is rendered once and becomes a disclosure on
   a phone, so no second markup block or route list can drift from the manifest.

   Children render only on the current branch. The sidebar is a trail, not an
   index of every page: reaching a sibling starts at its parent, which keeps a
   growing kit from turning the tree into a wall. */
export function DocsShell({
  current,
  toc,
  children,
}: {
  current: RouteId;
  toc?: PageSection[];
  children: ReactNode;
}) {
  const node = navNode(current);
  if (!node) throw new Error(`docs: "${current}" has no nav node`);
  const root = navNode('docs');
  if (!root) throw new Error('docs: the docs route has no nav node');

  return (
    <SiteLayout current={current}>
      <div className={`wrap docs-shell grid${toc?.length ? ' docs-shell--toc' : ''}`}>
        <aside className="docs-aside">
          <div className="docs-search-wrap" data-island="search">
            <Search />
          </div>
          <details className="docs-menu">
            <summary className="docs-menu-summary">
              <span className="docs-menu-label">Sections</span>
              <span className="docs-menu-current">{node.label}</span>
            </summary>
            <nav className="docs-tree" aria-label="Documentation">
              <a
                className="docs-tree-root"
                href={siteHref(root.href)}
                aria-current={current === 'docs' ? 'page' : undefined}
              >
                {root.label}
              </a>
              <TreeItems items={navChildren('docs')} current={current} />
            </nav>
          </details>
        </aside>
        <div className="docs-main">
          <Breadcrumb current={current} />
          {children}
          <Pager current={current} />
        </div>
        {toc?.length ? <Toc items={toc} /> : null}
      </div>
    </SiteLayout>
  );
}

function TreeItems({ items, current }: { items: NavItem[]; current: RouteId }) {
  return (
    <ul>
      {items.map((item) => {
        const open = isInPath(item.id, current);
        return (
          <li key={item.id}>
            <a
              href={siteHref(item.href)}
              aria-current={item.id === current ? 'page' : undefined}
              data-in-path={item.id !== current && open ? 'true' : undefined}
            >
              {item.label}
            </a>
            {open && item.children.length > 0 ? (
              <TreeItems items={item.children} current={current} />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/* Root first, page last. The last crumb is the location, never a second link
   back to the page the reader is on. */
function Breadcrumb({ current }: { current: RouteId }) {
  const crumbs = trail(current);
  return (
    <nav className="docs-trail" aria-label="Breadcrumb">
      <ol>
        {crumbs.map((crumb, index) => (
          <li key={crumb.id}>
            {index === crumbs.length - 1 ? (
              <span aria-current="page">{crumb.label}</span>
            ) : (
              <a href={siteHref(crumb.href)}>{crumb.label}</a>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* The rail repeats the page's own sections. The page passes the same array it
   renders, so a link cannot point at a missing block. */
function Toc({ items }: { items: PageSection[] }) {
  return (
    <details className="docs-toc">
      <summary className="docs-toc-summary">On this page</summary>
      <nav aria-label="On this page">
        <ol>
          {items.map((item) => (
            <li key={item.id}>
              <a href={`#${item.id}`}>{item.label}</a>
            </li>
          ))}
        </ol>
      </nav>
    </details>
  );
}

/* The pager is the reading order: the same depth-first walk the tree renders. */
function Pager({ current }: { current: RouteId }) {
  const { previous, next } = neighbours(current);
  if (!previous && !next) return null;
  return (
    <nav className="docs-pager" aria-label="Document pager">
      {previous ? (
        <a className="docs-pager-link docs-pager-link--prev" href={siteHref(previous.href)} rel="prev">
          <span>Previous</span>
          <strong>{previous.label}</strong>
        </a>
      ) : null}
      {next ? (
        <a className="docs-pager-link docs-pager-link--next" href={siteHref(next.href)} rel="next">
          <span>Next</span>
          <strong>{next.label}</strong>
        </a>
      ) : null}
    </nav>
  );
}
