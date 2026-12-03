import { PILLARS } from '../../docs/pillars.mjs';

const DRIFT = [
  {
    lead: 'A copied button.',
    body: 'Focus, contrast, and dark mode leave with the copy. The value loses its owner.',
  },
  {
    lead: 'A new brand.',
    body: 'A find-and-replace becomes a fork. No named knob exists to move.',
  },
  {
    lead: 'An agent writes UI.',
    body: 'It cannot see your tokens or your seams, so it invents both.',
  },
  {
    lead: 'The docs move on.',
    body: 'The page describes a system the code no longer is, and nothing fails.',
  },
];

/* The problem act: four failure modes, then the promise the rest of the page
   proves. The promise is rendered from `PILLARS`, so this act and the hero
   cannot state different theses. No component is shown here on purpose. */
export function StoryProblem() {
  return (
    <section className="section section--flow ds-section" id="problem">
      <div className="wrap">
        <p className="eyebrow">01 / The problem</p>
        <h2>Agent interfaces drift.</h2>
        <p className="section-sub">
          A copy starts small. Then the details diverge.
        </p>
        <div className="ds-problem">
          {DRIFT.map((item) => (
            <div className="ds-problem-item" key={item.lead}>
              <strong>{item.lead}</strong>
              <p>{item.body}</p>
            </div>
          ))}
        </div>
        <div className="ds-promise">
          <p>Every failure is the same failure: no owner, no proof.</p>
          <ul className="ds-promise-list">
            {PILLARS.map((pillar) => (
              <li key={pillar.id}>
                <strong>{pillar.label}.</strong> {pillar.line}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
