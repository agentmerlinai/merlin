import type { ReactNode } from 'react';
import { isInPath, type RouteId } from '../data/nav';
import { repo } from '../data/project';
import { siteHref } from '../data/site';
import { ThemeToggle } from '../islands/theme-toggle/ThemeToggle';

/* One header on every page: brand, the Docs door, the repo, the theme. The
   active state is read from the route manifest, never re-listed here. On home
   the deck adds its story bar under the row; the bar is chrome, so `.nav`
   still ends at the bottom of everything fixed. */
export function SiteLayout({ current, children }: { current: RouteId; children: ReactNode }) {
  const home = current === 'home';
  return (
    <div className={home ? 'site site--home' : 'site'}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="nav">
        <div className="wrap nav-inner">
          <a className="brand" href={home ? '#top' : siteHref('/')} aria-label="Merlin home">
            <svg className="brand-mark" viewBox="0 0 828 740" aria-hidden="true">
              <use href="#merlin-mark" />
            </svg>
            <span>Merlin</span>
          </a>

          <nav className="nav-links" aria-label="Primary">
            <a href={siteHref('/docs/')} aria-current={isInPath('docs', current) ? 'page' : undefined}>
              Docs
            </a>
            <a className="nav-github" href={repo.url} aria-label="Merlin on GitHub">
              <svg className="icon" viewBox="0 0 98 96" fill="currentColor" aria-hidden="true">
                <use href="#gh-logo" />
              </svg>
            </a>
          </nav>

          <div className="nav-actions">
            <div data-island="theme">
              <ThemeToggle />
            </div>
          </div>
        </div>

        {/* The deck owns its own contents: the running head names the zone and
            the panel the reader rests on and holds the one list, so no global
            nav repeats it. The head hangs below the chrome's one edge as the
            page's first caption; the spine rides that edge. */}
        {home && (
          <div className="story-bar">
            <div className="wrap story-bar-inner">
              <div className="pager" data-island="pager" data-zone="Story" />
              <div className="pager-spine" data-pager-spine aria-hidden="true" />
            </div>
          </div>
        )}
      </header>

      <main id="main">{children}</main>
    </div>
  );
}
