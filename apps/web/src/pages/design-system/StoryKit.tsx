import { AgentCard, Badge, Button, Card } from '@merlin/ui';
import { CATALOG, TIERS, byTier, countLabel } from './catalog';
import { siteHref } from '../../data/site';

const PREVIEWS = {
  blocks: () => (
    <div className="ds-row">
      <Button size="sm">Save</Button>
      <Button size="sm" variant="outline">Cancel</Button>
      <Badge variant="success" dot>live</Badge>
    </div>
  ),
  structures: () => (
    <Card>
      <Card.Header title="Run summary" titleAs="h4" titleSize="sm" actions={<Badge>3</Badge>} />
      <p>Three steps. One result.</p>
    </Card>
  ),
  compositions: () => (
    <AgentCard>
      <AgentCard.Header title="Merlin" status={<Badge variant="success" dot>live</Badge>} />
      <AgentCard.Body>
        <AgentCard.Steps>
          <AgentCard.Step status="done" meta="0.8s">read · launch-plan</AgentCard.Step>
          <AgentCard.Step status="active" meta="now">check · access</AgentCard.Step>
        </AgentCard.Steps>
      </AgentCard.Body>
    </AgentCard>
  ),
};

/* The kit act previews one specimen per tier. The catalog and the tier pages
   hold the rest; the landing never grows with the kit. */
export function StoryKit() {
  return (
    <section className="section section--flow ds-section" id="kit">
      <div className="wrap">
        <p className="eyebrow">04 / The kit</p>
        <h2>Blocks, structures, compositions.</h2>
        <p className="section-sub">
          {CATALOG.length} components. Three levels. Each level adds one kind of
          decision, and every page below is generated from the parsed contract.
        </p>
        <div className="ds-kit-grid">
          {TIERS.map((tier) => {
            const Preview = PREVIEWS[tier.id];
            return (
              <article className="ds-tier-card surface-panel" key={tier.id}>
                <header className="ds-tier-head">
                  <h3>{tier.label}</h3>
                  <span className="ds-tier-count">{countLabel(byTier(tier.id).length)}</span>
                </header>
                <p>{tier.lead}</p>
                <div className="ds-tier-preview"><Preview /></div>
                <a className="ds-tier-link" href={siteHref(tier.href)}>
                  Open {tier.label.toLowerCase()} →
                </a>
              </article>
            );
          })}
        </div>
        <p className="ds-section-link">
          <a href={siteHref('/design-system/components/')}>All components →</a>
        </p>
      </div>
    </section>
  );
}
