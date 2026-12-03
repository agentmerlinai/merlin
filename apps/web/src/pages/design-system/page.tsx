import { Badge, Button } from '@merlin/ui';
import { DocsShell } from '../../components/DocsShell';
import { siteHref } from '../../data/site';
import { PILLARS } from '../../docs/pillars.mjs';
import { StoryApproach } from './StoryApproach';
import { StoryClose } from './StoryClose';
import { StoryExtend } from './StoryExtend';
import { StoryKit } from './StoryKit';
import { StoryPrinciples } from './StoryPrinciples';
import { StoryProblem } from './StoryProblem';

/* The story: why agent-safe editing is hard, the rules, the method, the proof,
   and the seam. Each act owns one question; depth lives on its own route. The
   three chips are the promise every act below verifies. */
export default function DesignSystemPage() {
  return (
    <DocsShell current="design-system">
      <section className="ds-hero">
        <div className="wrap">
          <p className="eyebrow">Merlin design system</p>
          <h1>A design system agents can change safely.</h1>
          <p className="hero-sub">
            Designed knobs. One owner per value. A build that proves the pages
            against the code.
          </p>
          <div className="ds-hero-meta">
            {PILLARS.map((pillar, index) => (
              <Badge variant={index === 2 ? 'success' : index === 1 ? 'accent' : 'primary'} dot={index === 2} key={pillar.id}>
                {pillar.label}
              </Badge>
            ))}
          </div>
          <div className="ds-hero-actions">
            <Button asChild>
              <a href={siteHref('/design-system/components/')}>See the kit</a>
            </Button>
            <a className="ds-hero-link" href={siteHref('/design-system/reference/')}>
              Read the reference →
            </a>
          </div>
        </div>
      </section>
      <StoryProblem />
      <StoryPrinciples />
      <StoryApproach />
      <StoryKit />
      <StoryExtend />
      <StoryClose />
    </DocsShell>
  );
}
