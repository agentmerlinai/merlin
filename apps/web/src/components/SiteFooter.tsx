import { BRAND_COPY } from '@merlin/theme/brand';
import { BrandMark } from './BrandMark';
import { project, repo } from '../data/project';
import { siteHref } from '../data/site';

/* One colophon row closes every route: the brand anchor, the project's trust
   exits, and the single authorship line. It renders no navigation tree and no
   second closing band, so docs close on their pager and home on its close. */
export function SiteFooter() {
  return (
    <footer className="site-footer" data-role="flow" data-slot="footer">
      <div className="wrap site-footer__row">
        <a className="brand" href={siteHref('/')} aria-label={`${BRAND_COPY.title} home`}>
          <BrandMark className="brand-mark" />
          <span>{BRAND_COPY.title}</span>
        </a>
        <nav className="site-footer__links" aria-label="Footer">
          <a href={repo.url}>GitHub</a>
          <a href={`${repo.url}/issues`}>Issues</a>
          <a href={project.license.href}>{project.license.label}</a>
        </nav>
        <p className="site-footer__copyright">{project.copyright}</p>
      </div>
    </footer>
  );
}
