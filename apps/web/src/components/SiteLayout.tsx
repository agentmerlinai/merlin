import type { ReactNode } from 'react';
import { BRAND_COPY } from '@merlin/theme/brand';
import { Icon } from '@merlin/ui';
import { firstDocument, navNode, type RouteId } from '../data/nav';
import { repo } from '../data/project';
import { siteHref } from '../data/site';
import { BrandMark } from './BrandMark';
import { DevelopmentBadge } from './DevelopmentBadge';
import { SiteFooter } from './SiteFooter';
import { Search } from '../islands/search/Search';
import { ThemeToggle } from '../islands/theme-toggle/ThemeToggle';

/* One header on every page: brand, status, and the navigation. Desktop keeps
   the links inline through display:contents; mobile reveals the same markup
   as one compact anchored panel, so no control or island is duplicated. The
   header ends at one edge; no route adds a second chrome row. */
export function SiteLayout({
  current,
  children,
}: {
  current: RouteId;
  children: ReactNode;
}) {
  const docs = firstDocument();
  const currentAttr = navNode(current) ? 'page' : undefined;

  return (
    <div className="site">
      <a className="skip-link" href="#main" data-role="transient">
        Skip to content
      </a>
      <header className="nav" data-role="chrome" data-slot="head">
        <div className="wrap nav-inner">
          <div className="nav-brand">
            <Brand />
            <DevelopmentBadge />
          </div>

          <div className="nav-menu" data-island="nav-menu">
            <button
              className="nav-menu-toggle icon-btn"
              type="button"
              popoverTarget="nav-menu"
              aria-controls="nav-menu"
              aria-expanded="false"
              aria-label="Menu"
            >
              <Icon name="list" className="icon nav-toggle-open" />
              <Icon name="x" className="icon nav-toggle-close" />
            </button>

            <div
              className="nav-primary"
              id="nav-menu"
              popover="auto"
              aria-label="Site menu"
              data-role="transient"
            >
              <nav className="nav-links" aria-label="Primary">
                <a href={siteHref(docs.href)} aria-current={currentAttr}>
                  <Icon name="notebook" className="icon nav-row-icon" />
                  <span>Docs</span>
                </a>
                <a className="nav-github" href={repo.url} aria-label="Merlin on GitHub">
                  <Icon name="github" />
                  <span className="nav-row-label">GitHub</span>
                </a>
              </nav>

              <div className="nav-actions">
                <div className="nav-search" data-island="search">
                  <Search />
                </div>
                <div className="nav-theme" data-island="theme">
                  <div className="nav-theme__head">
                    <Icon name="paint-brush" className="icon nav-row-icon" />
                    <span className="nav-row-label" id="nav-theme-label">Theme</span>
                  </div>
                  <ThemeToggle />
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main id="main">{children}</main>
      <SiteFooter />
    </div>
  );
}

/* One brand door, shared by every shell surface. */
function Brand() {
  return (
    <a className="brand" href={siteHref('/')} aria-label={`${BRAND_COPY.title} home`}>
      <BrandMark className="brand-mark" />
      <span>{BRAND_COPY.title}</span>
    </a>
  );
}
