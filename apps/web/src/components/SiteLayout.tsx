import type { ReactNode } from 'react';
import { Icon } from '@merlin/ui';
import { docsEntry, isInPath, type RouteId } from '../data/nav';
import { repo } from '../data/project';
import { siteHref } from '../data/site';
import { Search } from '../islands/search/Search';
import { ThemeToggle } from '../islands/theme-toggle/ThemeToggle';

/* One header on every page: brand, the Docs door, the repo, search, and the
   theme. The active state is read from the route manifest, never re-listed
   here. The header ends at one edge; no route adds a second chrome row. */
export function SiteLayout({ current, children }: { current: RouteId; children: ReactNode }) {
  const docs = docsEntry();
  const inDocs = isInPath('docs', current);
  const currentAttr = current === docs.id || inDocs ? 'page' : undefined;

  return (
    <div className="site">
      <a className="skip-link" href="#main" data-role="transient">
        Skip to content
      </a>
      <header className="nav" data-role="chrome" data-slot="head">
        <div className="wrap nav-inner">
          <a className="brand" href={siteHref('/')} aria-label="Merlin home">
            <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
              <use href="#merlin-mark" />
            </svg>
            <span>Merlin</span>
          </a>

          <nav className="nav-links" aria-label="Primary">
            <a href={siteHref(docs.href)} aria-current={currentAttr}>
              Docs
            </a>
            <a className="nav-github" href={repo.url} aria-label="Merlin on GitHub">
              <Icon name="github" />
            </a>
          </nav>

          <div className="nav-actions">
            <div className="nav-search" data-island="search">
              <Search />
            </div>
            <div data-island="theme">
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>

      <main id="main">{children}</main>
    </div>
  );
}
