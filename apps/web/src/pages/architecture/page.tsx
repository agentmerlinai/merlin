import { Button, Card } from '@merlin/ui';
import { Icon } from '../../components/Icon';
import { DocsShell } from '../../components/DocsShell';
import { siteHref } from '../../data/site';
import { architecture } from '../../data/architecture';
import { repo } from '../../data/project';
import { Boundary } from './sections/Boundary';
import { Considerations } from './sections/Considerations';
import { Hero } from './sections/Hero';
import { Layers } from './sections/Layers';
import { Pipeline } from './sections/Pipeline';

export default function ArchitecturePage() {
  return (
    <DocsShell current="architecture">
      <Hero />
      <Boundary />
      <Layers />
      <Pipeline />
      <Considerations />

      <section className="section section--flow arch-close">
        <div className="wrap">
          <Card className="arch-close-inner">
            <div>
              <p className="eyebrow"><Icon name="folder-simple" className="icon" />The source</p>
              <h2>Read the specs.</h2>
              <p className="section-sub">
                The design doc states the decision. The spec directory carries the
                contracts, rules, and tests that make it real.
              </p>
            </div>
            <div className="arch-close-links">
              <Button asChild variant="action">
                <a href={siteHref('/architecture/roadmap/')}>
                  Read the roadmap
                  <Icon name="arrow-right" />
                </a>
              </Button>
              <Button asChild variant="outline">
                <a href={repo.tree(architecture.docs.specs)}>
                  All {architecture.specCount} specs
                  <Icon name="arrow-right" />
                </a>
              </Button>
              <Button asChild variant="outline">
                <a href={siteHref('/design-system/')}>
                  <Icon name="paint-brush" />
                  Design system
                </a>
              </Button>
              <Button asChild variant="ghost">
                <a href={siteHref('/')}>
                  <Icon name="arrow-u-up-left" />
                  Merlin home
                </a>
              </Button>
            </div>
          </Card>
        </div>
      </section>
    </DocsShell>
  );
}
