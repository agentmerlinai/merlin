import { MODEL } from '../../docs/model';
import { siteHref } from '../../data/site';

const STORY_PRECEDENCE = MODEL.system.precedence.slice(0, 5);

/* The story shows the five rungs a reader can use. The reference owns the
   sixth rung, the CSS layers, and the guards. */
export function StoryExtend() {
  return (
    <section className="section section--flow ds-section" id="extend">
      <div className="wrap">
        <p className="eyebrow">05 / Change it</p>
        <h2>Change one owner, not the copy.</h2>
        <p className="section-sub">
          Each rung owns less than the one above it, and each rung has a
          validator. Raw CSS has none.
        </p>
        <ol className="ds-ladder" aria-label="Override ladder">
          {STORY_PRECEDENCE.map((step, index) => (
            <li key={step.level}>
              <span className="ds-ladder-n" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <strong>{step.level}</strong>
              <code>{step.example}</code>
            </li>
          ))}
        </ol>
        <p className="ds-note">
          Raw CSS is the last resort. The full ladder, every validator, and every
          guard are in the reference.
        </p>
        <p className="ds-section-link">
          <a href={`${siteHref('/design-system/reference/seams/')}#extension-points`}>
            Every seam, with its guard →
          </a>
        </p>
      </div>
    </section>
  );
}
