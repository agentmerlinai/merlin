import { Icon } from '@merlin/ui';
import { DockerLogo, HARNESSES } from '../../../../islands/marks/harnesses';

/* Planned compatibility with existing harnesses; the marks are December 2026
   examples, not a list of verified integrations. Each tile
   wears the sealed locker's two element walls (purple micro VM outside, default
   container inside), so the frames read as the sandboxes the harnesses already
   run in. The story band below the wall carries Docker and traffic monitoring
   as prominent beats. Codex and Hermes Agent are wordmark tiles because no
   practical official symbol exists (see islands/marks/SOURCES.md). Static, no
   motion. */

export function CompatWall() {
  return (
    <figure className="compat-frame">
      <ul className="compat-wall" aria-label="Examples of agent harnesses, December 2026. Compatibility is planned, not verified.">
        <li className="compat-tile compat-tile--any">
          <span className="compat-inner">
            <span className="compat-tile__mark" aria-hidden="true"><Icon name="plug" /></span>
            <span className="compat-tile__name">Your harness</span>
          </span>
        </li>
        {HARNESSES.map(({ label, Logo }) => (
          <li key={label} className="compat-tile">
            <span className="compat-inner">
              {Logo === null ? (
                <span className="compat-tile__name compat-tile__name--solo">{label}</span>
              ) : (
                <>
                  <span className="compat-tile__mark" aria-hidden="true"><Logo /></span>
                  <span className="compat-tile__name">{label}</span>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      <figcaption className="compat-story">
        <div className="compat-inner">
          <div className="compat-story__beat">
            <span className="compat-story__mark" aria-hidden="true"><DockerLogo /></span>
            <div className="compat-story__copy">
              <h3 className="compat-story__title">Your Docker image, unchanged.</h3>
              <p className="compat-story__body">Merlin is designed to run your Docker image without changing it.</p>
            </div>
          </div>
          <div className="compat-story__beat">
            <span className="compat-story__mark compat-story__mark--accent" aria-hidden="true"><Icon name="tree-structure" /></span>
            <div className="compat-story__copy">
              <h3 className="compat-story__title">Your model requests, routed.</h3>
              <p className="compat-story__body">Merlin is designed to route OpenAI-compatible and Anthropic-compatible model requests.</p>
            </div>
          </div>
        </div>
      </figcaption>
    </figure>
  );
}
