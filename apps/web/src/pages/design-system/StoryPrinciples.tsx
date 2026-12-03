import { siteHref } from '../../data/site';

const RULES = [
  {
    title: 'Accessible by construction.',
    body: 'Focus is a token. Contrast is solved. Motion has an off switch.',
    href: '/design-system/reference/values/#accessibility',
  },
  {
    title: 'Adapt at the seam you own.',
    body: 'Every seam is a named API with a validator. Raw CSS has none.',
    href: '/design-system/reference/customize/#overrides',
  },
  {
    title: 'Boring blocks, rich compositions.',
    body: 'Small pieces stay predictable. Compositions carry the product.',
    href: '/design-system/components/',
  },
  {
    title: 'One owner, one sheet.',
    body: 'A value lives in one registry. The sheet is its output.',
    href: '/design-system/reference/values/#tokens',
  },
  {
    title: 'Roles, not hexes.',
    body: 'Components read semantic roles. No component holds a colour.',
    href: '/design-system/reference/values/#colour',
  },
  {
    title: 'Generated, not transcribed.',
    body: 'The analyzer reads the source. The manifest and these pages are its output.',
    href: '/design-system/components/',
  },
];

/* Six rules, ordered as three pairs: designed, owned, proven. Each rule names
   its proof. The row is the link, so the proof is one click away without a
   second list. */
export function StoryPrinciples() {
  return (
    <section className="section section--flow ds-section" id="principles">
      <div className="wrap">
        <p className="eyebrow">02 / Principles</p>
        <h2>Six rules, three properties.</h2>
        <p className="section-sub">
          Designed to change. One owner per value. Proven by the build. Each row
          links to its proof.
        </p>
        <ol className="ds-principles">
          {RULES.map((rule, index) => (
            <li key={rule.title}>
              <a className="ds-principle" href={siteHref(rule.href)}>
                <span className="ds-principle-n" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>
                  <h3>{rule.title}</h3>
                  <p>{rule.body}</p>
                </span>
                <span className="ds-principle-arrow" aria-hidden="true">
                  →
                </span>
              </a>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
