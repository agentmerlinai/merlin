import { Button } from '@merlin/ui';
import { siteHref } from '../../data/site';

/* One claim, two doors: the values, and the order of proof. The hero already
   opens the kit, so the close does not repeat it. */
export function StoryClose() {
  return (
    <section className="section ds-close" id="next">
      <div className="wrap ds-close-inner">
        <div>
          <p className="eyebrow">Next</p>
          <h2>Every claim here has a gate.</h2>
          <p>
            The reference is generated from the same registries the build reads.
            A stale value, page, or claim fails it.
          </p>
        </div>
        <div className="ds-close-actions">
          <Button asChild>
            <a href={siteHref('/design-system/reference/')}>Read the reference</a>
          </Button>
          <a className="ds-hero-link" href={`${siteHref('/design-system/reference/operating/')}#workflow`}>
            See the proof →
          </a>
        </div>
      </div>
    </section>
  );
}
