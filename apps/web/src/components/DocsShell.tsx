import type { ReactNode } from 'react';
import { DocumentFrame, Icon, NestedItem, NestedList, NestedRow, Pager } from '@merlin/ui';
import { SiteLayout } from './SiteLayout';
import {
  isInPath,
  navNode,
  navGroups,
  neighbours,
  trail,
  type NavItem,
  type RouteId,
} from '../data/nav';
import { siteHref } from '../data/site';

export type PageSection = { id: string; label: string };

/* One shell for every document route: breadcrumb, one document tree, and
   content. The tree is rendered once and becomes a disclosure on a phone, so no
   second markup block or route list can drift from the manifest.

   Children render only on the current branch. The sidebar is a trail, not an
   index of every page: reaching a sibling starts at its parent, which keeps a
   growing kit from turning the tree into a wall. The current page's headings
   nest under its leaf, so the reader has one navigation surface. */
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

  return (
    <SiteLayout current={current}>
      <DocumentFrame
        trail={<Breadcrumb current={current} />}
        aside={
          <div className="docs-aside" data-island="docs-nav">
            <div className="docs-bar">
              <button
                className="docs-menu-toggle"
                type="button"
                popoverTarget="docs-tree-panel"
                aria-controls="docs-tree-panel"
                aria-expanded="false"
                aria-label={`Contents: ${node.label}`}
              >
                <Icon name="list" className="icon docs-menu-icon" />
                <span className="docs-menu-label">Contents</span>
                <span className="docs-menu-current" data-active="true">{node.label}</span>
                <span className="docs-menu-chevron" aria-hidden="true" />
              </button>
            </div>
            <div
              className="docs-panel"
              id="docs-tree-panel"
              popover="auto"
              aria-label="Documentation contents"
              data-role="transient"
            >
              <div className="docs-panel-head">
                <span className="docs-panel-title">Contents</span>
                <button
                  className="dialog-close docs-panel-close"
                  type="button"
                  popoverTarget="docs-tree-panel"
                  popoverTargetAction="hide"
                >
                  Close
                </button>
              </div>
              <nav className="docs-tree" aria-label="Documentation">
                {/* The forest roots are the documents: no hub node above them. */}
                <TreeGroups current={current} sections={toc} />
              </nav>
            </div>
          </div>
        }
      >
        {children}
        <DocsPager current={current} />
      </DocumentFrame>
    </SiteLayout>
  );
}

/* Roots render under their domain heading. The heading is not a link and
   never enters the trail: it names the domain, the root below it is the
   destination. The current domain strengthens its heading. */
function TreeGroups({ current, sections }: {
  current: RouteId;
  sections?: PageSection[];
}) {
  const domain = trail(current)[0]?.group;
  return (
    <>
      {navGroups.map((group) => (
        <section
          key={group.label}
          className="docs-tree-group"
          data-in-path={group.label === domain ? 'true' : undefined}
        >
          <p className="docs-tree-group-label" data-active={group.label === domain ? 'true' : undefined}>{group.label}</p>
          <TreeItems items={group.items} current={current} sections={sections} />
        </section>
      ))}
    </>
  );
}

function TreeItems({ items, current, sections }: {
  items: NavItem[];
  current: RouteId;
  sections?: PageSection[];
}) {
  return (
    <NestedList>
      {items.map((item) => {
        const open = isInPath(item.id, current);
        const own = item.id === current ? pageSections(sections, item.children) : [];
        return (
          <NestedItem key={item.id}>
            <NestedRow asChild>
              <a
                href={siteHref(item.href)}
                aria-current={item.id === current ? 'page' : undefined}
                data-in-path={item.id !== current && open ? 'true' : undefined}
              >
                {item.label}
              </a>
            </NestedRow>
            <PageSections items={own} />
            {open && item.children.length > 0 ? (
              <TreeItems items={item.children} current={current} sections={sections} />
            ) : null}
          </NestedItem>
        );
      })}
    </NestedList>
  );
}

/* A route child already names its page. Drop a section with the same label, so
   the tree never repeats one destination as both a child page and an anchor. */
function pageSections(sections: PageSection[] | undefined, children: NavItem[]): PageSection[] {
  if (!sections?.length) return [];
  const routes = new Set(children.map((child) => child.label.trim().toLowerCase()));
  return sections.filter((section) => !routes.has(section.label.trim().toLowerCase()));
}

/* The page's own outline. It lives inside the tree under the current leaf. */
function PageSections({ items }: { items: PageSection[] }) {
  if (!items.length) return null;
  return (
    <NestedList className="docs-tree-sections" guide>
      <NestedItem className="docs-tree-sections-label">On this page</NestedItem>
      {items.map((item) => (
        <NestedItem key={item.id}>
          <NestedRow asChild>
            <a href={`#${item.id}`}>{item.label}</a>
          </NestedRow>
        </NestedItem>
      ))}
    </NestedList>
  );
}

/* Root first, page last. The last crumb is the location, never a second link
   back to the page the reader is on. */
function Breadcrumb({ current }: { current: RouteId }) {
  const crumbs = trail(current);
  if (crumbs.length < 2) return null;
  return (
    <nav className="docs-trail" aria-label="Breadcrumb">
      <ol>
        {crumbs.map((crumb, index) => (
          <li key={crumb.id}>
            {index === crumbs.length - 1 ? (
              <span aria-current="page" data-active="true">{crumb.label}</span>
            ) : (
              <a href={siteHref(crumb.href)}>{crumb.label}</a>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* The shell owns the reading order: the same depth-first walk the tree
   renders. The kit owns the band's appearance and state. */
function DocsPager({ current }: { current: RouteId }) {
  const { previous, next } = neighbours(current);
  if (!previous && !next) return null;
  return (
    <Pager
      previous={previous ? { href: siteHref(previous.href), label: previous.label } : undefined}
      next={next ? { href: siteHref(next.href), label: next.label } : undefined}
    />
  );
}
