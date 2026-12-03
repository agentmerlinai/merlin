import { RailItem, RailList } from '@merlin/ui';
import { ThemeLab } from '../../islands/theme-lab/ThemeLab';
import { siteHref } from '../../data/site';
import { Pipeline } from './Pipeline';

const FACTS = [
  {
    title: 'Computed colour.',
    body: 'OKLCH ramps, a contrast solve for CTA text, and one role for both themes.',
  },
  {
    title: 'One scale.',
    body: 'Type, space, density, and corners come from tokens, not local values.',
  },
  {
    title: 'Parsed contracts.',
    body: 'Props, variants, and parts come from the source. A prop the code lacks cannot reach the page.',
  },
];

/* The technical act stays one screen of proof: the path, the live lab, and
   three facts. Depth belongs to Foundations. */
export function StoryApproach() {
  return (
    <section className="section section--flow ds-section" id="approach">
      <div className="wrap">
        <p className="eyebrow">03 / How it works</p>
        <h2>Two hues in. One computed sheet out.</h2>
        <p className="section-sub">
          Registries feed one engine. The engine writes the sheet. The analyzer
          writes the contract. These pages read both.
        </p>
        <Pipeline />
        <div className="theme-lab surface-panel ds-lab">
          <div className="ds-lab-head">
            <h3>Move a hue.</h3>
            <p>Every role, surface, focus ring, and state recomputes.</p>
          </div>
          <div data-island="lab"><ThemeLab /></div>
          <div className="ds-lab-proof">
            <p>The corner preset also reshapes the rail marker.</p>
            <div className="ds-rail-sizes">
              <RailList label="Corner proof" size="md">
                <RailItem index={1}>One row.</RailItem>
                <RailItem index={2}>One marker.</RailItem>
              </RailList>
            </div>
          </div>
        </div>
        <div className="ds-facts">
          {FACTS.map((fact) => (
            <div className="ds-fact" key={fact.title}>
              <strong>{fact.title}</strong>
              <p>{fact.body}</p>
            </div>
          ))}
        </div>
        <p className="ds-section-link">
          <a href={siteHref('/design-system/reference/')}>Where every value comes from →</a>
        </p>
      </div>
    </section>
  );
}
